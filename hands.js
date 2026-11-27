// Hand control: the camera sees your hand, and the orb follows your palm.
// Reach toward the screen to push the light deeper; make a fist to charge it; open to release.
// Video never leaves the device. MediaPipe loads only when Hands is switched on.
const MP='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

// One Euro filter: steady when the hand is still, responsive when it moves fast.
class OneEuro{
  constructor(minCut=1.2,beta=.04,dCut=1){Object.assign(this,{minCut,beta,dCut,x:null,dx:0,t:0})}
  reset(){this.x=null}
  filter(v,t){
    if(this.x===null){this.x=v;this.t=t;return v}
    const dt=Math.max(1e-3,(t-this.t)/1000);this.t=t;
    const a=c=>1/(1+1/(2*Math.PI*c*dt));
    const d=(v-this.x)/dt;this.dx+=a(this.dCut)*(d-this.dx);
    this.x+=a(this.minCut+this.beta*Math.abs(this.dx))*(v-this.x);return this.x;
  }
}

export function createHands({video,overlay,onStatus=()=>{}}){
  const g=overlay.getContext('2d');
  const state={active:false,present:false,x:.5,y:.5,depth:0,fist:false,lms:null,seenAt:0};
  const fx=new OneEuro(1.4,.05),fy=new OneEuro(1.4,.05),fd=new OneEuro(.6,.02);
  let landmarker=null,stream=null,lastVideoTime=-1,running=false,base=null,baseSamples=[],lostSince=performance.now();

  const dist=(a,b)=>Math.hypot((a.x-b.x)*(video.videoWidth||4),(a.y-b.y)*(video.videoHeight||3))/(video.videoHeight||3);
  function ingest(lms,now){
    if(!lms){if(state.present&&now-state.seenAt>300){state.present=false;state.lms=null;lostSince=now}return}
    if(!state.present){fx.reset();fy.reset();if(now-lostSince>1500){base=null;baseSamples=[];fd.reset()}}
    state.present=true;state.seenAt=now;state.lms=lms;
    // Palm centre, mirrored like a selfie, with gain so a comfortable reach covers the whole chamber.
    const ids=[0,5,9,13,17];let px=0,py=0;for(const i of ids){px+=lms[i].x;py+=lms[i].y}px/=5;py/=5;
    state.x=Math.min(1,Math.max(0,fx.filter(.5-(px-.5)*1.45,now)));
    state.y=Math.min(1,Math.max(0,fy.filter(.5+(py-.42)*1.5,now)));
    // Apparent hand size stands in for distance from the camera, relative to where the hand first appeared.
    const size=dist(lms[0],lms[9]);
    if(base===null){baseSamples.push(size);if(baseSamples.length>=8){baseSamples.sort((a,b)=>a-b);base=baseSamples[4]}}
    state.depth=base?fd.filter(Math.min(.9,Math.max(-.55,size/base-1)),now):0;
    // Fist when the fingertips curl in close to the wrist, with hysteresis so it doesn't flicker.
    let curl=0;for(const t of [8,12,16,20])curl+=dist(lms[t],lms[0]);curl/=4*Math.max(size,1e-4);
    if(!state.fist&&curl<1.2)state.fist=true;else if(state.fist&&curl>1.55)state.fist=false;
  }
  function draw(){
    const W=overlay.width=overlay.clientWidth*devicePixelRatio,H=overlay.height=overlay.clientHeight*devicePixelRatio;
    g.clearRect(0,0,W,H);if(!state.lms)return;
    const P=l=>[(1-l.x)*W,l.y*H];
    g.lineWidth=1.6*devicePixelRatio;g.strokeStyle=state.fist?'#ffd9a8':'#dfe9ff';g.globalAlpha=.85;
    g.beginPath();for(const [a,b] of BONES){const [x1,y1]=P(state.lms[a]),[x2,y2]=P(state.lms[b]);g.moveTo(x1,y1);g.lineTo(x2,y2)}g.stroke();
    g.fillStyle='#fff';for(const l of state.lms){const [x,y]=P(l);g.beginPath();g.arc(x,y,1.6*devicePixelRatio,0,7);g.fill()}
    g.globalAlpha=1;
  }
  function loop(){
    if(!running)return;
    const now=performance.now();
    if(landmarker&&video.readyState>=2&&video.currentTime!==lastVideoTime){
      lastVideoTime=video.currentTime;
      try{const r=landmarker.detectForVideo(video,now);ingest(r.landmarks&&r.landmarks[0],now)}catch(e){console.warn(e)}
      draw();
    }else if(!landmarker)ingest(null,now);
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
        const opts=d=>({baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
        try{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('GPU'))}catch{landmarker=await mp.HandLandmarker.createFromOptions(files,opts('CPU'))}
      }catch(e){stop();onStatus('Hand tracking failed to load. Check your connection and try again.',true);return false}
    }
    if(state.active)onStatus('ready');
    return state.active;
  }
  function stop(){
    running=false;state.active=false;state.present=false;state.lms=null;state.fist=false;
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}video.srcObject=null;g.clearRect(0,0,overlay.width,overlay.height);
  }
  // Test hook: feed synthetic landmarks without a camera.
  function simulate(lms){const now=performance.now();state.active=true;ingest(lms,now);draw()}
  return {state,start,stop,simulate};
}
