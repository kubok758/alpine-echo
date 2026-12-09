/* Alpine Echo — deterministic first-person voxel simulation. No render or DOM dependency. */
export const BLOCK_NAMES=Object.freeze(['Воздух','Дёрн','Земля','Скала','Песок','Вода','Бревно','Хвоя','Снег','Уголь','Медная руда','Светокамень','Стекло','Доски','Коренная порода','Гравий','Мох','Лёд','Цветы','Трава']);
export const FOOD=100;
export const RECIPES=Object.freeze([
 {id:'planks',name:'Распилить бревно',ingredients:[[6,1]],output:[13,4]},
 {id:'lamp',name:'Собрать светокамень',ingredients:[[9,1],[13,1]],output:[11,2]},
 {id:'glass',name:'Выплавить стекло',ingredients:[[4,2],[9,1]],output:[12,2]},
 {id:'masonry',name:'Спрессовать гравий',ingredients:[[15,3]],output:[3,2]},
 {id:'provisions',name:'Собрать лесные ягоды',ingredients:[[7,2]],output:[FOOD,3]}
]);
const TASKS=[['Собери брёвна',3],['Изготовь доски',4],['Поставь пять блоков',5],['Найди уголь',1],['Зажги светокамень',1]];
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)), finite=(v,f=0)=>Number.isFinite(v)?v:f, R=.3, EPS=.00001, H=1.79, HC=1.45;
const solid=id=>id!==0 && id!==5 && id!==18 && id!==19;
const hardness=[0,.41,.38,.95,.30,.15,.78,.26,.26,1.05,1.22,.64,.31,.52,Infinity,.49,.33,.43,.13,.14];
const DEFAULT_BAR=[1,3,6,13,12,11,4,8,7];
const roundHash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0||1;};
const validPos=p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<16000000);
const blockIdOk=id=>Number.isInteger(id)&&id>=1&&id<=19&&id!==14;
export function direction(yaw,pitch){let c=Math.cos(pitch);return [Math.sin(yaw)*c,Math.sin(pitch),-Math.cos(yaw)*c];}
// Amanatides–Woo, handles negative coordinates, zeros and boundaries without dividing by zero.
export function raycast(get,origin,dir,reach=6){
 const norm=Math.hypot(...dir);if(norm<1e-10)return null;
 const d=dir.map(a=>a/norm),c=origin.map(Math.floor),sg=d.map(Math.sign),delta=d.map(a=>a?Math.abs(1/a):Infinity);
 const tMax=c.map((v,i)=>!sg[i]?Infinity:Math.max(0,((sg[i]>0?v+1:v)-origin[i])/d[i]));
 let t=0,n=[0,0,0];for(let i=0;i<64&&t<=reach;i++){
  const id=get(...c);if(id>0&&id!==5)return {x:c[0],y:c[1],z:c[2],id,normal:n,distance:t,progress:0};
  const j=tMax[0]<tMax[1]?(tMax[0]<tMax[2]?0:2):(tMax[1]<tMax[2]?1:2);t=tMax[j];c[j]+=sg[j];tMax[j]+=delta[j];n=[0,0,0];n[j]=-sg[j];
 }return null;
}
function rayBox(o,d,lo,hi){let a=0,b=Infinity;for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-8){if(o[i]<lo[i]||o[i]>hi[i])return Infinity;continue;}let t=(lo[i]-o[i])/d[i],u=(hi[i]-o[i])/d[i];a=Math.max(a,Math.min(t,u));b=Math.min(b,Math.max(t,u));if(b<a)return Infinity;}return a;}
export function createGame({world,saved,spawn=[.5,64,.5],seed='Alpine Echo',mode='creative',onEvent=()=>{},yaw=0,pitch=0}={}){
 if(!world||typeof world.getBlock!=='function'||typeof world.setBlock!=='function')throw new Error('Voxel world getBlock/setBlock required');
 const s=saved&&typeof saved==='object'?saved:{};
 const spawnPt=validPos(spawn)?spawn.slice():[.5,64,.5];let p=validPos(s.position)?s.position.slice():spawnPt.slice();
 let rot=finite(s.yaw,yaw),tilt=clamp(finite(s.pitch,pitch),-1.535,1.535),vx=0,vy=0,vz=0,ground=false,crouched=false,waterFeet=false,underwater=false,submergence=0;
 let playMode=s.mode==='survival'||s.mode==='creative'?s.mode:(mode==='survival'?'survival':'creative'),flying=playMode==='creative'&&s.flying===true;
 let health=clamp(finite(s.health,20),0,20)||20,hunger=clamp(finite(s.hunger,20),0,20),slot=clamp(Math.trunc(finite(s.slot,0)),0,8),rng=finite(s.rng,roundHash(seed))>>>0;
 let bar=Array.isArray(s.hotbar)&&s.hotbar.length===9?s.hotbar.map((id,i)=>blockIdOk(id)?id:DEFAULT_BAR[i]):DEFAULT_BAR.slice();
 let bag=Object.create(null);if(s.inventory&&typeof s.inventory==='object'){for(const [id,n] of Object.entries(s.inventory))if((blockIdOk(+id)||+id===FOOD)&&Number.isFinite(n))bag[id]=clamp(Math.trunc(n),0,9999);}else{bag[13]=8;bag[11]=2;bag[FOOD]=3;}
 let tasks=Array.from({length:TASKS.length},(_,i)=>Math.max(0,finite(s.tasks?.[i]))),clock=0,walkDist=0,coyote=0,jumpBuffer=0,regen=0,starve=0,invul=1,holdTime=0,mineWait=0,placeWait=0,mineKey='',lastJump=false,lastFly=false,lastMine=false,lastPlace=false,lastEat=false,selection=null,lastObjective=-1;
 let verifySpawn=true,mobs=[],spawnTimer=.45,aiTimer=0,nextMobId=1,respawns=finite(s.respawns),timeOfDay=.34;
 const emit=(type,extra={})=>onEvent({type,...extra});
 const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 const ready=(x,z)=>!world.hasChunk||world.hasChunk(Math.floor(x/16),Math.floor(z/16));
 const read=(x,y,z)=>{if(y<0)return 14;if(y>=128)return 0;const b=world.getBlock(x,y,z);return Number.isInteger(b)?b:0;};
 const terrain=(x,y,z)=>!ready(x,z)||solid(read(x,y,z));
 const write=(x,y,z,id)=>y>=0&&y<128&&ready(x,z)&&world.setBlock(x,y,z,id)!==false;
 const eye=()=>[p[0],p[1]+(crouched?1.26:1.62),p[2]];
 const obj=()=>{let i=tasks.findIndex((n,i)=>n<TASKS[i][1]);return i<0?{id:5,title:'Маршрут завершён. Исследуй мир!',done:5,target:5}:{id:i,title:TASKS[i][0],done:Math.min(tasks[i],TASKS[i][1]),target:TASKS[i][1]};};
 const achieve=(i,n)=>{tasks[i]=Math.min(TASKS[i][1],tasks[i]+n);let o=obj();if(lastObjective>=0&&lastObjective!==o.id)emit('objective',{text:o.title});lastObjective=o.id;};
 const add=(id,n)=>{bag[id]=clamp((bag[id]||0)+n,0,9999);};
 const count=id=>bag[id]||0;
 const extent=(crouch=crouched)=>crouch?HC:H;
 function blockHits(box,rad=R,hei=extent()){
  for(let x=Math.floor(box[0]-rad+EPS);x<=Math.floor(box[0]+rad-EPS);x++)for(let z=Math.floor(box[2]-rad+EPS);z<=Math.floor(box[2]+rad-EPS);z++)for(let y=Math.floor(box[1]+EPS);y<=Math.floor(box[1]+hei-EPS);y++)if(terrain(x,y,z))return true;return false;
 }
 function moveAxis(axis,delta){
  if(Math.abs(delta)<1e-10)return false;
  const prev=p[axis];p[axis]+=delta;
  if(!blockHits(p))return false;
  // Binary-contact solver retains partial movement at walls/ceiling; substep caps avoid tunnelling.
  let lo=0,hi=1;for(let i=0;i<10;i++){let f=(lo+hi)*.5;p[axis]=prev+delta*f;if(blockHits(p))hi=f;else lo=f;}p[axis]=prev+delta*lo;return true;
 }
 function ensureSpawn(){
  if(!verifySpawn||!ready(p[0],p[2]))return;verifySpawn=false;
  if(!blockHits(p,R,H))return;
  // A saved/respawn location can have been built over. Never destroy the player's work.
  const initial=p.slice();for(const [dx,dz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[2,0],[0,2],[-2,0],[0,-2]]){
   const x=initial[0]+dx,z=initial[2]+dz;if(!ready(x,z))continue;
   for(let y=Math.max(0,Math.floor(initial[1]));y<=129;y++){const q=[x,y+.002,z];if(!blockHits(q,R,H)){p=q;vx=vy=vz=0;return;}}
  }
 }
 function respawn(){p=spawnPt.slice();vx=vy=vz=0;verifySpawn=true;health=20;hunger=16;invul=3;submergence=0;respawns++;emit('respawn',{text:'Ты снова у озера. Рюкзак сохранён.'});}
 function damage(amount,reason){if(playMode!=='survival'||invul>0)return;health=clamp(health-amount,0,20);invul=.65;emit('hit',{amount,reason});if(health<=0)respawn();}
 function toggleFly(){if(playMode!=='creative')return false;flying=!flying;vy=0;emit('flight',{enabled:flying});return true;}
 function setMode(v){if(v!=='survival'&&v!=='creative')return false;playMode=v;if(v==='survival')flying=false;vy=0;emit('mode',{mode:v});return true;}
 function eat(){if(playMode!=='survival'||hunger>=19.99||count(FOOD)<1)return false;add(FOOD,-1);hunger=Math.min(20,hunger+5);emit('eat',{text:'Горсть ягод: +5 сытости'});return true;}
 function select(i){if(!Number.isFinite(i))return false;slot=(Math.trunc(i)%9+9)%9;holdTime=0;mineKey='';return true;}
 function equip(id,i=slot){if(!blockIdOk(+id)||!Number.isInteger(i)||i<0||i>8)return false;bar[i]=+id;slot=i;return true;}
 function craft(id){const r=RECIPES.find(r=>r.id===id);if(!r||!r.ingredients.every(([k,n])=>count(k)>=n))return false;for(const [k,n] of r.ingredients)add(k,-n);add(...r.output);if(id==='planks')achieve(1,r.output[1]);emit('craft',{recipe:id,text:`${r.name}: +${r.output[1]}`});return true;}
 function mine(hit){if(!hit||hit.id===14||!ready(hit.x,hit.z))return false;const {x,y,z,id}=hit;if(!write(x,y,z,0))return false;const bid=id===19?7:id;add(bid,1);if(id===6)achieve(0,1);if(id===9)achieve(3,1);if(id===7&&random()<.3)add(FOOD,1);emit('break',{block:id,position:[x+.5,y+.5,z+.5]});return true;}
 function place(hit){if(!hit||!hit.normal.some(Boolean))return false;const id=bar[slot],x=hit.x+hit.normal[0],y=hit.y+hit.normal[1],z=hit.z+hit.normal[2];if(!blockIdOk(id)||(playMode==='survival'&&!count(id)))return false;
  const old=read(x,y,z);if(old&&old!==5&&old!==18&&old!==19)return false;
  if(solid(id)&&x+1>p[0]-R&&x<p[0]+R&&z+1>p[2]-R&&z<p[2]+R&&y+1>p[1]+EPS&&y<p[1]+extent()-EPS)return false;
  if(!write(x,y,z,id))return false;if(playMode==='survival')add(id,-1);achieve(2,1);if(id===11)achieve(4,1);emit('place',{block:id,position:[x+.5,y+.5,z+.5]});return true;
 }
 const surface=(x,z,starting=126)=>{if(!ready(x,z))return null;const X=Math.floor(x),Z=Math.floor(z);for(let y=clamp(Math.floor(starting),0,126);y>=0;y--){const b=read(X,y,Z);if(b===5||b===7||b===6)return null;if(solid(b)&&!solid(read(X,y+1,Z))&&!solid(read(X,y+2,Z)))return y+1;}return null;};
 function spawnMob(type,angle,range){let x=p[0]+Math.sin(angle)*range,z=p[2]-Math.cos(angle)*range,y=surface(x,z);if(y===null)return false;if(type==='wisp'&&Math.abs(y-p[1])>9)return false;
  mobs.push({id:nextMobId++,type,x,y,z,yaw:angle+Math.PI,phase:random()*6.28,turn:random()*4+1,approach:0,targetYaw:angle,walk:0,v:0,cool:0,hit:0,hp:type==='wisp'?3:4});return true;
 }
 if(Array.isArray(s.mobs)){for(const m of s.mobs.slice(0,10)){if(!['sheep','stag','wisp'].includes(m.type)||![m.x,m.y,m.z].every(Number.isFinite))continue;mobs.push({id:nextMobId++,type:m.type,x:m.x,y:m.y,z:m.z,yaw:finite(m.yaw),phase:0,turn:1,approach:0,targetYaw:finite(m.yaw),walk:0,v:0,cool:0,hit:0,hp:clamp(finite(m.hp,3),1,4)});}}
 const night=t=>t<.22||t>.79;
 function updateMobs(dt){
  spawnTimer-=dt;aiTimer-=dt;let decision=aiTimer<=0;if(decision)aiTimer=.14;
  if(spawnTimer<=0){spawnTimer=mobs.length<3?.8:2.8;mobs=mobs.filter(m=>Math.hypot(m.x-p[0],m.z-p[2])<55&&m.y>-2&&m.hp>0&&!(m.type==='wisp'&&!night(timeOfDay)));
   const needsWisp=night(timeOfDay)&&playMode==='survival'&&!mobs.some(m=>m.type==='wisp');
   if(mobs.length<7||needsWisp&&mobs.length<8){let type=needsWisp?'wisp':random()<.45?'stag':'sheep';for(let i=0;i<11;i++){const a=i<4?rot+(random()-.5)*1.8:random()*Math.PI*2;const range=type==='wisp'?12+random()*11:6+random()*14;if(spawnMob(type,a,range))break;}}
  }
  for(const m of mobs){const dx=p[0]-m.x,dz=p[2]-m.z,d=Math.hypot(dx,dz),hostile=m.type==='wisp'&&playMode==='survival';m.cool=Math.max(0,m.cool-dt);m.hit=Math.max(0,m.hit-dt*3);m.turn-=dt;
   if(decision){if(hostile&&d<20){m.targetYaw=Math.atan2(dx,-dz);m.walk=d>1.3?1:0;}
   else if(m.turn<=0||m.hit>.2){m.targetYaw=m.hit>.2?Math.atan2(-dx,dz):m.yaw+(random()-.5)*2.65;m.walk=m.hit>.2||random()>.32?1:0;m.turn=1.8+random()*4;}}
   let da=Math.atan2(Math.sin(m.targetYaw-m.yaw),Math.cos(m.targetYaw-m.yaw));m.yaw+=clamp(da,-dt*2,dt*2);m.v+=(m.walk*(hostile?2.45:m.hit>.2?2.8:m.type==='sheep'?.57:.83)-m.v)*(1-Math.exp(-dt*3));m.phase+=dt*(Math.abs(m.v)*4.3+.16);
   if(!ready(m.x,m.z))continue;
   if(m.v>.015){let nx=m.x+Math.sin(m.yaw)*m.v*dt,nz=m.z-Math.cos(m.yaw)*m.v*dt;if(ready(nx,nz)){
    const fy=Math.floor(m.y+.03),gx=Math.floor(nx),gz=Math.floor(nz);let y=fy;
    if(terrain(gx,fy,gz))y++;else if(!terrain(gx,fy-1,gz))y--;
    if(terrain(gx,y-1,gz)&&!terrain(gx,y,gz)&&!terrain(gx,y+1,gz)&&read(gx,y,gz)!==5){m.x=nx;m.z=nz;m.y+=(y-m.y)*(1-Math.exp(-12*dt));}
    else{m.targetYaw=m.yaw+Math.PI*.82;m.walk=0;m.v=0;m.turn=1;}}}
   if(hostile&&d<1.6&&Math.abs(m.y-p[1])<2&&m.cool<=0){damage(2,'wisp');m.cool=1.8;}
  }
 }
 function mobTarget(o,dir,max){let best=max,hit=null;for(const m of mobs){const r=m.type==='wisp'?.32:.48,h=m.type==='stag'?1.8:m.type==='sheep'?1.25:1.35;const d=rayBox(o,dir,[m.x-r,m.y+(m.type==='wisp'?.55:0),m.z-r],[m.x+r,m.y+h,m.z+r]);if(d<best){best=d;hit=m;}}return hit;}
 function step(dt,input={}){dt=clamp(finite(dt),0,.3);clock+=dt;timeOfDay=finite(input.time,timeOfDay);rot+=clamp(finite(input.lookX),-3.14,3.14);rot=Math.atan2(Math.sin(rot),Math.cos(rot));tilt=clamp(tilt+clamp(finite(input.lookY),-2,2),-1.545,1.545);
  const j=!!input.jump,fly=!!(input.fly||input.flyPressed);if(fly&&!lastFly)toggleFly();lastFly=fly;if(j&&!lastJump||input.jumpPressed)jumpBuffer=.145;lastJump=j;if(input.eat&&!lastEat)eat();lastEat=!!input.eat;
  let mx=clamp(finite(input.moveX),-1,1),mz=clamp(finite(input.moveZ),-1,1),mag=Math.hypot(mx,mz);if(mag>1){mx/=mag;mz/=mag;mag=1;}
  let sneaking=!!input.crouch&&!flying;if(!sneaking&&crouched&&blockHits(p,R,H))sneaking=true;crouched=sneaking;
  let sprint=!!input.sprint&&!sneaking&&(playMode==='creative'||hunger>2),siny=Math.sin(rot),cosy=Math.cos(rot);
  ensureSpawn();if(ready(p[0],p[2])){
   const n=Math.max(1,Math.ceil(dt/.015));let sub=dt/n;
   for(let i=0;i<n;i++){
    const y0=p[1],px=p[0],pz=p[2],wasWet=waterFeet;waterFeet=read(Math.floor(px),Math.floor(y0+.52),Math.floor(pz))===5;underwater=read(Math.floor(px),Math.floor(y0+(crouched?1.26:1.62)),Math.floor(pz))===5;if(waterFeet!==wasWet)emit('splash',{wet:waterFeet});
    const speed=flying?(sprint?15:9):waterFeet?(sprint?4.1:2.85):sneaking?1.85:sprint?7.2:4.7;
    let tx=(mx*cosy+mz*siny)*speed,tz=(mx*siny-mz*cosy)*speed,acc=1-Math.exp(-sub*(flying?8:ground?16:waterFeet?9:5));vx+=(tx-vx)*acc;vz+=(tz-vz)*acc;
    if(ground)coyote=.115;else coyote=Math.max(0,coyote-sub);
    if(flying)vy+=(((j?1:0)-(input.crouch||input.flyDown?1:0))*speed-vy)*(1-Math.exp(-sub*11));
    else if(waterFeet){vy+=((j?3.8:sneaking?-3.2:-.55)-vy)*(1-Math.exp(-sub*6));jumpBuffer=0;}
    else{if(jumpBuffer>0&&coyote>0){vy=8.05;coyote=0;jumpBuffer=0;ground=false;emit('jump');}vy=Math.max(-36,vy-22.8*sub);}
    jumpBuffer=Math.max(0,jumpBuffer-sub);let dx=vx*sub,dz=vz*sub;
    if(sneaking&&ground&&!waterFeet){if(!blockHits([px+dx,y0-.12,pz]))dx=0;if(!blockHits([px,y0-.12,pz+dz]))dz=0;}
    if(moveAxis(0,dx))vx=0;if(moveAxis(2,dz))vz=0;const oldVy=vy,landed=moveAxis(1,vy*sub);ground=landed&&vy<0;if(landed){vy=0;if(oldVy< -12&&!waterFeet&&!flying)damage(Math.min(18,Math.floor((-oldVy-10)*.8)),'fall');}
    if(!flying&&ground&&mag>.1){let traveled=Math.hypot(p[0]-px,p[2]-pz);walkDist+=traveled;if(walkDist>=1.8){walkDist%=1.8;emit('step',{block:read(Math.floor(p[0]),Math.floor(p[1]-.02),Math.floor(p[2])),sprint});}}
   }
  }
  if(p[1]<-5||p[1]>530){respawn();}invul=Math.max(0,invul-dt);
  if(playMode==='survival'){hunger=Math.max(0,hunger-dt*(.004+mag*(sprint?.045:.011)));regen+=dt;starve+=dt;submergence=underwater?submergence+dt:0;
   if(regen>=7&&hunger>=15&&health<20){health=Math.min(20,health+1);hunger-=.45;regen=0;}if(starve>=4){if(hunger<=.01)damage(1,'hunger');else if(submergence>13)damage(2,'water');starve=0;}}
  updateMobs(dt);
  const o=eye(),dir=direction(rot,tilt),reach=playMode==='creative'?8:5.25;selection=raycast(read,o,dir,reach);let key=selection?`${selection.x},${selection.y},${selection.z}`:'';
  const mb=!!input.mine,mbEdge=!!input.minePressed||mb&&!lastMine,pb=!!input.place,pbEdge=!!input.placePressed||pb&&!lastPlace;lastMine=mb;lastPlace=pb;
  if(key!==mineKey||!mb&&!mbEdge){holdTime=0;mineKey=key;}mineWait=Math.max(0,mineWait-dt);placeWait=Math.max(0,placeWait-dt);
  if((mb||mbEdge)&&mineWait<=0){const mob=mobTarget(o,dir,Math.min(4,selection?.distance??reach));if(mob){mob.hit=1;mob.hp-=1;mob.turn=0;emit('strike',{position:[mob.x,mob.y+1,mob.z]});if(mob.hp<=0){mobs=mobs.filter(m=>m!==mob);add(mob.type==='wisp'?11:FOOD,mob.type==='wisp'?1:2);}mineWait=.35;}
   else if(selection&&selection.id!==14){holdTime+=dt;const needed=playMode==='creative'?0:hardness[selection.id]??.5;if(holdTime>=needed&&mine(selection)){holdTime=0;mineWait=playMode==='creative'?.22:.085;selection=raycast(read,o,dir,reach);}}}
  if((pb||pbEdge)&&placeWait<=0&&place(selection)){placeWait=.25;selection=raycast(read,o,dir,reach);}
  if(selection)selection.progress=playMode==='creative'?0:clamp(holdTime/(hardness[selection.id]||1),0,1);
 }
 function snapshot(){return {version:1,position:p.slice(),yaw:rot,pitch:tilt,mode:playMode,flying,health,hunger,hotbar:bar.slice(),slot,inventory:{...bag},tasks:tasks.slice(),rng,respawns,mobs:mobs.map(m=>({type:m.type,x:m.x,y:m.y,z:m.z,yaw:m.yaw,hp:m.hp}))};}
 function state(){return {eye:eye(),position:p.slice(),yaw:rot,pitch:tilt,mode:playMode,flying,grounded:ground,crouched,underwater,health,hunger,slot,hotbar:bar.slice(),selectedBlock:bar[slot],inventory:{...bag},selection,mobs:mobs.map(m=>({id:m.id,type:m.type,x:m.x,y:m.y,z:m.z,yaw:m.yaw,phase:m.phase,hit:m.hit})),miningProgress:selection?.progress||0,objective:obj(),berries:count(FOOD),recipes:RECIPES.map(r=>({...r,available:r.ingredients.every(([k,n])=>count(k)>=n)}))};}
 return {step,state,snapshot,select,equip,craft,eat,setMode,toggleFly,setView(a,b){rot=finite(a,rot);tilt=clamp(finite(b,tilt),-1.545,1.545);},respawn};
}
