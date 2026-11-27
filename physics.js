// One simulation unit represents ten millimeters. Hollow shells have mass proportional to surface area.
export const depth=8, eye=23, fov=2*Math.tan(Math.PI*22/180), count=420;
export const balls=[], lamp={x:-1.75,y:.25,z:1.6,boost:0};
let sorted=[];
let halfWidth=14, floor=-6.9, ceiling=7.2;
export function setBounds(aspect){halfWidth=Math.max(3.6,eye*fov*.5*aspect);floor=-eye*fov*.405;ceiling=eye*fov*.46}
export function bounds(){return {halfWidth,floor,ceiling}}
export function reset(seed=903){
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};balls.length=0;
  for(let i=0;i<count;i++){
    const r=i<10?.77+rand()*.5:i<85?.23+rand()*.44:.025+Math.pow(rand(),2.9)*.21;
    const z=(rand()*2-1)*(depth-r), y=(rand()-.45)*(ceiling-floor)*.75;
    balls.push({finish:i%12,x:(rand()*2-1)*(halfWidth-r)*.94,y,z,r,m:r*r,vx:(rand()-.5)*.24,vy:(rand()-.5)*.18,vz:(rand()-.5)*.25});
  }
  // Seed spin after placement so reset preserves the original chamber arrangement.
  for(const b of balls){
    const phase=rand()*Math.PI;
    Object.assign(b,{qx:0,qy:Math.sin(phase),qz:0,qw:Math.cos(phase),
      wx:(rand()-.5)*1.5,wy:(rand()-.5)*1.9,wz:(rand()-.5)*1.4});
  }
  sorted=balls.slice();
}
export function step(dt,gravity){
  for(const b of balls){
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
    a.vx-=nx*k*wa;a.vy-=ny*k*wa;a.vz-=nz*k*wa;b.vx+=nx*k*wb;b.vy+=ny*k*wb;b.vz+=nz*k*wb;
  }
  for(const b of balls){
    if(b.x< -halfWidth+b.r){b.x=-halfWidth+b.r;b.vx=Math.abs(b.vx)*.74}if(b.x>halfWidth-b.r){b.x=halfWidth-b.r;b.vx=-Math.abs(b.vx)*.74}
    if(b.z< -depth+b.r){b.z=-depth+b.r;b.vz=Math.abs(b.vz)*.74}if(b.z>depth-b.r){b.z=depth-b.r;b.vz=-Math.abs(b.vz)*.74}
    if(b.y>ceiling-b.r){b.y=ceiling-b.r;b.vy=-Math.abs(b.vy)*.74}
    if(b.y<=floor+b.r){b.y=floor+b.r;b.vy=Math.abs(b.vy)*.55;if(gravity&&b.vy<.052){b.vy=0;const friction=Math.exp(-2.2*dt);b.vx*=friction;b.vz*=friction;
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
    const ex=px-ax-dx*t,ey=py-ay-dy*t,dist=Math.hypot(ex,ey),reach=b.r/k+.26;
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
