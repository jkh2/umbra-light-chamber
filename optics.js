// A studio reflection map describes the bright walls and dark seams that give polished steel its shape.
export function reflection(x,y,z){
  const strip=(a,b,w,h)=>Math.exp(-Math.pow(Math.abs(a)/w,6)-Math.pow(Math.abs(b)/h,6));
  const phi=Math.atan2(z,x), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const skylight=167*strip(wrap(phi+1.9),y-.52,1.30,.14);
  const side=180*strip(wrap(phi-.45),y-.23,.48,.27);
  const slit=115*strip(wrap(phi-2.18),y-.28,.035,.5);
  const ceiling=74*Math.max(0,y)**2;
  const horizon=47*Math.exp(-((y+.25)**2)/.009);
  const base=13+37*Math.max(0,-y)+ceiling+horizon;
  return [base+skylight+side+slit,base*1.12+skylight*1.05+side+slit,base*1.25+skylight*1.13+side*.96+slit*.98];
}
export function envCanvas(){
  const c=document.createElement('canvas');c.width=512;c.height=256;const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
  for(let j=0;j<c.height;j++){const lat=(.5-(j+.5)/c.height)*Math.PI;for(let i=0;i<c.width;i++){
    const lon=((i+.5)/c.width-.5)*Math.PI*2,cx=Math.cos(lat),rgb=reflection(cx*Math.cos(lon),Math.sin(lat),cx*Math.sin(lon)),p=(j*c.width+i)*4;
    im.data.set([...rgb,255],p);
  }}ctx.putImageData(im,0,0);return c;
}
export function steelSprite(angle=0){
  const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d'),im=ctx.createImageData(160,160);
  for(let j=0;j<160;j++)for(let i=0;i<160;i++){
    const x=(i-79.5)/79,y=(79.5-j)/79,rr=x*x+y*y;if(rr>1)continue;
    const z=Math.sqrt(1-rr),rx=2*x*z,rz=2*z*z-1,rgb=reflection(rx*Math.cos(angle)-rz*Math.sin(angle),2*y*z,rx*Math.sin(angle)+rz*Math.cos(angle)),rim=25*(1-z)**3;
    im.data.set([...rgb.map(v=>Math.min(255,v*1.33+rim)),Math.min(255,(1-Math.sqrt(rr))*79*255)],(j*160+i)*4);
  }ctx.putImageData(im,0,0);return c;
}
