import {balls,lamp,eye,fov,depth,setBounds,bounds,reset,step,sweep,attract,burst,repel,impacts,emit,shockwave,plow,heatUp,fx,setCount} from './physics.js';
import {createHands} from './hands.js';
import {createAudio} from './audio.js';
const audio=createAudio();
import {steelSprite,drawBrushing} from './optics.js';
const $=id=>document.getElementById(id),canvas=$('scene'),ctx=canvas.getContext('2d',{alpha:false}),steel=Array.from({length:12},(_,i)=>steelSprite((i-5.5)*.095));
const glint=document.createElement("canvas");glint.width=glint.height=32;
const gc=glint.getContext("2d"),glowMap=gc.createRadialGradient(16,16,0,16,16,16);
glowMap.addColorStop(0,"#fffaf0");glowMap.addColorStop(.32,"#fff0d39e");glowMap.addColorStop(1,"#fff2c600");gc.fillStyle=glowMap;gc.fillRect(0,0,32,32);
let motionTarget=0, lastMovement=-Infinity;
const HOME_Z=1.6;
let keyCharge=false,handWasPresent=false;
let width=0,height=0,pixelRatio=1,gpu=null,gravity=false,paused=false,priorTime=0,acc=0;
function resize(){
  width=innerWidth;height=innerHeight;pixelRatio=Math.min(devicePixelRatio,1.6);
  canvas.width=Math.round(width*pixelRatio);canvas.height=Math.round(height*pixelRatio);
  setBounds(width/height);
}
// ---- HD or Lite ----
// HD: 420 spheres at full detail. Lite: 210 spheres, lighter detail and shadows, for phones that need it.
// Phones start in Lite and computers in HD; anyone can switch, and the choice is remembered.
// A phone or tablet: touch is the main input and nothing can hover (no mouse or trackpad).
const isPhone=navigator.userAgentData?.mobile??(matchMedia('(pointer: coarse)').matches&&matchMedia('(hover: none)').matches);
let chosenMode=null;try{chosenMode=localStorage.getItem('umbra.mode')}catch{}
let lite=chosenMode?chosenMode==='lite':isPhone;
setCount(lite?210:420);
resize();reset();addEventListener('resize',resize);
// Open with the light in a clear gap of the opening arrangement, scaled to the screen width.
const homeLamp=()=>{lamp.x=-1.75*Math.min(1,bounds().halfWidth/15.6);lamp.y=.25};homeLamp();
const project=(x,y,z)=>{const k=height/(fov*(eye-z));return [width/2+x*k,height/2-y*k,k]};
function wash(x,y,rx,ry,colors){
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,0,0,0,1);
  for(const [stop,color] of colors)g.addColorStop(stop,color);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
function line(x1,y1,x2,y2,color){
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=.8;ctx.stroke();
}
const particles=Array.from({length:92},(_,i)=>[Math.sin(i*517.3+3)*.5+.5,Math.sin(i*623.1+7)*.5+.5,.4+(i%7)*.1]);
function backdrop(lx,ly){
  const {halfWidth,floor,ceiling}=bounds();
  const [L,T]=project(-halfWidth,ceiling,-depth),[R,B]=project(halfWidth,floor,-depth);
  ctx.fillStyle='#06090d';ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#0c1117';ctx.fillRect(L,T,R-L,B-T);
  wash(lx,ly,width*.75,height*.81,[[0,'#475767a3'],[.3,'#29384791'],[.68,'#17233070'],[1,'#11182200']]);
  for(const [x,xe] of [[L,0],[R,width]]){
    line(x,T,x,B,'#8d9ca51d');line(x,T,xe,0,'#8995a720');line(x,B,xe,height,'#788a9a39');
  }
  line(L,T,R,T,'#aebabf16');
  const floorPaint=ctx.createLinearGradient(0,B,0,height);floorPaint.addColorStop(0,'#121a22');floorPaint.addColorStop(1,'#060a0e');
  ctx.save();ctx.beginPath();ctx.moveTo(L,B);ctx.lineTo(R,B);ctx.lineTo(width,height/2+(B-height/2)*(width/2)/(R-width/2));ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.lineTo(0,height/2+(B-height/2)*(width/2)/(R-width/2));ctx.closePath();ctx.clip();
  ctx.fillStyle=floorPaint;ctx.fillRect(0,B,width,height);
  const floorLight=project(lamp.x,floor,lamp.z);
  wash(floorLight[0],floorLight[1],height*.62,height*.19,[[0,'#bfc8cb57'],[.22,'#a4b1bd43'],[.65,'#71808d20'],[1,'#5f738300']]);
  if(lamp.boost>.002){
    ctx.globalCompositeOperation='screen';ctx.globalAlpha=lamp.boost*.65;
    wash(floorLight[0],floorLight[1],height*.55,height*.16,[[0,'#f4daba'],[.28,'#c9ac814d'],[1,'#bca47700']]);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  }
  for(let x=-Math.ceil(halfWidth/3)*3;x<=halfWidth;x+=3){const a=project(x,floor,-depth),b=project(x,floor,depth+3);line(a[0],a[1],b[0],b[1],'#838f9a1b')}
  for(let z=-depth;z<=depth+3;z+=3){const a=project(-halfWidth,floor,z),b=project(halfWidth,floor,z);line(a[0],a[1],b[0],b[1],'#939fac1c')}
  for(const b of balls){if(b.r<.3)continue;const dist=b.y-floor-b.r;const [x,y,k]=project(b.x+(b.x-lamp.x)*.045*dist,floor,b.z);const a=Math.min(.55,.38/(.7+dist*.27));wash(x,y,k*(b.r+.09*dist)*1.3,k*(b.r+.06*dist)*.32,[[0,'rgba(0,3,6,'+a+')'],[1,'#00000000']])}
  ctx.restore();line(L,B,R,B,'#b5c1c837');
  for(const [x,y,r] of particles){ctx.fillStyle='rgba(195,211,228,'+(r*.27)+')';ctx.beginPath();ctx.arc(x*width,y*height,r,0,Math.PI*2);ctx.fill()}
}
function glow(x,y){
  const s=Math.min(width,height);ctx.save();ctx.globalCompositeOperation='screen';
  const halo=s*(.22+lamp.boost*.11);
  wash(x,y,halo,halo,[[0,'#fff2d7eb'],[.035,'#ffeac1dc'],[.09,'#ffe7bac9'],[.2,'#e9cc955e'],[.45,'#b3956425'],[1,'#aa907000']]);
  wash(x,y,s*.14,s*.002,[[0,'#fff5d6'],[.14,'#ffdfa8a6'],[1,'#e9d5aa00']]);
  wash(x,y,s*.002,s*.05,[[0,'#fff7df'],[1,'#ffebb900']]);
  ctx.shadowColor='#ffdaa1';ctx.shadowBlur=12;ctx.fillStyle='#fffefa';ctx.beginPath();ctx.arc(x,y,Math.max(4.8,s*.0082),0,Math.PI*2);ctx.fill();ctx.restore();
}
function fallbackBalls(){
  for(const b of [...balls].sort((a,b)=>a.z-b.z)){
    const [x,y,k]=project(b.x,b.y,b.z),r=b.r*k;
    ctx.drawImage(steel[b.finish],x-r,y-r,r*2,r*2);
    drawBrushing(ctx,b,x,y,r);
    const dx=lamp.x-b.x,dy=lamp.y-b.y,dz=lamp.z-b.z,d=Math.hypot(dx,dy,dz)||.001;
    const hz=dz/d+1,hn=Math.hypot(dx/d,dy/d,hz)||1;
    const sx=x+r*dx/d/hn,sy=y-r*dy/d/hn,shine=Math.min(1,(.25+4/(d+.5))*(1+lamp.boost*1.8));
    const wr=Math.max(.6,r*.16)*(1+lamp.boost*.75),hr=Math.max(.6,r*.14)*(1+lamp.boost*.75);ctx.globalAlpha=shine;ctx.drawImage(glint,sx-wr,sy-hr,wr*2,hr*2);ctx.globalAlpha=1;
  }
}
function frame(ms){
  const dt=priorTime?Math.min(.075,(ms-priorTime)/1000):0;priorTime=ms;
  if(ms-lastMovement>70)motionTarget=0;
  const response=motionTarget>lamp.boost?17:4.5;
  lamp.boost+=(motionTarget-lamp.boost)*(1-Math.exp(-dt*response));
  steerByHand(dt);chargeAndRelease(dt);flyOrb(dt);glideHue(dt);
  if(!paused){acc+=dt;while(acc>=1/90){step(1/90,gravity);acc-=1/90}}
  audio.update(dt,{impacts,lamp,fx,balls,halfWidth:bounds().halfWidth,eye});
  if(gpu){try{gpu.render(width,height,paused)}catch(error){console.warn('GPU renderer stopped:',error);gpu=null;$('stage').replaceChildren();document.documentElement.dataset.renderer='Canvas'}}
  if(!gpu){
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);const [x,y]=project(lamp.x,lamp.y,lamp.z);
    backdrop(x,y);glow(x,y);
    const pin=$('pin');pin.style.transform='translate3d('+x+'px,'+y+'px,0)';
    pin.style.setProperty('--boost',lamp.boost.toFixed(3));
    fallbackBalls();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
import('./gpu.js').then(m=>m.startGPU($('stage'),{lite,onStruggle:()=>{if(!chosenMode&&!lite){setMode(true);say('Switched to Lite for smoother motion')}}})).then(engine=>{gpu=engine;document.documentElement.dataset.renderer=engine.backend}).catch(error=>{console.info('Using the canvas renderer:',error.message);document.documentElement.dataset.renderer='Canvas'});
let last=null,activeTouch=null;
function move(x,y,t,hit=true,tremor=0){
  // Keep the light a little way off the walls, floor and ceiling, where shadows would smear at grazing angles.
  const k=height/(fov*(eye-lamp.z)),{halfWidth,floor,ceiling}=bounds();
  const nx=Math.max(-halfWidth+1.2,Math.min(halfWidth-1.2,(x-width*.5)/k)),ny=Math.max(floor+1,Math.min(ceiling-1,(height*.5-y)/k));
  // While the orb is in flight, the hand or pointer only aims: it's where the orb returns and is caught.
  if(lamp.free){lamp.aimX=nx;lamp.aimY=ny;last=t;return}
  if(hit&&last!==null){
    const seconds=Math.max(1/500,(t-last)/1000);
    // Small, steady motions (like a hand's natural tremor) don't flare the light.
    const speed=Math.max(0,Math.hypot(nx-lamp.x,ny-lamp.y)/seconds-tremor);
    motionTarget=speed/(speed+19);
    lastMovement=performance.now();
    if(!paused&&!(lamp.charge>0))sweep(lamp.x,lamp.y,nx,ny,Math.min(.1,seconds));
  }
  lamp.x=nx;lamp.y=ny;last=t;
}
canvas.addEventListener('pointerdown',e=>{if(!e.isPrimary)return;activeTouch=e.pointerId;canvas.setPointerCapture(e.pointerId);move(e.clientX,e.clientY,e.timeStamp,e.pointerType==='mouse')});
canvas.addEventListener('pointermove',e=>{if(!e.isPrimary||(e.pointerType!=='mouse'&&activeTouch!==e.pointerId))return;move(e.clientX,e.clientY,e.timeStamp)});
for(const name of ['pointerup','pointercancel','lostpointercapture','pointerleave'])canvas.addEventListener(name,()=>{activeTouch=null;last=null});
function say(s){$('announce').textContent=s}
$('gravity').onclick=()=>{gravity=!gravity;$('gravity').setAttribute('aria-checked',gravity);say(gravity?'Gravity on':'Gravity off')};
$('pause').onclick=()=>{paused=!paused;$('state').textContent=paused?'Paused':'Live';document.body.classList.toggle('paused',paused);$('pause').setAttribute('aria-label',paused?'Resume simulation':'Pause simulation');$('pause').title=paused?'Resume (Space)':'Pause (Space)';$('pauseIcon').innerHTML=paused?'<path d="m7 4 12 8-12 8z"/>':'<path d="M8 5v14M16 5v14"/>';say(paused?'Simulation paused':'Simulation running')};
$('reset').onclick=()=>{reset();homeLamp();Object.assign(lamp,{size:1,z:HOME_Z,hue:0,free:false,charge:0,over:0,tier:0,stun:0});hueTarget=null;last=null;acc=0;motionTarget=lamp.boost=0;say('Spheres reset')};
if(!document.fullscreenEnabled)$('fullscreen').disabled=true;
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{say('Fullscreen unavailable')}};
document.addEventListener('fullscreenchange',()=>{$('fullscreen').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen')});
if(matchMedia('(pointer: coarse)').matches)$('hint').textContent='Swipe the light through the spheres.';
const defaultHint=$('hint').textContent;

// ---- Hands ----
const hands=createHands({video:$('handvideo'),overlay:$('handlines'),lostMs:new URLSearchParams(location.search).has('handsim')?3000:300,onStatus:(msg,isError)=>{
  if(msg==='ready'){$('hint').textContent='Open hand steers. Hold a fist to charge (gold, ember, violet), then open to release, or open mid-swing to throw it. Tilt like a dial for colour. Two hands: pull apart, squeeze, or clap for thunder.';say('Hand control on');return}
  $('hint').textContent=msg;if(isError){say(msg);setHandsUI(false)}
}});
function setHandsUI(on){document.documentElement.dataset.hands=on?'on':'off';$('hands').setAttribute('aria-checked',on);if(!on)$('hint').textContent=defaultHint}
$('hands').onclick=async()=>{
  if(hands.state.active){hands.stop();setHandsUI(false);say('Hand control off');return}
  setHandsUI(true);if(!await hands.start())setHandsUI(false);
};
const PALETTE_N=8;let hueTarget=null;
// V steps to the next colour, gliding there.
function nextColour(){const base=hueTarget??lamp.hue;hueTarget=(Math.floor(base+.5)+1)%PALETTE_N}
function glideHue(dt){if(hueTarget===null)return;let d=((hueTarget-lamp.hue)%PALETTE_N+PALETTE_N*1.5)%PALETTE_N-PALETTE_N/2;
  if(Math.abs(d)<.01){lamp.hue=hueTarget;hueTarget=null;return}lamp.hue=(lamp.hue+d*(1-Math.exp(-dt*5))+PALETTE_N)%PALETTE_N}
const SIZE_MIN=.5,SIZE_MAX=2,clampSize=v=>Math.max(SIZE_MIN,Math.min(SIZE_MAX,v));
let spanHist=[],lastClap=0;
let handCount=0,easeUntil=0,spanStart=0,sizeStart=1,lastSize=1,glideX=null,glideY=null,lampVX=0,lampVY=0,prevLX=0,prevLY=0;
function steerByHand(dt){
  const s=hands.state,now=performance.now(),count=s.active?s.count:0;
  if(count!==handCount){
    // Switching between one and two hands moves the steering point; glide there instead of jumping.
    last=null;easeUntil=now+450;
    if(count===2){spanStart=s.span;sizeStart=lamp.size}
    handCount=count;
  }
  lamp.z+=(HOME_Z-lamp.z)*(1-Math.exp(-dt*3));
  if(count===0){glideX=null;return}
  if(count===2&&spanStart>0){
    // Pull apart to expand, squeeze together to compress. Eased, so a noisy frame can't make it jump.
    const target=clampSize(sizeStart*Math.pow(s.span/spanStart,1.15));
    lamp.size+=(target-lamp.size)*(1-Math.exp(-dt*8));
    // While expanding, the light's reach gently pushes nearby spheres back.
    const growth=(lamp.size-lastSize)/Math.max(dt,1e-3);
    if(!paused&&growth>.05)repel(lamp.x,lamp.y,lamp.z+.18,1.2+lamp.size*1.8,growth*.9,dt);
  }
  lastSize=lamp.size;
  // Thunderclap: bring two hands together fast (the gap halves in a quarter second).
  if(count===2){spanHist.push([now,s.span]);while(spanHist.length&&now-spanHist[0][0]>260)spanHist.shift();
    const [t0,s0]=spanHist[0];
    if(now-t0>120&&s0>2.1&&s.span<s0*.5&&now-lastClap>1200&&!paused&&!lamp.free){
      lastClap=now;spanHist.length=0;const z=lamp.z+.18;
      burst(lamp.x,lamp.y,z,.45);shockwave(lamp.x,lamp.y,z,1,15,22);lamp.flare=1.4;lamp.boost=1;
      emit('clap',{x:lamp.x});buzz(80);say('Thunderclap');
    }}else spanHist.length=0;
  // Dial: an open hand held tilted past ~35 degrees turns the light through its colours.
  if(count===1&&!s.fist&&Math.abs(s.twist)>.6){lamp.hue=(lamp.hue+Math.sign(s.twist)*(Math.abs(s.twist)-.6)*2.4*dt+PALETTE_N*8)%PALETTE_N;hueTarget=null}
  // The camera reports the hand ~30 times a second; the light glides toward it every screen frame so it
  // never moves in steps. A slower glide just after switching hands avoids a jump.
  const tx=s.x*width,ty=s.y*height;
  if(glideX===null){const [cx,cy]=project(lamp.x,lamp.y,lamp.z);glideX=cx;glideY=cy}
  const k=1-Math.exp(-dt*(now<easeUntil?8:16));
  glideX+=(tx-glideX)*k;glideY+=(ty-glideY)*k;
  // While gathering, the light carries spheres instead of knocking them away.
  move(glideX,glideY,now,now>=easeUntil&&!(lamp.charge>0),2.5);
}
// ---- Charge, release, throw and catch ----
// Holding a fist (or C) charges the orb in stages: level 1 at a quarter, level 2 past halfway, level 3 when full.
// It holds at full for as long as you like, shimmering gently. Opening the hand releases by level:
// a push, a shockwave, or a nova. Opening it mid-swing throws the orb instead.
const LEVELS=[.25,.6,1],levelOf=c=>c>=1?3:c>=.6?2:c>=.25?1:0;
let overTime=0,flickX=0,flickY=0;
const buzz=ms=>{try{if(hands.state.active)navigator.vibrate?.(ms)}catch{}};
function chargeAndRelease(dt){
  // The light's own velocity, smoothed: carried spheres move with it, and it sets the speed of a throw.
  if(dt>0){lampVX+=((lamp.x-prevLX)/dt-lampVX)*Math.min(1,dt*12);lampVY+=((lamp.y-prevLY)/dt-lampVY)*Math.min(1,dt*12)}
  prevLX=lamp.x;prevLY=lamp.y;
  // The flick: the recent peak velocity, fading over ~150 ms, so a throw reads the swing, not one frame of it.
  {const f=Math.exp(-dt*7);flickX*=f;flickY*=f;if(Math.hypot(lampVX,lampVY)>Math.hypot(flickX,flickY)){flickX=lampVX;flickY=lampVY}}
  if(lamp.stun>0)lamp.stun=Math.max(0,lamp.stun-dt);
  if(lamp.free)return;
  const charging=keyCharge||(hands.state.active&&hands.state.count===1&&hands.state.fist);
  const z=lamp.z+.18;
  if(charging&&!(lamp.stun>0)){
    if(paused)return;
    const before=levelOf(lamp.charge);
    lamp.charge=Math.min(1,lamp.charge+dt*.5);lamp.tier=levelOf(lamp.charge);
    if(lamp.tier>before){emit('tier',{tier:lamp.tier,x:lamp.x});buzz(12*lamp.tier)}
    // Full charge: a steady, gentle shimmer that never goes off by itself.
    if(lamp.charge>=1){overTime+=dt;lamp.over=Math.min(.3,overTime/4)}
    attract(lamp.x,lamp.y,z,.5+lamp.charge,dt,lampVX,lampVY);
  }else if(lamp.charge>0)release();
}
function release(){
  const c=lamp.charge,level=levelOf(c),z=lamp.z+.18,speed=Math.hypot(flickX,flickY);
  lamp.charge=0;lamp.tier=0;lamp.over=0;overTime=0;
  if(paused)return;
  if(level>=1&&speed>9){throwOrb(c,speed);return}
  if(level===0){emit('fizzle',{x:lamp.x});return}
  if(level===1){burst(lamp.x,lamp.y,z,.6);lamp.flare=.5}
  else if(level===2){burst(lamp.x,lamp.y,z,.35);shockwave(lamp.x,lamp.y,z,.85,12,16);lamp.flare=1}
  else{burst(lamp.x,lamp.y,z,.5);shockwave(lamp.x,lamp.y,z,1.25,18,20);lamp.flare=1.6;
    for(const b of balls){const d=Math.hypot(b.x-lamp.x,b.y-lamp.y,b.z-z);if(d<6)heatUp(b,.9*(1-d/6))}}
  lamp.boost=Math.max(lamp.boost,.4+.2*level);
  emit('release',{level,x:lamp.x,speed:+speed.toFixed(1)});buzz(40*level);say(['','Released','Shockwave','Nova'][level]);
}
function throwOrb(c,speed){
  const k=Math.min(1.35,34/speed*1.35);
  Object.assign(lamp,{free:true,flyT:0,flyCharge:c,vx:flickX*k,vy:flickY*k,aimX:lamp.x,aimY:lamp.y});
  emit('throw',{x:lamp.x,strength:Math.min(1,speed/25)});buzz(30);say('Thrown');
}
function flyOrb(dt){
  if(!lamp.free||paused||dt<=0)return;
  lamp.flyT+=dt;
  const {halfWidth,floor,ceiling}=bounds(),z=lamp.z+.18,R=.42*lamp.size;
  // After a moment in the air, it's drawn back toward your hand (or the pointer).
  if(lamp.flyT>.9){const pull=Math.min(1,(lamp.flyT-.9)*.9);
    lamp.vx+=((lamp.aimX-lamp.x)*9-lamp.vx*2.4)*pull*dt;lamp.vy+=((lamp.aimY-lamp.y)*9-lamp.vy*2.4)*pull*dt}
  const drag=Math.exp(-dt*.3);lamp.vx*=drag;lamp.vy*=drag;
  lamp.x+=lamp.vx*dt;lamp.y+=lamp.vy*dt;
  const strike=(sp)=>{if(sp<2)return;emit('strike',{x:lamp.x,y:lamp.y,strength:Math.min(1,sp/24)});buzz(Math.min(60,sp*3));
    if(lamp.flyCharge>.1){shockwave(lamp.x,lamp.y,z,lamp.flyCharge*.75,9,16);lamp.flare=Math.max(lamp.flare||0,lamp.flyCharge);lamp.flyCharge*=.55}};
  const L=-halfWidth+1,Rt=halfWidth-1,B=floor+.9,T=ceiling-.9;
  if(lamp.x<L){lamp.x=L;strike(-lamp.vx);lamp.vx=Math.abs(lamp.vx)*.82}else if(lamp.x>Rt){lamp.x=Rt;strike(lamp.vx);lamp.vx=-Math.abs(lamp.vx)*.82}
  if(lamp.y<B){lamp.y=B;strike(-lamp.vy);lamp.vy=Math.abs(lamp.vy)*.82}else if(lamp.y>T){lamp.y=T;strike(lamp.vy);lamp.vy=-Math.abs(lamp.vy)*.82}
  const hit=plow(lamp.x,lamp.y,z,lamp.vx,lamp.vy,R);if(hit>3)emit('plow',{x:lamp.x,strength:Math.min(1,hit/18)});
  const sp=Math.hypot(lamp.vx,lamp.vy);motionTarget=Math.max(motionTarget,Math.min(.85,sp/26));lastMovement=performance.now();
  // Catch: it settles into your hand when it comes back; a closed fist grabs it from farther away.
  const grab=keyCharge||(hands.state.present&&hands.state.fist),d=Math.hypot(lamp.aimX-lamp.x,lamp.aimY-lamp.y);
  if(lamp.flyT>.45&&d<(grab?2.4:1.1)){
    lamp.free=false;last=null;glideX=null;easeUntil=performance.now()+300;
    emit('catch',{x:lamp.x});buzz(25);say('Caught');
  }
}
// Scroll to expand or compress the light.
canvas.addEventListener('wheel',e=>{e.preventDefault();lamp.size=clampSize(lamp.size*Math.exp(-e.deltaY*.0012));lastSize=lamp.size},{passive:false});
// ?handsim drives synthetic hands for testing without a camera, cycling through every gesture.
if(new URLSearchParams(location.search).has('handsim')){
  setHandsUI(true);const t0=performance.now();
  const shape=(cx,cy,sc,fist,flip=1)=>{const pts=[[0,0]];
    pts.push([-.05,-.03],[-.08,-.06],[-.1,-.09],fist?[-.06,-.1]:[-.12,-.12]);
    for(const [mx,len] of [[-.035,.1],[0,.11],[.035,.1],[.065,.08]]){const my=-.12;
      pts.push([mx,my]);for(const f of [.4,.7,1])pts.push(fist?[mx*.9,my+.03*f+.01]:[mx*1.08,my-len*f])}
    return pts.map(([x,y])=>({x:cx+x*sc*flip,y:cy+y*sc,z:0}))};
  window.__simPhase='';
  (function sim(){const t=((performance.now()-t0)/1000)%21,list=[];
    if(t<4){window.__simPhase='steer';list.push(shape(.5+.2*Math.sin(t*1.2),.6,1,false))}
    else if(t<8){window.__simPhase='fist';list.push(shape(.5,.6,1,true))}
    else if(t<9.5){window.__simPhase='release';list.push(shape(.5,.6,1,false))}
    else if(t<12.5){window.__simPhase='apart';const sp=.12+.13*Math.min(1,(t-9.5)/2);list.push(shape(.5+sp,.6,1,false,-1),shape(.5-sp,.6,1,false))}
    else if(t<15.5){window.__simPhase='squeeze';const sp=.25-.17*Math.min(1,(t-12.5)/2);list.push(shape(.5+sp,.6,1,false,-1),shape(.5-sp,.6,1,false))}
    else if(t<19){window.__simPhase='dial';const a=.95,c=Math.cos(a),sn=Math.sin(a);list.push(shape(.5,.6,1,false).map(p=>({x:.5+((p.x-.5)*c-(p.y-.6)*sn*.75),y:.6+((p.x-.5)*sn/.75+(p.y-.6)*c),z:0})))}
    else window.__simPhase='none';
    hands.simulate(list);requestAnimationFrame(sim)})();
}
addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey)return;if(e.code==='Space'&&e.target.closest('button'))return;
  if(e.code==='KeyC'){e.preventDefault();keyCharge=true;return}
  if(e.code==='KeyM'){e.preventDefault();if(!e.repeat)$('sound').click();return}
  if(e.code==='KeyV'){e.preventDefault();if(!e.repeat){nextColour();say('Next colour')}return}
  const action={Space:'pause',KeyG:'gravity',KeyR:'reset',KeyH:'hands'}[e.code];if(action){e.preventDefault();if(!e.repeat)$(action).click();return}
  const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(dir){e.preventDefault();const [x,y]=project(lamp.x,lamp.y,lamp.z);last=performance.now()-35;move(Math.max(0,Math.min(width,x+dir[0]*22)),Math.max(0,Math.min(height,y+dir[1]*22)),performance.now())}});
document.addEventListener('visibilitychange',()=>{priorTime=0;last=null;acc=0});
addEventListener('keyup',e=>{if(e.code==='KeyC')keyCharge=false});
addEventListener('blur',()=>{keyCharge=false});

// ---- Sound ----
// The first tap or key press anywhere unlocks audio (browsers require it).
// The button cycles Plasma only (the default: no sphere clinks), Sound, Musical, Muted.
for(const ev of ['pointerdown','keydown','touchstart'])addEventListener(ev,()=>audio.unlock(),{passive:true});
const soundMode=()=>!audio.on?'off':!audio.clinks?'plasma':audio.musical?'musical':'on';
function soundUI(){
  const mode=soundMode();
  $('sound').dataset.mode=mode;$('sound').setAttribute('aria-checked',mode!=='off');
  $('soundLabel').textContent={on:'Sound',musical:'Musical',plasma:'Plasma only',off:'Muted'}[mode];
}
$('sound').onclick=()=>{audio.unlock();
  const next={plasma:'on',on:'musical',musical:'off',off:'plasma'}[soundMode()];
  audio.setOn(next!=='off');audio.setClinks(next==='on'||next==='musical');audio.setMusical(next==='musical');
  say({on:'Sound on',musical:'Musical mode: collisions play a scale',plasma:'Plasma only: sphere clinks muted',off:'Sound off'}[next]);
  soundUI()};
soundUI();


function modeUI(){$('mode').textContent=lite?'Lite':'HD';$('mode').title=lite?'Lite: 210 spheres, lighter rendering. Click for HD.':'HD: 420 spheres, full detail. Click for Lite.';$('mode').dataset.mode=lite?'lite':'hd'}
function setMode(l){
  lite=l;setCount(lite?210:420);reset();homeLamp();
  Object.assign(lamp,{size:1,z:HOME_Z,free:false,charge:0,over:0,tier:0,stun:0});last=null;acc=0;
  gpu?.setMode(lite);modeUI();
}
$('mode').onclick=()=>{setMode(!lite);chosenMode=lite?'lite':'hd';try{localStorage.setItem('umbra.mode',chosenMode)}catch{}
  say(lite?'Lite mode: 210 spheres, lighter rendering':'HD mode: 420 spheres, full detail')};
modeUI();
