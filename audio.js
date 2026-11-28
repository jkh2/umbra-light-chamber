// Sound, generated live with Web Audio (no audio files).
// The spheres are hollow steel shells, so every collision rings, pitched by size and voiced by how hard it
// hit. The plasma hums and crackles, arcs zap, a held fist charges with a rising whine, and a release booms.
// Everything plays through a short metallic room echo. Browsers only allow sound after a tap or key press.

// Partial ratios of a struck hollow metal shell (bell-like, inharmonic), with their relative loudness.
const SHELL=[[1,1],[2.32,.5],[4.25,.26],[6.63,.13]];
// Musical mode snaps each ring to A minor pentatonic.
const PENTA=[0,3,5,7,10];
const snap=f=>{const n=12*Math.log2(f/440),o=Math.floor(n/12),r=n-o*12;let best=PENTA[0],bd=99;
  for(const p of [...PENTA,12]){const d=Math.abs(r-p);if(d<bd){bd=d;best=p}}return 440*Math.pow(2,(o*12+best)/12)};
// Each light colour leans the hum's tone: warm colours darker, cool colours brighter.
const COLOUR_TONE=[1,.82,.7,.9,1.1,1.25,1.35,1.15];

export function createAudio(){
  // clinks: whether sphere collisions make sound (the plasma, arcs, charge and boom are separate).
  let ctx=null,master,comp,dry,wet,verb,noiseBuf,voices=0,on=true,musical=false,clinks=false;
  let hum=null,lastZaps=0,lastBooms=0,lastBoost=0;
  // Plasma only is the default. A new storage key means everyone starts there once; after that, their choice is kept.
  try{const v=localStorage.getItem('umbra.sound.v2');if(v){const o=JSON.parse(v);on=o.on??true;musical=!!o.musical;clinks=!!o.clinks}}catch{}
  const save=()=>{try{localStorage.setItem('umbra.sound.v2',JSON.stringify({on,musical,clinks}))}catch{}};

  function impulse(seconds=1.6){
    // A steel room: dense early reflections, a fast exponential tail and a faint metallic ring.
    const rate=ctx.sampleRate,len=Math.floor(rate*seconds),buf=ctx.createBuffer(2,len,rate);
    for(let ch=0;ch<2;ch++){const d=buf.getChannelData(ch);
      for(let i=0;i<len;i++){const t=i/rate,env=Math.exp(-t*4.2);
        d[i]=(Math.random()*2-1)*env*.9+(Math.sin(t*2*Math.PI*812)*.06+Math.sin(t*2*Math.PI*1347)*.04+Math.sin(t*2*Math.PI*2093)*.03)*Math.exp(-t*6);}
      for(const [ms,g] of [[11,.5],[19,.4],[29,.32],[43,.25],[61,.18]]){const at=Math.floor(rate*ms/1000)+ch*37;if(at<len)d[at]+=g*(ch?-1:1)}
    }
    return buf;
  }
  function init(){
    if(ctx)return;
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    ctx=new AC();
    master=ctx.createGain();master.gain.value=on?.85:0;
    comp=ctx.createDynamicsCompressor();comp.threshold.value=-16;comp.knee.value=12;comp.ratio.value=4;comp.attack.value=.004;comp.release.value=.2;
    master.connect(comp).connect(ctx.destination);
    dry=ctx.createGain();dry.gain.value=1;dry.connect(master);
    verb=ctx.createConvolver();verb.buffer=impulse();wet=ctx.createGain();wet.gain.value=.28;verb.connect(wet).connect(master);
    const n=ctx.sampleRate*2;noiseBuf=ctx.createBuffer(1,n,ctx.sampleRate);const nd=noiseBuf.getChannelData(0);for(let i=0;i<n;i++)nd[i]=Math.random()*2-1;
    buildHum();
  }
  // Route a source through a stereo position into the dry mix and the room echo.
  function out(node,pan=0,send=1){
    const p=ctx.createStereoPanner();p.pan.value=Math.max(-1,Math.min(1,pan));node.connect(p);
    p.connect(dry);const s=ctx.createGain();s.gain.value=send;p.connect(s).connect(verb);return p;
  }
  function noise(){const s=ctx.createBufferSource();s.buffer=noiseBuf;s.loop=true;s.loopStart=Math.random()*1.5;return s}

  function buildHum(){
    // Two detuned saws through a moving low-pass make the hum; band-passed noise with random pops is the crackle;
    // a sine that climbs with charge is the gather whine; a noise layer that swells with speed is the whoosh.
    const g=ctx.createGain();g.gain.value=0;const pan=out(g,0,.5);
    const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=320;lp.Q.value=4;lp.connect(g);
    const o1=ctx.createOscillator(),o2=ctx.createOscillator();o1.type=o2.type='sawtooth';o1.frequency.value=55;o2.frequency.value=110.6;
    const og=ctx.createGain();og.gain.value=.5;o1.connect(og);o2.connect(og);og.connect(lp);
    const cr=noise(),bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=3200;bp.Q.value=1.4;
    const crg=ctx.createGain();crg.gain.value=0;cr.connect(bp).connect(crg).connect(g);
    const wh=ctx.createOscillator();wh.type='sine';wh.frequency.value=220;const whg=ctx.createGain();whg.gain.value=0;wh.connect(whg).connect(g);
    const sw=noise(),swf=ctx.createBiquadFilter();swf.type='bandpass';swf.frequency.value=900;swf.Q.value=.8;
    const swg=ctx.createGain();swg.gain.value=0;sw.connect(swf).connect(swg).connect(dry);
    for(const s of [o1,o2,cr,wh,sw])s.start();
    hum={g,pan,lp,o1,o2,crg,wh,whg,swf,swg};
  }

  function ping(freq,amp,pan,decay,floorThud){
    if(voices>=26)return;voices++;
    const t=ctx.currentTime,f0=musical?snap(freq):freq,bus=ctx.createGain();bus.gain.value=amp;out(bus,pan,.7);
    let end=t;
    for(const [ratio,level] of SHELL){
      const f=f0*ratio*(1+(Math.random()-.5)*.004);if(f>15000)continue;
      const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;
      const d=decay/Math.pow(ratio,.7);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+.002);g.gain.exponentialRampToValueAtTime(.0005,t+d);
      o.connect(g).connect(bus);o.start(t);o.stop(t+d+.02);end=Math.max(end,t+d);
    }
    if(floorThud){
      const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(95,t);o.frequency.exponentialRampToValueAtTime(42,t+.12);
      g.gain.setValueAtTime(floorThud,t);g.gain.exponentialRampToValueAtTime(.0005,t+.16);o.connect(g).connect(bus);o.start(t);o.stop(t+.18);
    }
    setTimeout(()=>{voices--;bus.disconnect()},(end-t)*1000+80);
  }
  function zap(pan,strength){
    const t=ctx.currentTime,s=noise(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    f.type='bandpass';f.Q.value=6;f.frequency.setValueAtTime(5200,t);f.frequency.exponentialRampToValueAtTime(900,t+.09);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22*strength,t+.003);g.gain.exponentialRampToValueAtTime(.0005,t+.11);
    s.connect(f).connect(g);out(g,pan,.6);s.start(t);s.stop(t+.13);
    const o=ctx.createOscillator(),og=ctx.createGain();o.type='square';o.frequency.setValueAtTime(1800,t);o.frequency.exponentialRampToValueAtTime(240,t+.05);
    og.gain.setValueAtTime(.05*strength,t);og.gain.exponentialRampToValueAtTime(.0005,t+.06);o.connect(og);out(og,pan,.3);o.start(t);o.stop(t+.07);
  }
  function boom(pan,strength){
    const t=ctx.currentTime;
    const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(70,t);o.frequency.exponentialRampToValueAtTime(28,t+1.1);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.9*strength,t+.01);g.gain.exponentialRampToValueAtTime(.0005,t+1.3);
    o.connect(g);out(g,pan*.5,.5);o.start(t);o.stop(t+1.35);
    const s=noise(),f=ctx.createBiquadFilter(),ng=ctx.createGain();f.type='lowpass';f.Q.value=1;
    f.frequency.setValueAtTime(5000,t);f.frequency.exponentialRampToValueAtTime(180,t+1.4);
    ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.4*strength,t+.02);ng.gain.exponentialRampToValueAtTime(.0005,t+1.5);
    s.connect(f).connect(ng);out(ng,pan*.5,1);s.start(t);s.stop(t+1.55);
    // A shimmering upper sweep, like the air ringing after the blast.
    const sh=ctx.createOscillator(),shg=ctx.createGain();sh.type='triangle';sh.frequency.setValueAtTime(2400,t);sh.frequency.exponentialRampToValueAtTime(600,t+.9);
    shg.gain.setValueAtTime(.06*strength,t);shg.gain.exponentialRampToValueAtTime(.0005,t+.9);sh.connect(shg);out(shg,pan,1);sh.start(t);sh.stop(t+.95);
  }

  // Called every frame with the impacts the physics recorded since the last frame.
  function update(dt,{impacts,lamp,halfWidth,eye}){
    if(!ctx||ctx.state!=='running'){impacts.length=0;return}
    const t=ctx.currentTime,panOf=x=>x/Math.max(1,halfWidth);
    if(on){
      // Loudest hits first, a handful per frame, so a big collision cascade stays musical rather than a roar.
      impacts.sort((a,b)=>b.speed-a.speed);
      for(const h of clinks?impacts.slice(0,7):[]){
        const size=Math.min(1,h.r*2),loud=Math.min(1,Math.pow(h.speed/7,1.15))*(.18+.82*size);
        const near=Math.min(1.2,Math.max(.35,(eye-8)/(eye-h.z)));
        const freq=Math.max(150,Math.min(4300,380*Math.pow(.5/h.r,.75)));
        ping(freq,loud*.5*near,panOf(h.x),.22+h.r*1.6,h.floor?Math.min(.5,h.speed*.06)*size:0);
      }
      if((lamp.zaps||0)!==lastZaps){zap(panOf(lamp.zapX||lamp.x),Math.min(1.3,.7+lamp.boost));lastZaps=lamp.zaps}
      if((lamp.booms||0)!==lastBooms){boom(panOf(lamp.x),Math.min(1.2,.45+(lamp.boomStrength||.5)));lastBooms=lamp.booms}
    }else{lastZaps=lamp.zaps||0;lastBooms=lamp.booms||0}
    impacts.length=0;
    // The hum follows the light: deeper when big, a tense whine when compressed, surging with speed and charge.
    const size=lamp.size||1,charge=lamp.charge||0,boost=lamp.boost||0,tone=COLOUR_TONE[Math.round(lamp.hue||0)%COLOUR_TONE.length];
    const base=55/Math.sqrt(size)*(1+Math.max(0,1-size)*.6),k=.08;
    hum.o1.frequency.setTargetAtTime(base,t,k);hum.o2.frequency.setTargetAtTime(base*2.011,t,k);
    hum.lp.frequency.setTargetAtTime((260+boost*1600+charge*900)*tone*(1+Math.max(0,1-size)),t,k);
    hum.g.gain.setTargetAtTime(on?(.07+boost*.08+charge*.05)*(.7+.3*Math.sqrt(size)):0,t,.1);
    hum.pan.pan.setTargetAtTime(Math.max(-1,Math.min(1,panOf(lamp.x)*.7)),t,.1);
    // Crackle: random pops, denser as the plasma charges or compresses.
    const pops=dt*(5+charge*40+Math.max(0,1-size)*20+boost*15);
    if(Math.random()<pops){const a=.12+Math.random()*.25+charge*.3;hum.crg.gain.cancelScheduledValues(t);hum.crg.gain.setValueAtTime(a,t);hum.crg.gain.exponentialRampToValueAtTime(.0005,t+.02+Math.random()*.04)}
    hum.wh.frequency.setTargetAtTime(180+charge*820,t,.05);hum.whg.gain.setTargetAtTime(on?charge*charge*.12:0,t,.08);
    // Whoosh when the light is flung.
    const rising=Math.max(0,boost-lastBoost)/Math.max(dt,1e-3);lastBoost=boost;
    hum.swf.frequency.setTargetAtTime(500+boost*2500,t,.05);hum.swg.gain.setTargetAtTime(on?Math.min(.22,boost*.18+rising*.004):0,t,.06);
  }
  return {
    // Must be called from a tap, click or key press: browsers block sound until then.
    unlock(){init();if(ctx&&ctx.state==='suspended')ctx.resume()},
    update,
    get on(){return on},get musical(){return musical},get clinks(){return clinks},
    setClinks(v){clinks=v;save()},
    setOn(v){on=v;save();if(ctx)master.gain.setTargetAtTime(v?.85:0,ctx.currentTime,.05)},
    setMusical(v){musical=v;save()}
  };
}
