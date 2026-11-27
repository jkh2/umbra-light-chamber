// Hand control. The camera sees up to two hands and turns them into a few clear states:
//   one open hand  -> the light follows your palm
//   one fist       -> gather (the light tightens and pulls the spheres in); open it to release
//   two hands      -> the light sits between your palms; pull apart to expand it, squeeze to compress it
//   tilted hand    -> like turning a dial: hold an open hand tilted to shift the light's colour
// Nothing depends on how far your hand is from the camera, the noisiest thing a tracker measures.
// Video never leaves the device. MediaPipe loads only when Hands is switched on.
const MP='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const TWO_ON_MS=180, TWO_OFF_MS=400, FIST_ON_MS=130, FIST_OFF_MS=260;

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
const mkTrack=id=>({id,fx:new OneEuro(.9,.035),fy:new OneEuro(.9,.035),ft:new OneEuro(1,.02),twist:0,seen:-1e9,since:0,
  rx:.5,ry:.5,px:.5,py:.5,hand:.1,fistRaw:false,fist:false,fistChange:0,lms:null});

export function createHands({video,overlay,onStatus=()=>{},lostMs=300}){
  const g=overlay.getContext('2d');
  // count: 0, 1 or 2 hands (settled, so one dropped frame doesn't flip modes).
  // x,y: steering point, 0..1 of the screen. fist: the steering hand is closed.
  // span: distance between two palms measured in hand-widths, so it doesn't change with distance to the camera.
  // twist: how far the steering hand is tilted from upright, in radians (positive = fingers lean right on screen).
  const state={active:false,count:0,present:false,x:.5,y:.5,fist:false,span:0,twist:0};
  const tracks=[mkTrack(0),mkTrack(1)];
  let landmarker=null,stream=null,lastVideoTime=-1,running=false,twoSince=0,oneSince=0;
  const live=(t,now)=>now-t.seen<=lostMs;
  const aspect=()=>(video.videoWidth||4)/(video.videoHeight||3);
  const dist=(a,b)=>Math.hypot((a.x-b.x)*aspect(),a.y-b.y);
  const palm=lms=>{let x=0,y=0;for(const i of [0,5,9,13,17]){x+=lms[i].x;y+=lms[i].y}return [x/5,y/5]};

  function update(tr,lms,now){
    if(!live(tr,now)){tr.fx.reset();tr.fy.reset();tr.ft.reset();tr.since=now;tr.fist=tr.fistRaw=false}
    tr.seen=now;tr.lms=lms;
    const [x,y]=palm(lms);tr.rx=x;tr.ry=y;
    // Mirrored like a selfie, with gain so a comfortable reach covers the whole chamber.
    tr.px=Math.min(1,Math.max(0,tr.fx.filter(.5-(x-.5)*1.45,now)));
    tr.py=Math.min(1,Math.max(0,tr.fy.filter(.5+(y-.42)*1.5,now)));
    tr.hand=dist(lms[0],lms[9]);
    // Tilt: the wrist-to-middle-knuckle line against vertical, mirrored to match the screen.
    tr.twist=tr.ft.filter(Math.atan2(-(lms[9].x-lms[0].x)*aspect(),-(lms[9].y-lms[0].y)),now);
    // Fist when the fingertips curl in toward the wrist; hysteresis plus a short hold so it never flickers.
    let curl=0;for(const t of [8,12,16,20])curl+=dist(lms[t],lms[0]);curl/=4*Math.max(tr.hand,1e-4);
    // Once closed, the hand has to open clearly (and stay open a moment) before it counts as released.
    const raw=tr.fistRaw?curl<1.65:curl<1.15;
    if(raw!==tr.fistRaw){tr.fistRaw=raw;tr.fistChange=now}
    if(tr.fist!==tr.fistRaw&&now-tr.fistChange>=(tr.fistRaw?FIST_ON_MS:FIST_OFF_MS))tr.fist=tr.fistRaw;
  }
  // Match detections to tracks by where each hand was last seen; the tracker's left/right labels can swap.
  function assign(dets,now){
    const pts=dets.map(palm);
    if(dets.length===1){
      const cand=tracks.filter(t=>live(t,now));
      let tr=cand.sort((a,b)=>Math.hypot(a.rx-pts[0][0],a.ry-pts[0][1])-Math.hypot(b.rx-pts[0][0],b.ry-pts[0][1]))[0];
      if(!tr)tr=tracks.find(t=>!live(t,now))||tracks[0];
      update(tr,dets[0],now);
    }else if(dets.length>=2){
      const d=(t,p)=>live(t,now)?Math.hypot(t.rx-p[0],t.ry-p[1]):.5;
      const straight=d(tracks[0],pts[0])+d(tracks[1],pts[1]),swapped=d(tracks[0],pts[1])+d(tracks[1],pts[0]);
      if(straight<=swapped){update(tracks[0],dets[0],now);update(tracks[1],dets[1],now)}
      else{update(tracks[0],dets[1],now);update(tracks[1],dets[0],now)}
    }
    for(const t of tracks)if(!live(t,now))t.lms=null;
    settle(now);
  }
  function settle(now){
    const seen=tracks.filter(t=>live(t,now));
    // Enter two-hand mode only once both hands have been steady for a moment; leave only after one is truly gone.
    if(seen.length===2){oneSince=0;if(!twoSince)twoSince=now}else{twoSince=0;if(!oneSince)oneSince=now}
    let count=state.count;
    if(seen.length===0)count=0;
    else if(count<2)count=seen.length===2&&now-twoSince>=TWO_ON_MS?2:1;
    else if(seen.length<2&&now-oneSince>=TWO_OFF_MS)count=1;
    state.count=count;state.present=count>0;
    if(count===2){
      const [a,b]=tracks;
      state.x=(a.px+b.px)/2;state.y=(a.py+b.py)/2;state.fist=false;state.twist=0;
      state.span=Math.hypot((a.rx-b.rx)*aspect(),a.ry-b.ry)/Math.max(1e-4,(a.hand+b.hand)/2);
    }else if(count===1){
      // Steer with the hand that has been in view longest.
      const t=seen.sort((a,b)=>a.since-b.since)[0];
      state.x=t.px;state.y=t.py;state.fist=t.fist;state.span=0;state.twist=t.twist;
    }else{state.fist=false;state.span=0;state.twist=0}
  }
  function draw(){
    const W=overlay.width=overlay.clientWidth*devicePixelRatio,H=overlay.height=overlay.clientHeight*devicePixelRatio;
    g.clearRect(0,0,W,H);
    for(const t of tracks){if(!t.lms)continue;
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
      try{assign(landmarker.detectForVideo(video,now).landmarks||[],now)}catch(e){console.warn(e)}
      draw();
    }else settle(now);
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
        const opts=d=>({baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.6,minHandPresenceConfidence:.55,minTrackingConfidence:.55});
        try{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('GPU'))}catch{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('CPU'))}
      }catch(e){stop();onStatus('Hand tracking failed to load. Check your connection and try again.',true);return false}
    }
    if(state.active)onStatus('ready');
    return state.active;
  }
  function stop(){
    running=false;Object.assign(state,{active:false,count:0,present:false,fist:false,span:0});
    for(const t of tracks){t.lms=null;t.seen=-1e9}twoSince=oneSince=0;
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}video.srcObject=null;g.clearRect(0,0,overlay.width,overlay.height);
  }
  // Test hook: feed synthetic detections (arrays of 21 landmarks) without a camera.
  function simulate(dets){state.active=true;assign(dets,performance.now());draw()}
  return {state,start,stop,simulate};
}
