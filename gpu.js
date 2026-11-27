import * as T from './vendor/three.webgpu.min.js';
import {eye,balls,lamp,count} from './physics.js';
import {envCanvas,brushedMap} from './optics.js';
export async function startGPU(container){
  const renderer=new T.WebGPURenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  await renderer.init();renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(44,1,.1,80);cam.position.z=eye;
  const env=new T.CanvasTexture(envCanvas());env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;scene.environmentIntensity=1.55;
  const finish=new T.CanvasTexture(brushedMap());finish.colorSpace=T.SRGBColorSpace;
  const steel=new T.MeshStandardMaterial({color:0xf5f6f8,map:finish,metalness:.97,roughness:.105});
  const mesh=new T.InstancedMesh(new T.SphereGeometry(1,40,28),steel,count);mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
  const light=new T.PointLight(0xfff4db,260);light.decay=2;scene.add(light);
  const m=new T.Matrix4(), size=new T.Vector3(),pos=new T.Vector3(),rot=new T.Quaternion();
  let w=0,h=0;
  function render(width,height){
    if(w!==width||h!==height){w=width;h=height;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
    for(let i=0;i<balls.length;i++){const b=balls[i];size.setScalar(b.r);pos.set(b.x,b.y,b.z);rot.set(b.qx,b.qy,b.qz,b.qw);m.compose(pos,rot,size);mesh.setMatrixAt(i,m)}
    mesh.instanceMatrix.needsUpdate=true;light.intensity=260*(1+3*lamp.boost);light.position.set(lamp.x,lamp.y,lamp.z+.18);renderer.render(scene,cam);
  }
  render(innerWidth,innerHeight);container.append(renderer.domElement);
  return {render,backend:renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'};
}
