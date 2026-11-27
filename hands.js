// Hand control: the camera sees up to two hands and turns them into steering, depth, size and charge.
// One hand steers; push an open palm to send the light away, or grab (fist) and pull back to bring it
// closer. Two hands hold the light between them: spread to grow it, squeeze to shrink it, close both
// fists to charge. Video never leaves the device. MediaPipe loads only when Hands is switched on.
const MP='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

// One Euro filter: steady when the hand is still, responsive when it moves fast.
class OneEuro{
  constructor(minCut=1.2,beta=.04,dCut=1){Object.assign(this,{minCut,beta,dCut,x:null,dx:0,t:0})}
  reset(){this.x=null;this.dx=0}
  filter(v,t){
    if(this.x===null){this.x=v;this.t=t;return v}
    const dt=Math.max(1e-3,(t-this.t)/1000);this.t=t;
    const a=c=>1/(1+1/(2*Math.PI*c*dt));
    const d=(v-this.x)/dt;this.dx+=a(this.dCut)*(d-this.dx);
    this.x+=a(this.minCut+this.beta*Math.abs(this.dx))*(v-this.x);return this.x;
  }
}
const mkTrack=()=>({x:new OneEuro(1.4,.05),y:new OneEuro(1.4,.05),size:new OneEuro(.9,.02),seen:0,
  px:.5,py:.5,ls:0,lsPrev:null,rate:0,fist:false,lms:null});

export function createHands({video,overlay,onStatus=()=>{},lostMs=300}){
  const LOST_MS=lostMs;
  const g=overlay.getContext('2d');
  // count: hands in view. x,y: steering target (palm, or midpoint of two palms), 0..1 of the screen.
  // reach: rate the single hand is moving toward (+) or away from (-) the camera. fist: single-hand grab.
  // span: two-hand separation measured in hand-widths, so it doesn't change with distance to the camera.
  const state={active:false,count:0,present:false,x:.5,y:.5,reach:0,fist:false,span:0,bothFists:false};
  const tracks={Left:mkTrack(),Right:mkTrack()};
  let landmarker=null,stream=null,lastVideoTime=-1,running=false;

  const dist=(a,b)=>Math.hypot((a.x-b.x)*(video.videoWidth||4),(a.y-b.y)*(video.videoHeight||3))/(video.videoHeight||3);
  function update(tr,lms,now){
    if(now-tr.seen>LOST_MS){tr.x.reset();tr.y.reset();tr.size.reset();tr.lsPrev=null;tr.rate=0}
    tr.seen=now;tr.lms=lms;
    // Palm centre, mirrored like a selfie, with gain so a comfortable reach covers the whole chamber.
    let px=0,py=0;for(const i of [0,5,9,13,17]){px+=lms[i].x;py+=lms[i].y}px/=5;py/=5;
    tr.rx=px;tr.ry=py;
    tr.px=Math.min(1,Math.max(0,tr.x.filter(.5-(px-.5)*1.45,now)));
    tr.py=Math.min(1,Math.max(0,tr.y.filter(.5+(py-.42)*1.5,now)));
    // Apparent size stands in for distance; its rate of change tells a push from a pull.
    const size=dist(lms[0],lms[9]);tr.hand=size;
    const ls=tr.size.filter(Math.log(Math.max(size,1e-4)),now);
    if(tr.lsPrev!==null){const dt=Math.max(1e-3,(now-tr.lsT)/1000);tr.rate+=((ls-tr.lsPrev)/dt-tr.rate)*.5}
    tr.lsPrev=ls;tr.lsT=now;
    // Fist when the fingertips curl in close to the wrist, with hysteresis so it doesn't flicker.
    let curl=0;for(const t of [8,12,16,20])curl+=dist(lms[t],lms[0]);curl/=4*Math.max(size,1e-4);
    if(!tr.fist&&curl<1.2)tr.fist=true;else if(tr.fist&&curl>1.55)tr.fist=false;
  }
  function ingest(list,now){
    for(const {lms,side} of list)update(tracks[side],lms,now);
    const live=Object.values(tracks).filter(t=>now-t.seen<=LOST_MS&&t.lms);
    for(const t of Object.values(tracks))if(now-t.seen>LOST_MS)t.lms=null;
    state.count=live.length;state.present=live.length>0;
    if(live.length===1){const t=live[0];Object.assign(state,{x:t.px,y:t.py,reach:t.rate,fist:t.fist,span:0,bothFists:false})}
    else if(live.length===2){const [a,b]=live;
      state.x=(a.px+b.px)/2;state.y=(a.py+b.py)/2;state.reach=0;state.fist=false;
      state.span=Math.hypot((a.rx-b.rx)*(video.videoWidth||4),(a.ry-b.ry)*(video.videoHeight||3))/(video.videoHeight||3)/Math.max(1e-4,(a.hand+b.hand)/2);
      state.bothFists=a.fist&&b.fist}
    else Object.assign(state,{reach:0,fist:false,span:0,bothFists:false});
  }
  function draw(){
    const W=overlay.width=overlay.clientWidth*devicePixelRatio,H=overlay.height=overlay.clientHeight*devicePixelRatio;
    g.clearRect(0,0,W,H);
    for(const t of Object.values(tracks)){if(!t.lms)continue;
      const P=l=>[(1-l.x)*W,l.y*H];
      g.lineWidth=1.6*devicePixelRatio;g.strokeStyle=t.fist?'#ffd9a8':'#dfe9ff';g.globalAlpha=.85;
      g.beginPath();for(const [a,b] of BONES){const [x1,y1]=P(t.lms[a]),[x2,y2]=P(t.lms[b]);g.moveTo(x1,y1);g.lineTo(x2,y2)}g.stroke();
      g.fillStyle='#fff';for(const l of t.lms){const [x,y]=P(l);g.beginPath();g.arc(x,y,1.6*devicePixelRatio,0,7);g.fill()}
    }
    g.globalAlpha=1;
  }
  function loop(){
    if(!running)return;
    const now=performance.now();
    if(landmarker&&video.readyState>=2&&video.currentTime!==lastVideoTime){
      lastVideoTime=video.currentTime;
      try{
        const r=landmarker.detectForVideo(video,now),list=[];
        (r.landmarks||[]).forEach((lms,i)=>{
          // MediaPipe labels handedness as seen in the raw (unmirrored) image; it is only a stable key here.
          let side=r.handedness?.[i]?.[0]?.categoryName==='Left'?'Left':'Right';
          if(list.some(h=>h.side===side))side=side==='Left'?'Right':'Left';
          list.push({lms,side});
        });
        ingest(list,now);
      }catch(e){console.warn(e)}
      draw();
    }else if(!landmarker)ingest([],now);
    video.requestVideoFrameCallback?video.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
  }
  async function openCamera(){
    const tries=[{width:{ideal:1280},height:{ideal:720}},{}];let err;
    for(const t of tries){try{return await navigator.mediaDevices.getUserMedia({video:{...t,facingMode:'user'},audio:false})}catch(e){err=e;if(e.name==='NotAllowedError')break}}
    throw err;
  }
  async function start(){
    if(state.active)return true;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('insecure'),{name:'InsecureContext'});
      onStatus('Starting camera…');
      stream=await openCamera();video.srcObject=stream;await video.play();
    }catch(e){
      const msgs={NotAllowedError:'Camera blocked. Allow camera access for this site, then try again.',NotFoundError:'No camera found.',
        NotReadableError:'The camera is in use by another app.',InsecureContext:'The camera needs a secure (https) page.'};
      onStatus(msgs[e.name]||'Camera unavailable.',true);return false;
    }
    state.active=true;running=true;loop();
    if(!landmarker){
      onStatus('Loading hand tracking…');
      try{
        const mp=await import(MP+'/+esm'),files=await mp.FilesetResolver.forVisionTasks(MP+'/wasm');
        const opts=d=>({baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
        try{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('GPU'))}catch{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('CPU'))}
      }catch(e){stop();onStatus('Hand tracking failed to load. Check your connection and try again.',true);return false}
    }
    if(state.active)onStatus('ready');
    return state.active;
  }
  function stop(){
    running=false;Object.assign(state,{active:false,count:0,present:false,fist:false,bothFists:false,reach:0,span:0});
    for(const t of Object.values(tracks))t.lms=null;
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}video.srcObject=null;g.clearRect(0,0,overlay.width,overlay.height);
  }
  // Test hook: feed synthetic hands ([{lms,side}]) without a camera.
  function simulate(list){state.active=true;ingest(list,performance.now());draw()}
  return {state,start,stop,simulate};
}
