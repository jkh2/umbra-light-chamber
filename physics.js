// One simulation unit represents ten millimeters. Hollow shells have mass proportional to surface area.
export const depth=8, eye=23, fov=2*Math.tan(Math.PI*22/180), MAX_BALLS=420;
// HD fills the chamber with 420 spheres; Lite keeps the first 210 (all the big and medium ones, fewer specks).
export let count=MAX_BALLS;
export function setCount(n){count=Math.max(1,Math.min(MAX_BALLS,n))}
// Collisions since the last frame, for the sound: position, the sphere's radius, impact speed, floor or not.
export const impacts=[];
const hit=(b,speed,floor=false)=>{if(impacts.length<240)impacts.push({x:b.x,y:b.y,z:b.z,r:b.r,speed,floor})};
export const balls=[], lamp={x:-1.75,y:.25,z:1.6,boost:0,charge:0,flare:0,size:1,hue:0,tint:[1,.98,.95]};
// Moments the visuals and sound react to (tier reached, throw, wall strike, catch, shockwave, clap...).
// Each consumer remembers the last id it handled.
export const fx={list:[],id:0};
export function emit(type,data={}){fx.list.push({id:++fx.id,type,...data});if(fx.list.length>48)fx.list.splice(0,fx.list.length-48)}
// Charge a sphere with the light's current colour; it glows and cools back to steel over a few seconds.
export function heatUp(b,amount,c=lamp.tint){
  const h=Math.min(1.2,b.heat+amount),w=amount/Math.max(h,1e-3);
  b.hr+=(c[0]-b.hr)*w;b.hg+=(c[1]-b.hg)*w;b.hb+=(c[2]-b.hb)*w;b.heat=h;
}
// Shockwaves: an expanding shell that strikes each sphere at the moment it passes.
export const waves=[];
export function shockwave(x,y,z,strength,maxR=14,speed=17){
  waves.push({x,y,z,r:0,maxR,speed,strength,hit:new Uint8Array(balls.length),tint:[...lamp.tint]});
  emit('wave',{x,y,z,strength});
}
let sorted=[];
let halfWidth=14, floor=-6.9, ceiling=7.2;
export function setBounds(aspect){halfWidth=Math.max(3.6,eye*fov*.5*aspect);floor=-eye*fov*.405;ceiling=eye*fov*.46}
export function bounds(){return {halfWidth,floor,ceiling}}
export function reset(seed=903){
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};balls.length=0;
  for(let i=0;i<count;i++){
    const r=i<10?.77+rand()*.5:i<85?.23+rand()*.44:.025+Math.pow(rand(),2.9)*.21;
    const z=(rand()*2-1)*(depth-r), y=(rand()-.45)*(ceiling-floor)*.75;
    balls.push({finish:i%12,x:(rand()*2-1)*(halfWidth-r)*.94,y,z,r,m:r*r,vx:(rand()-.5)*.24,vy:(rand()-.5)*.18,vz:(rand()-.5)*.25,heat:0,hr:1,hg:1,hb:1});
  }
  // Seed spin after placement so reset preserves the original chamber arrangement.
  for(const b of balls){
    const phase=rand()*Math.PI;
    Object.assign(b,{qx:0,qy:Math.sin(phase),qz:0,qw:Math.cos(phase),
      wx:(rand()-.5)*1.5,wy:(rand()-.5)*1.9,wz:(rand()-.5)*1.4});
  }
  sorted=balls.slice();waves.length=0;
}
export function step(dt,gravity){
  for(let w=waves.length-1;w>=0;w--){
    const wave=waves[w],prev=wave.r;wave.r+=wave.speed*dt;
    for(let i=0;i<balls.length;i++){
      const b=balls[i];if(wave.hit[i])continue;
      const dx=b.x-wave.x,dy=b.y-wave.y,dz=b.z-wave.z,d=Math.hypot(dx,dy,dz)||1e-3;
      if(d-b.r>wave.r||d+b.r<prev)continue;
      wave.hit[i]=1;if(d>wave.maxR)continue;
      const fall=Math.pow(1-d/wave.maxR,1.2),k=wave.strength*fall*15/(.7+b.r*2.5);
      b.vx+=dx/d*k;b.vy+=dy/d*k;b.vz+=dz/d*k;
      b.wx+=(Math.random()-.5)*k*.6/b.r**.5;b.wy+=(Math.random()-.5)*k*.6/b.r**.5;b.wz+=(Math.random()-.5)*k*.6/b.r**.5;
      const spin=Math.hypot(b.wx,b.wy,b.wz);if(spin>12){b.wx*=12/spin;b.wy*=12/spin;b.wz*=12/spin}
      clampSpeed(b);heatUp(b,wave.strength*fall*.9,wave.tint);
    }
    if(wave.r>wave.maxR)waves.splice(w,1);
  }
  const cool=Math.exp(-dt/2.4);
  for(const b of balls){
    b.heat*=cool;
    // Advance orientation from angular velocity in world coordinates.
    const {qx,qy,qz,qw,wx,wy,wz}=b, h=dt*.5;
    b.qx+=h*(wx*qw+wy*qz-wz*qy);
    b.qy+=h*(wy*qw+wz*qx-wx*qz);
    b.qz+=h*(wz*qw+wx*qy-wy*qx);
    b.qw-=h*(wx*qx+wy*qy+wz*qz);
    const inverse=1/Math.hypot(b.qx,b.qy,b.qz,b.qw);
    b.qx*=inverse;b.qy*=inverse;b.qz*=inverse;b.qw*=inverse;
    if(gravity)b.vy-=1.15*dt;
    const drag=Math.exp(-(gravity?.11:.022)*dt);
    b.vx*=drag;b.vy*=drag;b.vz*=drag;
    b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;
  }
  // Sweep along X to discard non-overlapping intervals before the 3D contact test.
  sorted.sort((a,b)=>(a.x-a.r)-(b.x-b.r));
  for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
    const a=sorted[i],b=sorted[j];
    if(b.x-b.r>a.x+a.r)break;
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,rs=a.r+b.r;
    if(Math.abs(dx)>=rs||Math.abs(dy)>=rs||Math.abs(dz)>=rs)continue;
    const d=Math.hypot(dx,dy,dz);if(d>=rs||d<1e-9)continue;
    const nx=dx/d,ny=dy/d,nz=dz/d,wa=b.m/(a.m+b.m),wb=1-wa,pen=rs-d;
    a.x-=nx*pen*wa;a.y-=ny*pen*wa;a.z-=nz*pen*wa;b.x+=nx*pen*wb;b.y+=ny*pen*wb;b.z+=nz*pen*wb;
    const rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny+(b.vz-a.vz)*nz;
    if(rel>=0)continue;const k=-rel*1.72;
    if(-rel>.5){hit(a,-rel);hit(b,-rel)}
    a.vx-=nx*k*wa;a.vy-=ny*k*wa;a.vz-=nz*k*wa;b.vx+=nx*k*wb;b.vy+=ny*k*wb;b.vz+=nz*k*wb;
  }
  for(const b of balls){
    if(b.x< -halfWidth+b.r){b.x=-halfWidth+b.r;if(b.vx<-.6)hit(b,-b.vx);b.vx=Math.abs(b.vx)*.74}if(b.x>halfWidth-b.r){b.x=halfWidth-b.r;if(b.vx>.6)hit(b,b.vx);b.vx=-Math.abs(b.vx)*.74}
    if(b.z< -depth+b.r){b.z=-depth+b.r;if(b.vz<-.6)hit(b,-b.vz);b.vz=Math.abs(b.vz)*.74}if(b.z>depth-b.r){b.z=depth-b.r;b.vz=-Math.abs(b.vz)*.74}
    if(b.y>ceiling-b.r){b.y=ceiling-b.r;if(b.vy>.6)hit(b,b.vy);b.vy=-Math.abs(b.vy)*.74}
    if(b.y<=floor+b.r){b.y=floor+b.r;if(b.vy<-.5)hit(b,-b.vy,true);b.vy=Math.abs(b.vy)*.55;if(gravity&&b.vy<.052){b.vy=0;const friction=Math.exp(-2.2*dt);b.vx*=friction;b.vz*=friction;
      const grip=1-Math.exp(-4*dt);
      b.wx+=(b.vz/b.r-b.wx)*grip;b.wz+=(-b.vx/b.r-b.wz)*grip;b.wy*=friction}}
  }
}
// Sweep the pointer in screen space. Map its contact radius back into each sphere's depth plane.
export function sweep(ax,ay,bx,by,seconds){
  const dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy;if(len2<1e-10)return;
  const speed=Math.sqrt(len2)/Math.max(seconds,1/200),impulse=Math.min(18,.38+speed*.24);
  for(const b of balls){
    const k=(eye-b.z)/(eye-lamp.z),px=b.x/k,py=b.y/k;
    const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/len2));
    const ex=px-ax-dx*t,ey=py-ay-dy*t,dist=Math.hypot(ex,ey),reach=b.r/k+.26*Math.sqrt(lamp.size);
    if(dist>=reach)continue;
    const len=Math.sqrt(len2),strength=impulse*(1-dist/reach)*Math.min(1,len/(reach*.65))*.95;
    let nx=dx/len*.78+ex/reach*.9,ny=dy/len*.78+ey/reach*.9,nz=(b.z>lamp.z?1:-1)*.42;
    const norm=Math.hypot(nx,ny,nz);b.vx+=nx/norm*strength;b.vy+=ny/norm*strength;b.vz+=nz/norm*strength;
    // Contact offset crossed with the impulse, using a hollow shell's rotational inertia.
    const twist=1.5*strength/(norm*b.r*reach);
    b.wx-=ey*nz*twist;b.wy+=ex*nz*twist;b.wz+=(ey*nx-ex*ny)*twist;
    const spin=Math.hypot(b.wx,b.wy,b.wz);
    if(spin>12){const scale=12/spin;b.wx*=scale;b.wy*=scale;b.wz*=scale}
    const v=Math.hypot(b.vx,b.vy,b.vz);if(v>26){b.vx*=26/v;b.vy*=26/v;b.vz*=26/v}
  }
}

const clampSpeed=(b,max=26)=>{const v=Math.hypot(b.vx,b.vy,b.vz);if(v>max){b.vx*=max/v;b.vy*=max/v;b.vz*=max/v}};
// Gather and carry: nearby spheres are pulled into a loose shell around the light, and the ones it has
// caught travel with it, so a held fist can pick spheres up and move them. Motion is damped relative to the
// light, not to the room, so the shell rides along instead of being dragged to a stop.
export function attract(x,y,z,strength,dt,lvx=0,lvy=0){
  const R=6.5;
  for(const b of balls){
    const dx=x-b.x,dy=y-b.y,dz=z-b.z,d=Math.hypot(dx,dy,dz);if(d>R||d<1e-4)continue;
    const fall=1-d/R,rest=.6+b.r*1.4,stretch=Math.max(-.6,Math.min(3,d-rest));
    const f=strength*fall*dt*9*stretch/(.6+d*.3),swirl=strength*fall*dt*1.2/(.6+d*.3);
    b.vx+=dx/d*f-dy/d*swirl;b.vy+=dy/d*f+dx/d*swirl;b.vz+=dz/d*f;
    // Grip: the closer a sphere is, the more firmly it moves with the light.
    const grip=1-Math.exp(-dt*7*strength*Math.max(0,1-d/3.4));
    b.vx+=(lvx-b.vx)*grip;b.vy+=(lvy-b.vy)*grip;b.vz-=b.vz*grip*.6;
    const damp=Math.exp(-dt*1.6*strength*fall);
    b.vx=lvx+(b.vx-lvx)*damp;b.vy=lvy+(b.vy-lvy)*damp;b.vz*=damp;
    clampSpeed(b);
    // Spheres held close soak up the charge.
    if(d<rest+1)heatUp(b,dt*.55*strength*(1-(d-rest)/1.4));
  }
}
// Release: a radial blast whose strength grows with how long the light was charged.
export function burst(x,y,z,strength){
  const R=8;
  for(const b of balls){
    const dx=b.x-x,dy=b.y-y,dz=b.z-z,d=Math.hypot(dx,dy,dz)||1e-3;if(d>R)continue;
    const k=strength*Math.pow(1-d/R,1.4)*16/(.7+b.r*2.5);
    b.vx+=dx/d*k;b.vy+=dy/d*k;b.vz+=dz/d*k;heatUp(b,strength*Math.pow(1-d/R,1.4)*.8);
    b.wx+=(Math.random()-.5)*k*.8/b.r**.5;b.wy+=(Math.random()-.5)*k*.8/b.r**.5;b.wz+=(Math.random()-.5)*k*.8/b.r**.5;
    const spin=Math.hypot(b.wx,b.wy,b.wz);if(spin>12){b.wx*=12/spin;b.wy*=12/spin;b.wz*=12/spin}
    clampSpeed(b);
  }
}
// Expanding light: a soft outward push on spheres within its reach, strongest near the core.
export function repel(x,y,z,radius,strength,dt){
  for(const b of balls){
    const dx=b.x-x,dy=b.y-y,dz=b.z-z,d=Math.hypot(dx,dy,dz)||1e-3;if(d>radius+b.r)continue;
    const k=strength*(1-d/(radius+b.r))*dt*9/(.6+b.r*2);
    b.vx+=dx/d*k;b.vy+=dy/d*k;b.vz+=dz/d*k;clampSpeed(b,8);
  }
}
// The orb in flight: a solid ball of plasma that plows through spheres, knocking and charging them.
export function plow(x,y,z,vx,vy,R){
  let struck=0;
  for(const b of balls){
    const dx=b.x-x,dy=b.y-y,dz=b.z-z,d=Math.hypot(dx,dy,dz),rs=b.r+R;if(d>=rs||d<1e-6)continue;
    const nx=dx/d,ny=dy/d,nz=dz/d,pen=rs-d;b.x+=nx*pen;b.y+=ny*pen;b.z+=nz*pen;
    const push=vx*nx+vy*ny-(b.vx*nx+b.vy*ny+b.vz*nz);
    if(push>0){const k=push*1.6/(.7+b.r*1.5);b.vx+=nx*k;b.vy+=ny*k;b.vz+=nz*k;clampSpeed(b);heatUp(b,.35);struck=Math.max(struck,push)}
  }
  return struck;
}
