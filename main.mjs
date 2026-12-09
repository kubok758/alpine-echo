import {createUI} from './ui.mjs';
import {createGame} from './game.mjs';
import {createAudio} from './audio.mjs';
import {loadMaterials} from './materials.mjs';
import {makeRenderer} from './render.mjs';
import * as terrain from './world.mjs';
import {ChunkStream} from './stream.mjs';
import {normalizedSeed,changeSettings} from './settings.mjs';
import {readSettings,storeSettings,saveWorld,loadWorld,listWorlds} from './save.mjs';

let canvas=document.querySelector('#game'), settings=readSettings(), ui, renderer=null, materials=null;
let stream=null,game=null,audio=null,seed='Alpine Echo',hour=.307,weather='clear',autoWeather=true;
let climateTime=0,playing=false,paused=false,photo=false,worldReady=false,transitioning=false,loadEpoch=0,worldEpoch=0;
let backendReason='',selectedBackend=null,uiReady=false,readyToDraw=false,rebuilding=false,knownGPU=null,restoreCount=0,nextRecovery=0,materialEpoch=0,appliedTex=null;
let perfLast=0,nextDrawAt=0,paceInterval=0,prevTick=0,saveMark=0,infoMark=0,autoMark=0,worldMark=0,lastCompleted=0,ema=0,frameCount=0;
let worldPromise=Promise.resolve(),saveQueue=Promise.resolve(),qualityQueue=Promise.resolve(),needsSave=false;
let appTicks=0,acceptedFrames=0,statsT0=0,latestAppRate=0,latestDrawRate=0,latestWeather='clear',latestPosition=null;
let captureRequest=null;
let recent=[],adaptiveScale=settings.resolution,lastError='';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const safeInfo=()=>{try{return renderer?.info()||{}}catch{return {}}};
const show=t=>{ui?.status?.(String(t));};
const nowDate=n=>new Date(n).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const weatherOptions=['clear','rain','storm','snow'];
function unlockAudio(){try{audio??=createAudio();const p=audio.resume();p?.catch?.(()=>{});}catch{}}
function biome(p){try{return terrain.getBiome?.(Math.floor(p[0]),Math.floor(p[2]),seed)||'';}catch{return '';}}
function getWeather(){if(!autoWeather)return weather;
 if(climateTime<180)return 'clear';
 const biomeId=biome(latestPosition||[0,0,0]);
 const cycle=Math.floor(climateTime/80)%11;
 if(cycle===5 || cycle===6 || cycle===7) return /snow|alpine|ice|tundra/i.test(biomeId)?'snow':cycle===6?'storm':'rain';
 return 'clear';
}
function effectiveSettings(){return {...settings,resolution:settings.auto?Math.min(settings.resolution,adaptiveScale):settings.resolution};}
function refreshInfo(){
 knownGPU=safeInfo(); const w=stream?.center?.r||settings.distance;
 ui.setCapabilities?.({...knownGPU,fallbackReason:backendReason,api:knownGPU.api||'Подготовка',technologies:knownGPU.technologies||[],unsupported:knownGPU.unsupported||{},streamRadius:w});
}
function replacementCanvas(){
 const el=canvas.cloneNode(false);el.removeAttribute('width');el.removeAttribute('height');
 canvas.replaceWith(el);canvas=el;ui.setCanvas?.(el);return el;
}
async function initializeRenderer({replace=false,forceGL=false}={}){
 const previous=renderer;
 readyToDraw=false;rebuilding=true;stream?.setRenderer(null);
 try{
  previous?.dispose?.();renderer=null;
  if(replace)replacementCanvas();show('Подготовка графики…');
  const current=effectiveSettings();
  let gpuReason='';
  if(current.backend!=='cpu'){
   try{renderer=await makeRenderer(canvas,forceGL?{...current,backend:'webgl2'}:current,materials);}
   catch(first){
    gpuReason=String(first?.message||first);
    if(!forceGL&&current.backend==='auto'){
     show('Проверка резервного WebGL 2…');replacementCanvas();
     try{renderer=await makeRenderer(canvas,{...current,backend:'webgl2'},materials);}
     catch(second){gpuReason=String(second?.message||second);}
    }
   }
  }
  if(!renderer){
   if(current.backend!=='cpu')replacementCanvas();
   show('Резервная отрисовка на процессоре…');
   let cpu;
   try{cpu=await import('./cpu-render.mjs');}catch(error){throw new Error((gpuReason||'Графический адаптер недоступен')+'. Не удалось загрузить программный рендерер.');}
   renderer=await cpu.makeCPURenderer(canvas,current,materials);
   if(gpuReason)console.info('Software fallback: real GPU APIs unavailable:',gpuReason);
  }
  selectedBackend=settings.backend;backendReason=gpuReason?'Графическая ветка не открылась: '+gpuReason:'';
  stream?.setRenderer(renderer);refreshInfo();readyToDraw=true;lastError='';show(`Графика: ${knownGPU.api||'инициализирована'}`);
 }catch(e){lastError=String(e?.message||e);show('Не удалось запустить графику: '+lastError);console.error(e);throw e;}
 finally{rebuilding=false;}
}
async function applySettings(patch={}){
 const before=settings;
 settings=changeSettings(settings,patch);storeSettings(settings);ui.applySettings?.(settings);
 if(settings.resolution!==before.resolution || !settings.auto) adaptiveScale=settings.resolution;
 const desired=settings.textures;
 const tick=++materialEpoch;
 // Never allocate several extra-large atlases at the same time.
 qualityQueue=qualityQueue.catch(()=>{}).then(async()=>{
  if(tick!==materialEpoch)return;
  if(desired!==appliedTex||!materials){
   const next=await loadMaterials(desired);
   if(tick!==materialEpoch){next.dispose?.();return;}
   const old=materials;
   try{await renderer?.setMaterials?.(next);materials=next;appliedTex=desired;old?.dispose?.();}
   catch(e){next.dispose?.();throw e;}
  }
  const backendChanged=renderer&&settings.backend!==selectedBackend;
  if(!renderer||backendChanged){await initializeRenderer({replace:!!renderer||!!lastError});}
  renderer?.settings?.(effectiveSettings());refreshInfo();
 }).catch(err=>{lastError=String(err?.message||err);show('Графика: '+lastError);console.error(err);});
 return qualityQueue;
}
function onEvent(e){
 audio?.event?.(e);
 if(e?.text)show(e.text);
 if(['break','place','craft','respawn','objective','eat'].includes(e?.type))needsSave=true;
}
function makeSnapshot(){
 return game&&stream?{seed,game:game.snapshot(),edits:stream.exportEdits(),time:hour,weather,autoWeather,climateTime}:null;
}
function storeCurrent(manual=false){
 if(!game||!worldReady||(!playing&&!manual)||transitioning)return Promise.resolve(false);
 const payload=makeSnapshot();if(!payload)return Promise.resolve(false);
 const rev=worldEpoch;needsSave=false;
 const run=async()=>{try{
  const time=await saveWorld(payload);
  if(manual&&rev===worldEpoch)show('Мир сохранён в '+nowDate(time));
  if(manual||Date.now()-worldMark>60000){worldMark=Date.now();ui.setWorlds?.(await listWorlds());}return true;
 }catch(e){if(rev===worldEpoch){needsSave=true;show('Сохранить не удалось: '+(e.message||e));}return false;}};
 // Startup/new-world strictly waits pending writes before attempting to open a save.
 saveQueue=saveQueue.catch(()=>{}).then(run);return saveQueue;
}
async function openWorld(input,{saved=true,play=false,mode=null,initial=false}={}){
 const requested=normalizedSeed(input);
 if(!initial&&requested===seed&&game&&!transitioning){
  if(mode)game.setMode?.(mode);playing=play;paused=false;photo=false;prevTick=0;
  if(play){unlockAudio();needsSave=true;canvas.focus?.({preventScroll:true});}return;
 }
 if(playing&&worldReady)await storeCurrent();
 await saveQueue.catch(()=>{});
 const epoch=++loadEpoch;
 transitioning=true;worldReady=false;worldEpoch++;const previous=stream;
 show('Открываю мир '+requested+'…');
 let record=null;
 try{
  if(saved)record=await loadWorld(requested);
  if(epoch!==loadEpoch)return;
  seed=requested;const spawn=terrain.getSpawn(seed);
  const orient=terrain.getSpawnView?.(seed)||{yaw:0,pitch:.035};
  const nextStream=new ChunkStream(seed,record?.edits||{});
  const nextGame=createGame({world:nextStream,saved:record?.game||null,seed,spawn,mode:mode||record?.game?.mode||'creative',yaw:orient.yaw,pitch:orient.pitch,onEvent});
  if(mode)nextGame.setMode?.(mode);
  const state=nextGame.state(),pos=state.position||spawn;
  nextStream.warm(Math.floor(pos[0]/16),Math.floor(pos[2]/16));
  previous?.dispose();stream=nextStream;game=nextGame;
  stream.setRenderer(renderer);stream.centerAt(pos[0],pos[2],settings.distance,state.yaw);stream.pump();
  hour=Number.isFinite(record?.time)?((record.time%1)+1)%1:.307;
  weather=weatherOptions.includes(record?.weather)?record.weather:'clear';autoWeather=record?.autoWeather!==false;climateTime=Number(record?.climateTime)||0;
  playing=play;paused=false;photo=false;prevTick=0;recent=[];ema=0;saveMark=performance.now();needsSave=play;
  worldReady=true;if(play)canvas.focus?.({preventScroll:true});show(record?'Сохранение загружено':'Мир создан');ui.setWorlds?.(await listWorlds());
 }catch(e){console.error(e);show('Не удалось открыть мир: '+(e.message||e));}
 finally{if(epoch===loadEpoch)transitioning=false;}
}
function playRequest(args={},loadOnly=false){
 unlockAudio();const desired=normalizedSeed(typeof args==='string'?args:args.seed||seed);
 const mode=typeof args==='object'&&['creative','survival'].includes(args.mode)?args.mode:null;
 worldPromise=worldPromise.catch(()=>{}).then(()=>openWorld(desired,{saved:true,play:true,mode:loadOnly?null:mode}));return worldPromise;
}
function action(name,v){
 if(!game)return;
 switch(name){
 case 'pause':paused=Boolean(v);prevTick=0;if(paused&&playing){storeCurrent();}break;
 case 'slot':game.select(v);break;
 case 'equip':game.equip(v);break;
 case 'craft':game.craft(v);break;
 case 'fly':game.toggleFly?.();break;
 case 'eat':game.eat?.();break;
 case 'mode':game.setMode(v);needsSave=true;break;
 case 'time':if(Number.isFinite(+v)){hour=((Number(v)%1)+1)%1;needsSave=true;}break;
 case 'weather':if(v==='auto'){autoWeather=true;}else if(weatherOptions.includes(v)){weather=v;autoWeather=false;}break;
 case 'photo':photo=!!v;break;
 case 'save':storeCurrent(true);break;
 }
 if(['craft','eat','equip','slot','mode','fly'].includes(name)){
  const s=game.state();ui.update?.({...s,time:hour,weather:getWeather(),seed,fps:ema?1000/ema:0,frameMs:ema,chunks:stream.chunks.size,api:knownGPU?.api||'',technologies:knownGPU?.technologies||[]});
 }
}
function capturePhoto(){
 return new Promise((resolve,reject)=>{
  if(captureRequest||!renderer||!readyToDraw){reject(Error('Кадр пока недоступен'));return;}
  const timeout=setTimeout(()=>{if(captureRequest?.reject===reject){captureRequest=null;reject(Error('Рендерер не подтвердил готовый кадр'));}},15000);
  captureRequest={resolve,reject,timeout};
 });
}
function finishCapture(){
 const req=captureRequest;if(!req)return;captureRequest=null;clearTimeout(req.timeout);
 try{
  // Copy the presented canvas before any browser compositing invalidates its backing frame.
  const snapshot=document.createElement('canvas');snapshot.width=canvas.width;snapshot.height=canvas.height;
  const ctx=snapshot.getContext('2d');if(!ctx)throw Error('PNG-кодировщик недоступен');
  ctx.drawImage(canvas,0,0);
  snapshot.toBlob(b=>{snapshot.width=snapshot.height=1;if(b?.size)req.resolve(b);else req.reject(Error('Браузер вернул пустой PNG'));},'image/png');
 }catch(e){req.reject(e);}
}
ui=createUI({canvas,settings,onCapture:capturePhoto,onAction:action,onSettings:applySettings,onPlay:arg=>playRequest(arg),onLoad:val=>playRequest(val,true),onSave:()=>storeCurrent(true)});
ui.applySettings?.(settings);
function startFrame(ts){
 requestAnimationFrame(startFrame);
 if(document.hidden)return;
 const elapsed=prevTick? Math.max(0,(ts-prevTick)/1000):1/60;prevTick=ts;
 if(!worldReady||!stream||!game)return;
 if(!readyToDraw){if(!rebuilding)stream.pump(2);return;}
 const rest=(!playing||paused)&&!photo;
 appTicks++;
 if(!statsT0)statsT0=ts;
 if(ts-statsT0>=1000){latestAppRate=1000*appTicks/(ts-statsT0);latestDrawRate=1000*acceptedFrames/(ts-statsT0);appTicks=acceptedFrames=0;statsT0=ts;}
 // Simulate independently of submitted draw calls and FPS limits. Consume edge-triggered
 // interactions only once per browser input frame. Up to 0.5 s of safe fixed subdivisions
 // accommodates a slow GPU without tunnelling; a suspended tab never teleports its player.
 if(playing&&!paused&&!photo){
  try{
   latestWeather=getWeather();
   const input=ui.input(Math.min(.5,elapsed))||{};input.time=hour;input.weather=latestWeather;
   let dtPlay=clamp(elapsed,0,.50),remaining=dtPlay,first=true;
   while(remaining>1e-7){const step=Math.min(remaining,1/60);
    const v=first?input:{...input,lookX:0,lookY:0,jumpPressed:false,minePressed:false,placePressed:false,fly:false,flyPressed:false,eat:false};
    game.step(step,v);first=false;remaining-=step;
   }
   climateTime+=dtPlay;hour=(hour+dtPlay/1200)%1;needsSave=true;
  }catch(e){paused=true;show('Игровая симуляция приостановлена: '+(e.message||e));console.error(e);}
 }else {
  latestWeather=getWeather();
  if(playing&&photo){const i=ui.input(Math.min(.5,elapsed))||{};if(i.lookX||i.lookY){const s=game.state();game.setView?.(s.yaw+(i.lookX||0),s.pitch+(i.lookY||0));}}
 }
 const cap=settings.fps>0?settings.fps:Infinity;
 // Stop expensive redraws when a static view is obscured by a menu, never restrict active play.
 const frameInterval=1000/(rest?Math.min(cap,24):cap);
 if(frameInterval!==paceInterval){paceInterval=frameInterval;nextDrawAt=ts;}
 if(frameInterval>0){
  if(ts+.35<nextDrawAt)return;
  // Accumulate ideal deadlines (e.g. 90 on a 120 Hz panel), rather than rounding
  // every deadline to the next tick and accidentally collapsing 90 to 60.
  nextDrawAt+=frameInterval;if(nextDrawAt<ts-frameInterval)nextDrawAt=ts+frameInterval;
 }
 const dt=perfLast?clamp((ts-perfLast)/1000,0,.1):elapsed;
 perfLast=ts;
 try{
  stream.pump(3);
  const actualWeather=latestWeather;
  const state=game.state(), pos=state.position||state.eye;latestPosition=pos;
  stream.centerAt(pos[0],pos[2],settings.distance,state.yaw);
  const frame={...state,dt,time:hour,weather:actualWeather,fov:66,selection:playing&&!photo?state.selection:null};
  const submitted=renderer.render(frame)!==false;
  if(submitted){acceptedFrames++;if(captureRequest)finishCapture();}
  audio?.update?.({dt,weather:actualWeather,time:hour,underwater:state.underwater,position:pos});
  const delta=submitted&&lastCompleted?ts-lastCompleted:0;if(submitted)lastCompleted=ts;
  if(delta>0){
   ema=ema?ema*.91+delta*.09:delta;recent.push(delta);if(recent.length>180)recent.shift();
  }
  frameCount++;
  if(ts-infoMark>200||frameCount===1){
   infoMark=ts;knownGPU=safeInfo();
   const rolling=recent.slice().sort((a,b)=>a-b);
   const info={...state,p95Ms:rolling[Math.floor((rolling.length-1)*.95)]||0,averageMs:recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:0,sampleFrames:recent.length,time:hour,weather:actualWeather,autoWeather,seed,fps:ema?1000/ema:latestDrawRate,frameMs:ema,appFps:latestAppRate,submittedFps:latestDrawRate,chunks:stream.chunks.size,api:knownGPU.api||'',technologies:knownGPU.technologies||[],biome:biome(pos),width:knownGPU.width,height:knownGPU.height,drawnChunks:knownGPU.drawnChunks,renderRadius:knownGPU.renderRadius,settings,effectiveResolution:effectiveSettings().resolution};
   ui.update(info);
   if(!uiReady&&readyToDraw&&stream.chunks.size>=1){uiReady=true;ui.ready?.();}
   if(knownGPU.lost && !rebuilding && ts>=nextRecovery){handleLoss(knownGPU.lossReason||'Потерян графический контекст');}
  }
  if(playing&&needsSave&&ts-saveMark>20000){saveMark=ts;storeCurrent();}
  if(settings.auto&&playing&&!paused&&!photo&&ts-autoMark>5500&&recent.length>=10){
   autoMark=ts;const target=settings.fps>0?Math.min(settings.fps,60):45;
   const next=ema>1350/target?Math.max(25,adaptiveScale-10):ema<800/target?Math.min(settings.resolution,adaptiveScale+5):adaptiveScale;
   if(next!==adaptiveScale){adaptiveScale=next;renderer.settings?.(effectiveSettings());}
  }
 }catch(e){
  console.error(e);handleLoss(safeInfo().lossReason||String(e?.message||e));
 }
}
function handleLoss(reason){
 if(rebuilding)return;
 readyToDraw=false;show('Восстановление графики: '+reason);
 if(++restoreCount>2){lastError=String(reason);show('Графика остановилась: '+reason+'. Открой настройки и попробуй WebGL 2. Мир не удалён.');storeCurrent();return;}
 nextRecovery=performance.now()+4000;setTimeout(()=>{if(!rebuilding)initializeRenderer({replace:true,forceGL:restoreCount>1}).catch(()=>{});},180);
}
document.addEventListener('visibilitychange',()=>{nextDrawAt=prevTick=perfLast=lastCompleted=0;if(document.hidden){storeCurrent();}});
window.addEventListener('pagehide',()=>{if(worldReady&&playing&&game){const snap=makeSnapshot();if(snap)saveWorld(snap).catch(()=>{});}});
requestAnimationFrame(startFrame);
(async()=>{
 const loading=openWorld(seed,{saved:true,play:false,initial:true});worldPromise=loading;
 await Promise.all([loading,applySettings({})]);
 if(!renderer)show('Не удалось включить графику. Открой настройки и попробуй WebGL 2. '+lastError);
})().catch(err=>{console.error(err);show('Ошибка загрузки: '+String(err?.message||err));});
