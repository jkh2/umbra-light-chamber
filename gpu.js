// The chamber, the spheres and the orb share one lit 3D scene. The orb is a real emitter:
// it lights the room, casts every sphere's shadow, appears in the steel, and blooms.
import * as T from 'three/webgpu';
import {pass,min,vec3} from 'three/tsl';
import {bloom} from './vendor/addons/BloomNode.js';
import {eye,balls,lamp,count,bounds,depth} from './physics.js';
import {brushedMap} from './optics.js';

const FRONT=3, PANEL=3;
// Warm tungsten at rest; a hard flick heats the orb toward white.
const WARM=new T.Color(1,.84,.64), HOT=new T.Color(.93,.95,1), tint=new T.Color();

const TIERS={
  high:{ratio:1.75,shadow:1024,env:128,envEvery:2,bloomRes:1,glints:true},
  medium:{ratio:1.35,shadow:768,env:96,envEvery:3,bloomRes:.75,glints:true},
  low:{ratio:1.1,shadow:512,env:64,envEvery:5,bloomRes:.5,glints:false}
};
const ORDER=['high','medium','low'];
function pickTier(){
  const q=new URLSearchParams(location.search).get('q');
  if(TIERS[q])return q;
  const phone=matchMedia('(pointer: coarse)').matches||Math.min(screen.width,screen.height)<700;
  return phone?'low':(navigator.hardwareConcurrency||4)<=4?'medium':'high';
}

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

export async function startGPU(container){
  const locked=!!TIERS[new URLSearchParams(location.search).get('q')];
  let tierName=pickTier(),tier=TIERS[tierName];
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
  const steel=new T.MeshStandardMaterial({color:0xf2f4f7,map:finish,metalness:1,roughness:.045,envMapIntensity:1.6});
  const mesh=new T.InstancedMesh(new T.SphereGeometry(1,48,32),steel,count);
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.castShadow=true;mesh.receiveShadow=true;
  scene.add(mesh);

  // The orb: light, glowing body, soft halo and a faint lens streak, all at one point in space.
  const light=new T.PointLight(0xfff0d8,260,0,2);
  light.castShadow=true;light.shadow.mapSize.set(tier.shadow,tier.shadow);
  light.shadow.camera.near=.05;light.shadow.camera.far=45;light.shadow.bias=-.0006;light.shadow.normalBias=.012;light.shadow.radius=3;
  light.shadow.autoUpdate=false;scene.add(light);
  const envLight=new T.PointLight(0xfff0d8,260,0,2);envScene.add(envLight);
  const orbMat=new T.MeshBasicMaterial({color:0xffffff});
  const orb=new T.Mesh(new T.SphereGeometry(.17,32,20),orbMat);orb.castShadow=false;scene.add(orb);
  const halo=new T.Sprite(new T.SpriteMaterial({map:glowSprite(14),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  halo.castShadow=false;scene.add(halo);
  // A tight, bright corona right around the core makes the orb unmistakably the source.
  const corona=new T.Sprite(new T.SpriteMaterial({map:glowSprite(46),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  corona.castShadow=false;scene.add(corona);
  const streak=new T.Sprite(new T.SpriteMaterial({map:streakSprite(),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
  streak.castShadow=false;scene.add(streak);

  // Post: HDR scene pass plus bloom, then AgX tone mapping on output.
  const post=new T.PostProcessing(renderer);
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

  function render(width,height){
    const now=performance.now(),dt=now-last;last=now;
    // Step down gracefully if the device is struggling (skip tab-switch gaps).
    if(dt<250){if(dt>30)slow++;else slow=Math.max(0,slow-1)}
    if(!locked&&slow>90&&tierName!=='low'){slow=0;applyTier(ORDER[ORDER.indexOf(tierName)+1])}
    if(w!==width||h!==height){w=width;h=height;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
    fitRoom();
    for(let i=0;i<balls.length;i++){const b=balls[i];size.setScalar(b.r);pos.set(b.x,b.y,b.z);rot.set(b.qx,b.qy,b.qz,b.qw);m.compose(pos,rot,size);mesh.setMatrixAt(i,m)}
    mesh.instanceMatrix.needsUpdate=true;

    const boost=lamp.boost,x=lamp.x,y=lamp.y,z=lamp.z+.18;
    tint.copy(WARM).lerp(HOT,Math.min(1,boost*1.3));
    light.position.set(x,y,z);light.color.copy(tint);light.intensity=260*(1+3*boost);
    envLight.position.copy(light.position);envLight.color.copy(tint);envLight.intensity=light.intensity;
    orb.position.set(x,y,z);orb.scale.setScalar(1+boost*.35);
    const core=60*(1+2.5*boost);orbMat.color.setRGB(tint.r*core,tint.g*core,tint.b*core);
    halo.position.set(x,y,z);halo.scale.setScalar(7.5+boost*4);
    const hv=.62*(1+1.2*boost);halo.material.color.setRGB(tint.r*hv,tint.g*hv,tint.b*hv);
    corona.position.set(x,y,z);corona.scale.setScalar(2.3+boost*1.4);
    const cv=2.4*(1+1.3*boost);corona.material.color.setRGB(tint.r*cv,tint.g*cv,tint.b*cv);
    streak.position.set(x,y,z);streak.scale.set(7+boost*9,.22,1);
    streak.material.color.setRGB(tint.r*(.35+boost*.9),tint.g*(.35+boost*.9),tint.b*(.4+boost*.9));

    // Reflections refresh every few frames; shadows are rendered once, for the main view only.
    if(frameNo++%tier.envEvery===0){envCam.position.set(0,0,0);envCam.update(renderer,envScene);envTarget.texture.needsPMREMUpdate=true}
    light.shadow.needsUpdate=true;
    post.render();
  }
  renderer.setSize(innerWidth,innerHeight,false);
  await renderer.compileAsync(scene,cam);
  render(innerWidth,innerHeight);container.append(renderer.domElement);
  return {render,backend:renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2',quality:()=>tierName};
}
