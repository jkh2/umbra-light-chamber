// The chamber, the spheres and the orb share one lit 3D scene. The orb is a real emitter:
// it lights the room, casts every sphere's shadow, appears in the steel, and blooms.
import * as T from 'three/webgpu';
import {pass,min,vec3,float,Fn,uniform,time,positionLocal,normalView,positionViewDirection,uv,mx_fractal_noise_float,abs,pow,mix,dot,length,max,clamp,instancedDynamicBufferAttribute} from 'three/tsl';
import {bloom} from './vendor/addons/BloomNode.js';
import {eye,balls,lamp,MAX_BALLS,bounds,depth,waves,emit,heatUp} from './physics.js';
import {brushedMap} from './optics.js';

const FRONT=3, PANEL=3;
// Warm tungsten at rest; a hard flick heats the orb toward white.
// Plasma colours the dial moves through, as linear light colours. White first; a hard flick drives any
// colour toward white-hot. Saturated colours are lifted so a blue light still lights the room.
const PALETTE=[[1,.98,.95],[1,.6,.14],[1,.2,.05],[1,.16,.42],[.58,.18,1],[.18,.4,1],[.12,.85,1],[.22,1,.32]].map(c=>{
  const col=new T.Color(...c),lum=.2126*col.r+.7152*col.g+.0722*col.b,k=Math.max(1,.55/lum);return col.multiplyScalar(Math.min(1.8,k))});
const REST=new T.Color(), HOT=new T.Color(), tint=new T.Color(), WHITE_HOT=new T.Color(.88,.92,1);
// Charge levels have their own colours, blended over the light's colour as it charges: gold, ember, then violet-white.
const LEVEL_COLOURS=[[0,null],[.25,new T.Color(1,.72,.22)],[.6,new T.Color(1,.3,.08)],[1,new T.Color(.78,.55,1)]];
const chargeCol=new T.Color(),OVER_A=new T.Color(.7,.45,1),OVER_B=new T.Color(1,1,1);
function chargeColour(c,base,out){
  for(let i=1;i<LEVEL_COLOURS.length;i++){const [c1,col1]=LEVEL_COLOURS[i],[c0,col0]=LEVEL_COLOURS[i-1];
    if(c<=c1){const f=(c-c0)/(c1-c0);return out.copy(col0||base).lerp(col1,f)}}
  return out.copy(LEVEL_COLOURS[3][1]);
}
function paletteAt(h,out){const n=PALETTE.length,i=Math.floor(((h%n)+n)%n),f=((h%n)+n)%n-i,s=f*f*(3-2*f);return out.copy(PALETTE[i]).lerp(PALETTE[(i+1)%n],s)}
const ORB_R=.36, ARC_MAX=4, ARC_PTS=20;

const TIERS={
  high:{ratio:1.75,shadow:1024,env:128,envEvery:2,bloomRes:1,glints:true},
  medium:{ratio:1.35,shadow:768,env:96,envEvery:3,bloomRes:.75,glints:true},
  low:{ratio:1.1,shadow:512,env:64,envEvery:5,bloomRes:.5,glints:false}
};
const ORDER=['high','medium','low'];
// Lite always renders at the low tier; HD starts high (medium on modest CPUs) on any device, phones included.
function pickTier(lite){
  const q=new URLSearchParams(location.search).get('q');
  if(TIERS[q])return q;
  return lite?'low':(navigator.hardwareConcurrency||4)<=4?'medium':'high';
}
// Sphere detail by size group (matching how physics creates them: 10 big, 75 medium, the rest small).
// HD draws every sphere at full detail. Lite trims the smaller ones, which look the same at their size.
const GROUPS=[[0,10],[10,85],[85,MAX_BALLS]];
const DETAIL={hd:[[48,32],[48,32],[48,32]],lite:[[48,32],[24,16],[12,8]]};

// Concrete-like panels: soft mottling, fine grain and recessed seams on a three-unit grid.
function panelTextures(seed,tone){
  const S=512,c=document.createElement('canvas'),r=document.createElement('canvas');c.width=c.height=r.width=r.height=S;
  const g=c.getContext('2d'),h=r.getContext('2d');
  let s=seed;const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
  g.fillStyle=tone;g.fillRect(0,0,S,S);h.fillStyle='#c8c8c8';h.fillRect(0,0,S,S);
  for(let i=0;i<70;i++){
    const x=rand()*S,y=rand()*S,rad=40+rand()*170,a=rand()*.07,light=rand()<.5;
    for(const [ox,oy] of [[0,0],[S,0],[-S,0],[0,S],[0,-S]]){
      const gr=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,rad);
      gr.addColorStop(0,light?`rgba(255,255,255,${a})`:`rgba(0,0,0,${a*1.4})`);gr.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr;g.fillRect(0,0,S,S);
      const hr=h.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,rad);
      hr.addColorStop(0,light?`rgba(0,0,0,${a*2})`:`rgba(255,255,255,${a*2})`);hr.addColorStop(1,'rgba(0,0,0,0)');
      h.fillStyle=hr;h.fillRect(0,0,S,S);
    }
  }
  const im=g.getImageData(0,0,S,S),rm=h.getImageData(0,0,S,S);
  for(let p=0;p<im.data.length;p+=4){
    const n=(rand()-.5)*14;im.data[p]+=n;im.data[p+1]+=n;im.data[p+2]+=n;
    const m=(rand()-.5)*30;rm.data[p]+=m;rm.data[p+1]+=m;rm.data[p+2]+=m;
  }
  g.putImageData(im,0,0);h.putImageData(rm,0,0);
  // Seams sit on the tile border so they meet cleanly when the texture repeats.
  g.fillStyle='rgba(0,0,0,.55)';g.fillRect(0,0,S,3);g.fillRect(0,0,3,S);
  g.fillStyle='rgba(255,255,255,.07)';g.fillRect(0,3,S,1);g.fillRect(3,0,1,S);
  h.fillStyle='#ffffff';h.fillRect(0,0,S,3);h.fillRect(0,0,3,S);
  const map=new T.CanvasTexture(c),rough=new T.CanvasTexture(r);
  map.colorSpace=T.SRGBColorSpace;
  for(const t of [map,rough]){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8}
  return {map,rough};
}

function glowSprite(k=90){
  const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');
  const gr=g.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
  // Roughly inverse-square near the core, fading to nothing at the edge.
  for(let i=0;i<=48;i++){const t=i/48,v=Math.max(0,1/(1+t*t*k)-1/(1+k))/(1-1/(1+k))*(1-t*t)**2;gr.addColorStop(t,`rgba(255,255,255,${v})`)}
  g.fillStyle=gr;g.fillRect(0,0,S,S);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}
function streakSprite(){
  const W=512,H=32,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  const gx=g.createLinearGradient(0,0,W,0);gx.addColorStop(0,'rgba(255,255,255,0)');gx.addColorStop(.5,'rgba(255,255,255,1)');gx.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gx;g.fillRect(0,0,W,H);
  g.globalCompositeOperation='destination-in';
  const gy=g.createLinearGradient(0,0,0,H);gy.addColorStop(0,'rgba(0,0,0,0)');gy.addColorStop(.5,'rgba(0,0,0,1)');gy.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gy;g.fillRect(0,0,W,H);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}

export async function startGPU(container,{lite=false,onStruggle=null}={}){
  const locked=!!TIERS[new URLSearchParams(location.search).get('q')];
  let tierName=pickTier(lite),tier=TIERS[tierName],shadowFrame=0,struggle=0;
  const renderer=new T.WebGPURenderer({antialias:true,powerPreference:'high-performance',forceWebGL:new URLSearchParams(location.search).has('gl')});
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio,tier.ratio));
  renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;

  const scene=new T.Scene();scene.background=new T.Color(0,0,0);
  const cam=new T.PerspectiveCamera(44,1,.1,80);cam.position.z=eye;

  // Live reflections come from a twin of the chamber lit by its own unshadowed copy of the orb,
  // without spheres (the orb's own glint comes from the light's specular, so it isn't doubled).
  const envScene=new T.Scene();envScene.background=new T.Color(0,0,0);
  const envTarget=new T.WebGLCubeRenderTarget(tier.env,{type:T.HalfFloatType,generateMipmaps:false});
  const envCam=new T.CubeCamera(.05,60,envTarget);envScene.add(envCam);
  scene.environment=envTarget.texture;scene.environmentIntensity=1;

  // The chamber.
  const wallTex=panelTextures(17,'#242b35'),floorTex=panelTextures(41,'#2a313b'),ceilTex=panelTextures(73,'#1b2028');
  const surface=(tex,rough,metal=0)=>{const map=tex.map.clone(),rm=tex.rough.clone();
    return new T.MeshStandardMaterial({map,roughnessMap:rm,roughness:rough,metalness:metal,color:0xffffff})};
  const room={
    floor:new T.Mesh(new T.PlaneGeometry(1,1),surface(floorTex,.62,.15)),
    ceiling:new T.Mesh(new T.PlaneGeometry(1,1),surface(ceilTex,.9)),
    back:new T.Mesh(new T.PlaneGeometry(1,1),surface(wallTex,.82)),
    left:new T.Mesh(new T.PlaneGeometry(1,1),surface(wallTex,.82)),
    right:new T.Mesh(new T.PlaneGeometry(1,1),surface(wallTex,.82))
  };
  const twins=[];
  for(const m of Object.values(room)){m.receiveShadow=true;scene.add(m);const t=new T.Mesh(m.geometry,m.material);twins.push([m,t]);envScene.add(t)}
  // The wall behind the viewer: never seen directly, but it is what the steel faces.
  const behind=new T.Mesh(room.back.geometry,room.back.material);behind.rotation.y=Math.PI;envScene.add(behind);
  room.floor.rotation.x=-Math.PI/2;room.ceiling.rotation.x=Math.PI/2;
  room.left.rotation.y=Math.PI/2;room.right.rotation.y=-Math.PI/2;
  let roomKey='';
  function fitRoom(){
    const {halfWidth,floor,ceiling}=bounds(),key=halfWidth.toFixed(3)+floor+ceiling;
    if(key===roomKey)return;roomKey=key;
    const W=halfWidth*2,H=ceiling-floor,L=depth*2+FRONT,zc=(FRONT)/2;
    const set=(m,w,h,x,y,z)=>{m.scale.set(w,h,1);m.position.set(x,y,z);
      for(const t of [m.material.map,m.material.roughnessMap]){t.repeat.set(w/PANEL,h/PANEL)}};
    set(room.floor,W,L,0,floor,zc);set(room.ceiling,W,L,0,ceiling,zc);
    set(room.back,W,H,0,(floor+ceiling)/2,-depth);
    set(room.left,L,H,-halfWidth,(floor+ceiling)/2,zc);set(room.right,L,H,halfWidth,(floor+ceiling)/2,zc);
    for(const [m,t] of twins){t.position.copy(m.position);t.rotation.copy(m.rotation);t.scale.copy(m.scale)}
    behind.scale.copy(room.back.scale);behind.position.set(0,(floor+ceiling)/2,depth+FRONT);
  }
  fitRoom();

  // A whisper of bounce light so the far side of each sphere is never pure black.
  const bounce=new T.HemisphereLight(0x6b7f94,0x141a20,.16);scene.add(bounce);envScene.add(bounce.clone());

  // The spheres.
  const finish=new T.CanvasTexture(brushedMap());finish.colorSpace=T.SRGBColorSpace;finish.anisotropy=8;
  // Steel that can hold charge: each sphere's heat colour glows through its own emissive channel.
  const groups=GROUPS.map(([a,b])=>{
    const n=b-a,heat=new T.InstancedBufferAttribute(new Float32Array(n*3),3);heat.setUsage(T.DynamicDrawUsage);
    const steel=new T.MeshStandardNodeMaterial({color:0xf2f4f7,map:finish,metalness:1,roughness:.045,envMapIntensity:1.6});
    // Mostly at the rim, so a charged sphere still reads as polished steel glowing from within.
    steel.emissiveNode=instancedDynamicBufferAttribute(heat,'vec3').mul(pow(float(1).sub(abs(dot(normalView,positionViewDirection))),2.2).mul(1.5).add(.12));
    const mesh=new T.InstancedMesh(new T.SphereGeometry(1,48,32),steel,n);
    mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.castShadow=true;mesh.receiveShadow=true;
    scene.add(mesh);return {a,n,mesh,heat};
  });
  function setDetail(){
    groups.forEach((g,i)=>{const [w,h]=DETAIL[lite?'lite':'hd'][i];
      if(g.mesh.geometry.parameters.widthSegments!==w){g.mesh.geometry.dispose();g.mesh.geometry=new T.SphereGeometry(1,w,h)}
      // In Lite the smallest specks don't cast shadows; at their size the shadows are barely visible.
      g.mesh.castShadow=!(lite&&i===2)});
  }
  setDetail();

  // The orb: light, glowing body, soft halo and a faint lens streak, all at one point in space.
  const light=new T.PointLight(0xfff0d8,260,0,2);
  light.castShadow=true;light.shadow.mapSize.set(tier.shadow,tier.shadow);
  light.shadow.camera.near=.05;light.shadow.camera.far=45;light.shadow.bias=-.0006;light.shadow.normalBias=.012;light.shadow.radius=3;
  light.shadow.autoUpdate=false;scene.add(light);
  const envLight=new T.PointLight(0xfff0d8,260,0,2);envScene.add(envLight);
  // Plasma body: two layers of drifting turbulence boil across the surface, ridged into bright
  // filaments. The face is blown out white; toward the limb the churning shows and cools to blue.
  const uHeat=uniform(0),uTint=uniform(new T.Color(1,1,1));
  const orbMat=new T.MeshBasicNodeMaterial();
  orbMat.colorNode=Fn(()=>{
    const facing=abs(dot(normalView,positionViewDirection)),edge=float(1).sub(facing);
    const p=positionLocal.mul(5.4),t=time.mul(.85);
    const n1=mx_fractal_noise_float(p.add(vec3(t,t.mul(.7),t.mul(-.45))),4,2,.5);
    const n2=mx_fractal_noise_float(p.mul(2.3).sub(vec3(t.mul(.6),t.mul(-1.2),t.mul(.9))),3,2,.5);
    const filaments=pow(float(1).sub(abs(n1.add(n2.mul(.55)))),7);
    const churn=n1.mul(.5).add(.5);
    const core=pow(facing,4).mul(2.6).add(.45);
    const b=core.add(filaments.mul(2.6)).add(churn.mul(churn).mul(1.3)).mul(uHeat.mul(1.6).add(1));
    return mix(vec3(1,1,1),vec3(.58,.68,1),pow(edge,1.6)).mul(b).mul(uTint);
  })();
  const orb=new T.Mesh(new T.SphereGeometry(ORB_R,48,32),orbMat);orb.castShadow=false;scene.add(orb);
  // Tendrils: thin ridged filaments, sampled by direction so they radiate, drifting outward over time.
  const tendrilMat=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  tendrilMat.colorNode=Fn(()=>{
    const q=uv().sub(.5).mul(2),r=length(q),dir=q.div(max(r,.0001)),t=time;
    const a=mx_fractal_noise_float(vec3(dir.x.mul(2.6),dir.y.mul(2.6),t.mul(.9).sub(r.mul(2.4))),3,2,.55);
    const b=mx_fractal_noise_float(vec3(dir.x.mul(5.1).add(7),dir.y.mul(5.1),t.mul(-1.3).sub(r.mul(3.1))),2,2,.5);
    const threads=pow(float(1).sub(abs(a)),10).add(pow(float(1).sub(abs(b)),14).mul(.6));
    const reach=pow(clamp(float(1).sub(r),0,1),uHeat.mul(-1.1).add(2.4));
    const inner=clamp(r.sub(.12).mul(6),0,1);
    return mix(vec3(1,1,1),vec3(.55,.6,1),clamp(r.mul(1.4),0,1)).mul(threads.mul(reach).mul(inner).mul(uHeat.mul(1.6).add(2.1))).mul(uTint);
  })();
  const tendrils=new T.Sprite(tendrilMat);tendrils.castShadow=false;scene.add(tendrils);

  // Arcs: when steel drifts close, a jagged filament jumps from the orb to it.
  const ribbonTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=4;const g=c.getContext('2d');
    const gr=g.createLinearGradient(0,0,64,0);
    for(const [t,a] of [[0,0],[.25,.06],[.4,.22],[.47,.75],[.5,1],[.53,.75],[.6,.22],[.75,.06],[1,0]])gr.addColorStop(t,`rgba(255,255,255,${a})`);
    g.fillStyle=gr;g.fillRect(0,0,64,4);const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;return tx})();
  const arcs=[];
  for(let i=0;i<ARC_MAX;i++){
    const geo=new T.BufferGeometry(),posA=new Float32Array(ARC_PTS*6),uvA=new Float32Array(ARC_PTS*4),idx=[];
    for(let j=0;j<ARC_PTS;j++){uvA.set([0,j/(ARC_PTS-1),1,j/(ARC_PTS-1)],j*4);if(j<ARC_PTS-1){const k=j*2;idx.push(k,k+1,k+2,k+1,k+3,k+2)}}
    geo.setAttribute('position',new T.BufferAttribute(posA,3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('uv',new T.BufferAttribute(uvA,2));geo.setIndex(idx);
    const nA=new Float32Array(ARC_PTS*6);for(let j=2;j<nA.length;j+=3)nA[j]=1;geo.setAttribute('normal',new T.BufferAttribute(nA,3));
    const mat=new T.MeshBasicMaterial({map:ribbonTex,blending:T.AdditiveBlending,transparent:true,depthWrite:false,side:T.DoubleSide});
    const ribbon=new T.Mesh(geo,mat);ribbon.frustumCulled=false;ribbon.visible=false;ribbon.castShadow=false;scene.add(ribbon);
    arcs.push({ribbon,pos:posA,life:0,ball:null});
  }
  const path=Array.from({length:ARC_PTS},()=>new T.Vector3()),seg=new T.Vector3(),u1=new T.Vector3(),u2=new T.Vector3(),
    tan=new T.Vector3(),side=new T.Vector3(),toCam=new T.Vector3(),from=new T.Vector3(),to=new T.Vector3();
  let flash=0;
  function strike(arc,o){
    const b=arc.ball;to.set(b.x,b.y,b.z);seg.subVectors(to,o);const L=seg.length();seg.divideScalar(L);
    from.copy(o).addScaledVector(seg,ORB_R*.9*(lamp.size||1));to.addScaledVector(seg,-b.r*.98);
    const len=from.distanceTo(to);
    u1.set(seg.y,-seg.x,0);if(u1.lengthSq()<1e-6)u1.set(1,0,0);u1.normalize();u2.crossVectors(seg,u1);
    // Midpoint displacement, re-rolled every frame so the bolt crackles.
    const off=new Float32Array(ARC_PTS*2);
    for(let step=ARC_PTS-1,amp=len*.22;step>1;step>>=1,amp*=.55)
      for(let j=step>>1;j<ARC_PTS-1;j+=step){const a=j-(step>>1),c=Math.min(ARC_PTS-1,j+(step>>1));
        off[j*2]=(off[a*2]+off[c*2])/2+(Math.random()-.5)*amp;off[j*2+1]=(off[a*2+1]+off[c*2+1])/2+(Math.random()-.5)*amp}
    for(let j=0;j<ARC_PTS;j++){const t=j/(ARC_PTS-1),f=Math.sin(Math.PI*t);
      path[j].copy(from).lerp(to,t).addScaledVector(u1,off[j*2]*f*1.6).addScaledVector(u2,off[j*2+1]*f*1.6)}
    const width=.1+lamp.boost*.06;
    for(let j=0;j<ARC_PTS;j++){
      tan.subVectors(path[Math.min(ARC_PTS-1,j+1)],path[Math.max(0,j-1)]).normalize();
      toCam.subVectors(cam.position,path[j]);side.crossVectors(tan,toCam).normalize().multiplyScalar(width*(1-.5*Math.abs(j/(ARC_PTS-1)-.5)));
      arc.pos.set([path[j].x-side.x,path[j].y-side.y,path[j].z-side.z,path[j].x+side.x,path[j].y+side.y,path[j].z+side.z],j*6);
    }
    arc.ribbon.geometry.attributes.position.needsUpdate=true;
    const v=(9+Math.random()*9)*(1+lamp.boost);arc.ribbon.material.color.setRGB(tint.r*v*.85,tint.g*v*.9,tint.b*v);
  }
  function updateArcs(o,dt,paused){
    const charge=lamp.charge||0,over=lamp.over||0,squeeze=Math.max(0,1-(lamp.size||1))*2,reach=.9+lamp.boost*1.6+charge*1.8+squeeze*.8+over*2;
    if(!paused&&!(lamp.stun>0)&&Math.random()<dt*(1.1+lamp.boost*9+charge*10+squeeze*7+over*28)){
      const free=arcs.find(a=>a.life<=0);
      if(free){
        let best=null,bd=reach;
        for(const b of balls){if(b.r<.1||arcs.some(a=>a.life>0&&a.ball===b))continue;
          const d=Math.hypot(b.x-o.x,b.y-o.y,b.z-o.z)-b.r-ORB_R*(lamp.size||1);if(d<bd*(.6+Math.random()*.4)){bd=d;best=b}}
        if(best){free.ball=best;free.life=.07+Math.random()*.16;heatUp(best,.55);emit('zap',{x:best.x,strength:Math.min(1.3,.7+lamp.boost)});flash=Math.min(1.2,flash+.45+lamp.boost*.5);
          // A struck sphere gets a small electrostatic kick away from the orb.
          const dx=best.x-o.x,dy=best.y-o.y,dz=best.z-o.z,d=Math.hypot(dx,dy,dz)||1,k=(.35+lamp.boost*.9)/Math.sqrt(best.m+.05)*.4;
          best.vx+=dx/d*k;best.vy+=dy/d*k;best.vz+=dz/d*k}
      }
    }
    for(const a of arcs){
      if(a.life>0&&!paused)a.life-=dt;
      a.ribbon.visible=a.life>0&&!!a.ball;
      if(a.ribbon.visible)strike(a,o);
    }
    flash*=Math.exp(-dt*22);
  }
  const halo=new T.Sprite(new T.SpriteMaterial({map:glowSprite(14),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  halo.castShadow=false;scene.add(halo);
  // A soft, bright corona right around the body makes the orb unmistakably the source.
  const corona=new T.Sprite(new T.SpriteMaterial({map:glowSprite(46),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  corona.castShadow=false;scene.add(corona);
  const streak=new T.Sprite(new T.SpriteMaterial({map:streakSprite(),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  streak.castShadow=false;scene.add(streak);

  // Post: HDR scene pass plus bloom, then AgX tone mapping on output.
  const post=new T.PostProcessing(renderer);
  // Shockwaves: an expanding bubble of light, brightest at its rim, fading as it grows.
  const bubbles=[];
  for(let i=0;i<4;i++){
    const uCol=uniform(new T.Color(1,1,1)),uFade=uniform(0);
    const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending});
    mat.colorNode=Fn(()=>{const rim=pow(float(1).sub(abs(dot(normalView,positionViewDirection))),6);return uCol.mul(rim.mul(1.8)).mul(uFade)})();
    const b=new T.Mesh(new T.SphereGeometry(1,48,24),mat);b.visible=false;b.castShadow=false;b.renderOrder=2;scene.add(b);bubbles.push({mesh:b,uCol,uFade});
  }
  function updateWaves(){
    bubbles.forEach((bb,i)=>{const w=waves[waves.length-1-i];bb.mesh.visible=!!w;if(!w)return;
      bb.mesh.position.set(w.x,w.y,w.z);bb.mesh.scale.setScalar(Math.max(.01,w.r));
      bb.uFade.value=Math.pow(Math.max(0,1-w.r/w.maxR),1.2)*Math.min(1.6,w.strength)*1.1;bb.uCol.value.setRGB(...w.tint)});
  }
  // A trail of fading afterimages when the orb moves fast or flies, and a ring that marks your hand while it's away.
  const TRAIL=14,trail=[],trailPts=[];
  for(let i=0;i<TRAIL;i++){const sp=new T.Sprite(new T.SpriteMaterial({map:glowSprite(30),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
    sp.visible=false;sp.castShadow=false;scene.add(sp);trail.push(sp)}
  let trailPrev=null,trailSpeed=0;
  function updateTrail(x,y,z,dt){
    if(trailPrev&&dt>0){const v=Math.hypot(x-trailPrev[0],y-trailPrev[1])/dt;trailSpeed+=(v-trailSpeed)*Math.min(1,dt*10)}
    trailPrev=[x,y,z];trailPts.unshift([x,y,z]);if(trailPts.length>TRAIL*2)trailPts.pop();
    const on=Math.max(0,Math.min(1,(trailSpeed-5)/10))*(lamp.free?1:.7);
    trail.forEach((sp,i)=>{const p=trailPts[i*2+1];sp.visible=!!p&&on>0;if(!sp.visible)return;
      const f=1-i/TRAIL;sp.position.set(...p);sp.scale.setScalar((.5+1.6*f)*(lamp.size||1));
      const v=on*f*f*1.3;sp.material.color.setRGB(tint.r*v,tint.g*v,tint.b*v)});
    reticle.visible=!!lamp.free;
    if(lamp.free){reticle.position.set(lamp.aimX,lamp.aimY,z);const pulse=1+.12*Math.sin(performance.now()/120);reticle.scale.setScalar(1.6*pulse);
      reticle.material.color.setRGB(tint.r*.9,tint.g*.9,tint.b*.9)}
  }
  const reticle=new T.Sprite(new T.SpriteMaterial({map:(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
    g.strokeStyle='#fff';g.lineWidth=5;g.globalAlpha=.9;g.beginPath();g.arc(64,64,52,0,Math.PI*2);g.stroke();
    g.globalAlpha=.5;g.lineWidth=2;g.beginPath();g.arc(64,64,40,0,Math.PI*2);g.stroke();
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t})(),blending:T.AdditiveBlending,depthWrite:false,depthTest:false,transparent:true}));
  reticle.visible=false;reticle.castShadow=false;reticle.renderOrder=3;scene.add(reticle);

  // A faint, tight bloom catches the glints. The orb's own glow is its depth-tested corona and halo,
  // so spheres in front of the orb really do block it.
  const scenePass=pass(scene,cam),color=scenePass.getTextureNode('output');
  // Cap what any one pixel feeds the bloom, so a mirror glint sparkles instead of smearing.
  const glintBloom=bloom(min(color,vec3(5)),.35,.22,1.4);
  const setPost=()=>{glintBloom.resolutionScale=tier.bloomRes;post.outputNode=tier.glints?color.add(glintBloom):color;post.needsUpdate=true};
  setPost();

  const m=new T.Matrix4(),size=new T.Vector3(),pos=new T.Vector3(),rot=new T.Quaternion();
  let w=0,h=0,frameNo=0,slow=0,last=performance.now();
  function applyTier(name){
    tierName=name;tier=TIERS[name];
    renderer.setPixelRatio(Math.min(devicePixelRatio,tier.ratio));w=0;
    setPost();
    document.documentElement.dataset.quality=name;
  }
  document.documentElement.dataset.quality=tierName;

  function render(width,height,paused=false){
    const now=performance.now(),dt=now-last;last=now;
    // Step down gracefully if the device is struggling (skip tab-switch gaps).
    if(dt<250){if(dt>30)slow++;else slow=Math.max(0,slow-1)}
    if(!locked&&slow>90&&tierName!=='low'){slow=0;applyTier(ORDER[ORDER.indexOf(tierName)+1])}
    // Still struggling at the lowest HD setting: offer the app a chance to switch to Lite.
    if(!lite&&tierName==='low'&&dt<250){if(dt>30)struggle++;else struggle=Math.max(0,struggle-1);if(struggle>150&&onStruggle){struggle=0;onStruggle()}}
    if(w!==width||h!==height){w=width;h=height;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
    fitRoom();
    for(const g of groups){
      const n=Math.max(0,Math.min(g.n,balls.length-g.a)),ha=g.heat.array;g.mesh.count=n;g.mesh.visible=n>0;
      for(let j=0;j<n;j++){const b=balls[g.a+j];size.setScalar(b.r);pos.set(b.x,b.y,b.z);rot.set(b.qx,b.qy,b.qz,b.qw);m.compose(pos,rot,size);g.mesh.setMatrixAt(j,m);
        const h=Math.pow(Math.min(1,b.heat),1.5)*1.5;ha[j*3]=b.hr*h;ha[j*3+1]=b.hg*h;ha[j*3+2]=b.hb*h}
      g.mesh.instanceMatrix.needsUpdate=true;g.heat.needsUpdate=true;
    }

    const boost=lamp.boost,charge=lamp.charge||0,over=lamp.over||0,stun=Math.min(1,lamp.stun||0),sz=lamp.size||1;
    // Overcharge makes the orb shudder.
    const shake=over*over*.09,x=lamp.x+(Math.random()-.5)*shake,y=lamp.y+(Math.random()-.5)*shake,z=lamp.z+.18;
    if(lamp.flare){flash=Math.min(2.5,flash+lamp.flare*2.2);lamp.flare=0}
    paletteAt(lamp.hue||0,REST);HOT.copy(REST).lerp(WHITE_HOT,.7);
    tint.copy(REST).lerp(HOT,Math.min(1,boost*1.3));
    if(charge>0){chargeColour(charge,REST,chargeCol);tint.lerp(chargeCol,Math.min(1,charge*1.8)*.85)}
    if(over>0&&Math.random()<over*.5)tint.copy(Math.random()<.5?OVER_A:OVER_B);
    lamp.tint[0]=tint.r;lamp.tint[1]=tint.g;lamp.tint[2]=tint.b;
    // Plasma is never perfectly steady: a faint, fast flicker makes every shadow shimmer.
    const s=now/1000,flicker=(1+.045*Math.sin(s*31.7)*Math.sin(s*17.3+1.3)+.025*Math.sin(s*53.1+.7)+(Math.random()-.5)*(.03+over*.5))*(1-.7*stun);
    updateArcs(orb.position.set(x,y,z),Math.min(.05,dt/1000),paused);
    light.position.set(x,y,z);light.color.copy(tint);light.intensity=260*(1+3*boost)*flicker*(1+flash*.6)*(1-.5*charge)*Math.pow(sz,.2);
    // A compressed light casts crisp shadows; an expanded one, softer (capped so shadows never smear).
    light.shadow.radius=1.4+2.4*Math.min(1,Math.max(0,(sz-.5)/1.5));
    envLight.position.copy(light.position);envLight.color.copy(tint);envLight.intensity=light.intensity;
    orb.scale.setScalar(sz*(1+boost*.3)*(1+(flicker-1)*.5)*(1-.3*charge+.25*over)*(1-.45*stun));
    const squeeze=Math.max(0,1-sz)*2;
    uHeat.value=boost+flash*.35+charge*.9+squeeze*.7+over*1.5;uTint.value.copy(tint);
    halo.position.set(x,y,z);halo.scale.setScalar((7.5+boost*4)*Math.sqrt(sz));
    const hv=.6*(1+1.2*boost)*flicker*(1+flash*.5)/Math.sqrt(sz);halo.material.color.setRGB(tint.r*hv,tint.g*hv,tint.b*hv);
    corona.position.set(x,y,z);corona.scale.setScalar((2+boost*1.3)*flicker*sz);
    const cv=1.9*(1+1.3*boost)*flicker;corona.material.color.setRGB(tint.r*cv,tint.g*cv,tint.b*cv);
    tendrils.position.set(x,y,z);tendrils.scale.setScalar((3.3+boost*2.4)*(1-.3*charge+.9*over)*sz*(1-.5*stun));
    updateWaves();updateTrail(x,y,z,dt/1000);
    streak.position.set(x,y,z);streak.scale.set((5+boost*8)*Math.sqrt(sz),.16*Math.sqrt(sz),1);
    streak.material.color.setRGB(tint.r*(.35+boost*.9),tint.g*(.35+boost*.9),tint.b*(.4+boost*.9));

    // Reflections refresh every few frames; shadows are rendered once, for the main view only.
    if(frameNo++%tier.envEvery===0){envCam.position.set(0,0,0);envCam.update(renderer,envScene);envTarget.texture.needsPMREMUpdate=true}
    // Lite refreshes shadows every other frame.
    if(!lite||shadowFrame++%2===0)light.shadow.needsUpdate=true;
    post.render();
  }
  renderer.setSize(innerWidth,innerHeight,false);
  await renderer.compileAsync(scene,cam);
  render(innerWidth,innerHeight);container.append(renderer.domElement);
  function setMode(isLite){lite=isLite;setDetail();struggle=0;if(!locked)applyTier(pickTier(lite))}
  return {render,setMode,backend:renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2',quality:()=>tierName};
}
