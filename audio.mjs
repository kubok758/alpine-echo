/* Original synthesized foley, no downloads or autoplay. */
export function createAudio(){
 let ac=null,master=null,bus=null,wind=null,rain=null,stream=null,windFilter=null,muted=false,volume=.55,chirp=4.4,weather='clear',wet=false,noiseBuf=null,noiseHigh=null,thunderCd=0,stopped=false,elapsed=0;
 function osc(freq,to,dur,gain,type='sine',offset=0){if(!ac||stopped||muted)return;let t=ac.currentTime+offset,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(Math.max(8,freq),t);o.frequency.exponentialRampToValueAtTime(Math.max(8,to),t+dur);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+Math.min(.012,dur*.1));g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(bus);o.start(t);o.stop(t+dur+.02);o.onended=()=>{o.disconnect();g.disconnect();};}
 function layer(buf,freq,type='lowpass'){const n=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();n.buffer=buf;n.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=.55;g.gain.value=0;n.connect(f);f.connect(g);g.connect(bus);n.start();return{n,f,g};}
 function burst(dur,frequency,gain,q=.65){if(!ac||stopped||muted)return;const t=ac.currentTime,n=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();n.buffer=noiseHigh;f.type='bandpass';f.frequency.setValueAtTime(frequency,t);f.frequency.exponentialRampToValueAtTime(Math.max(60,frequency*.45),t+dur);f.Q.value=q;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+dur);n.connect(f);f.connect(g);g.connect(bus);n.start(t,(Math.random()*.6));n.stop(t+dur+.02);n.onended=()=>{n.disconnect();f.disconnect();g.disconnect();};}
 async function resume(){if(stopped)return false;try{if(!ac){const C=globalThis.AudioContext||globalThis.webkitAudioContext;if(!C)return false;ac=new C();master=ac.createGain();master.gain.value=muted?0:volume;master.connect(ac.destination);bus=ac.createBiquadFilter();bus.type='lowpass';bus.frequency.value=17000;bus.connect(master);const len=Math.floor(ac.sampleRate*2.7);noiseBuf=ac.createBuffer(1,len,ac.sampleRate);noiseHigh=ac.createBuffer(1,len,ac.sampleRate);let brown=0,lo=noiseBuf.getChannelData(0),hi=noiseHigh.getChannelData(0);for(let i=0;i<len;i++){const w=Math.random()*2-1;brown=(brown+.03*w)/1.03;lo[i]=brown*3.25;hi[i]=w;}
  wind=layer(noiseBuf,930);rain=layer(noiseHigh,2100,'highpass');stream=layer(noiseHigh,720,'bandpass');windFilter=wind.f;
 }if(ac.state!=='running')await ac.resume();return ac.state==='running';}catch{return false;}}
 function setVolume(v){v=Number(v);if(!Number.isFinite(v))return;volume=Math.max(0,Math.min(1,v));muted=volume===0;if(master)master.gain.setTargetAtTime(volume,ac.currentTime,.045);}
 function event(e={}){if(!ac||ac.state!=='running'||muted||stopped)return;let id=e.block??0;
  switch(e.type){case 'step':if(id===8||id===4||id===15){burst(.145,2200,.15);}else if(id===13||id===6){osc(130,70,.105,.12,'triangle');burst(.07,520,.1);}else if(id===3||id===17){burst(.085,1400,.19);osc(135,61,.083,.08);}else{burst(.12,680,.16);burst(.055,2900,.065);}break;
  case 'break':if(id===12||id===17){[1000,1390,1700,2240].forEach((f,i)=>osc(f,f*.76,.16,.045,'triangle',i*.018));}else if(id===6||id===13){burst(.14,950,.31);osc(146,52,.175,.1,'triangle');}else{burst(.22,id===3?1360:850,.31);osc(89,44,.12,.08);}break;
  case 'place':burst(.085,id===3?820:475,.22);osc(122,57,.09,.13,'triangle');break;
  case 'jump':burst(.082,640,.10);break;
  case 'splash':burst(.31,1700,.24);osc(230,85,.12,.07);break;
  case 'craft':[330,495,660].forEach((f,i)=>osc(f,f,.19,.075,'sine',i*.084));break;
  case 'objective':[392,493.88,587.33,783.99].forEach((f,i)=>osc(f,f,.29,.085,'sine',i*.085));break;
  case 'hit':case 'strike':burst(.12,380,.24);osc(97,42,.16,.15,'triangle');break;
  case 'eat':[650,900,760].forEach((f,i)=>osc(f,f*.6,.07,.045,'triangle',i*.077));burst(.14,1800,.13);break;
  case 'respawn':osc(294,440,.65,.1);osc(392,587,.65,.08,'sine',.09);break;
  case 'thunder':burst(2.35,120,.58,.35);osc(52,26,2.1,.22);break;
  }}
 function update({dt=0,weather:w='clear',time=.35,underwater=false,nearWater=false}={}){if(!ac||ac.state!=='running'||stopped)return;dt=Math.min(.5,Math.max(0,dt));elapsed+=dt;weather=String(w).toLowerCase();wet=underwater;const storm=/storm|thunder|гроза/.test(weather),r=storm||/rain|дожд/.test(weather),snow=/snow|снег/.test(weather),t=ac.currentTime;
 wind.g.gain.setTargetAtTime((storm?.24:snow?.145:.084)*(.86+.14*Math.sin(elapsed*.29)),t,.34);windFilter.frequency.setTargetAtTime(storm?780:540+145*Math.sin(elapsed*.21),t,.45);rain.g.gain.setTargetAtTime(r?(storm?.037:.023):0,t,.35);stream.g.gain.setTargetAtTime(underwater?.041:nearWater?.011:0,t,.3);bus.frequency.setTargetAtTime(underwater?650:15000,t,.14);
 chirp-=dt;thunderCd-=dt;if(chirp<=0){chirp=4+Math.random()*9;if(!wet&&!r&&!snow&&time>.24&&time<.77){let base=1650+Math.random()*850;osc(base,base*1.35,.105,.027);osc(base*1.31,base*.94,.115,.021,'sine',.12);if(Math.random()<.54)osc(base*1.04,base*1.22,.09,.02,'sine',.31);}}
 if(storm&&thunderCd<=0){event({type:'thunder'});thunderCd=13+Math.random()*19;}}
 function dispose(){stopped=true;if(!ac)return;for(const l of [wind,rain,stream])if(l){l.n.stop();l.n.disconnect();l.f.disconnect();l.g.disconnect();}bus?.disconnect();master?.disconnect();ac.close?.().catch(()=>{});}
 return {resume,event,update,setVolume,dispose,get active(){return !!ac&&ac.state==='running';}};
}
