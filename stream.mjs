import {generateChunk} from './world.mjs';
const SIZE=16, HEIGHT=128, BYTES=SIZE*SIZE*HEIGHT;
const key=(x,z)=>x+','+z;
const index=(x,y,z)=>((Math.floor(x)%SIZE+SIZE)%SIZE)+SIZE*((Math.floor(z)%SIZE+SIZE)%SIZE)+SIZE*SIZE*Math.floor(y);
export class ChunkStream {
 constructor(seed,edits={},opts={}){
  this.seed=seed; this.opts=opts;this.chunks=new Map;this.changed=new Map;this.workers=[];this.jobs=new Map;this.queued=[];this.want=new Set;this.dirty=new Set;this.uploaded=new Set; this.serial=0;this.closed=false;this.center=null;
  this.renderer=null;this.lastError=null;this.editsVersion=0;
  for(const [k,pairs] of Object.entries(edits||{})){
   if(!/^-?\d+,-?\d+$/.test(k)||!Array.isArray(pairs))continue;
   const map=new Map;
   for(const pair of pairs)if(Array.isArray(pair)&&pair.length===2&&Number.isInteger(pair[0])&&pair[0]>=0&&pair[0]<BYTES&&Number.isInteger(pair[1])&&pair[1]>=0&&pair[1]<=19)map.set(pair[0],pair[1]);
   if(map.size)this.changed.set(k,map);
  }
  if(opts.workers!==false&&typeof Worker!=='undefined'){
   const count=opts.workers||Math.min(3,Math.max(1,Math.floor((globalThis.navigator?.hardwareConcurrency||4)/3)));
   try{for(let i=0;i<count;i++){
    const worker=new Worker(new URL('./world-worker.mjs',import.meta.url),{type:'module',name:'alpine-terrain-'+i});
    const slot={worker,busy:false,key:null,job:null};this.workers.push(slot);
    worker.onmessage=({data})=>{
     if(this.closed||!slot.busy||data.job!==slot.job)return;
     const k=slot.key;this.jobs.delete(k);slot.busy=false;slot.key=null;
     if(data.voxels&&!data.error&&this.want.has(k))this.receive(data.cx,data.cz,data.voxels);
     if(data.error){this.failWorker(slot,String(data.error));}this.dispatch();
    };
    worker.onerror=e=>{e.preventDefault?.();this.failWorker(slot,e.message||'Worker unavailable');};
    worker.onmessageerror=()=>this.failWorker(slot,'Invalid worker message');
   }}catch(e){this.lastError=String(e)}
  }
 }
 failWorker(slot,message){
  if(this.closed)return; this.lastError=String(message);
  const old=slot.key;slot.worker.terminate();this.workers=this.workers.filter(s=>s!==slot);
  if(old){this.jobs.delete(old);const [x,z]=old.split(',').map(Number);if(this.want.has(old))this.queued.push({x,z,k:old});} this.dispatch();
 }
 receive(x,z,raw){
  const k=key(x,z),data=raw instanceof Uint8Array?raw:raw instanceof ArrayBuffer?new Uint8Array(raw):null;
  if(!data||data.length!==BYTES){this.lastError='Invalid terrain length';return;}
  for(const [i,id] of this.changed.get(k)||[])data[i]=id;
  this.chunks.set(k,{x,z,data});this.dirty.add(k);
 }
 warm(cx,cz){
  // Chunk under the player's feet must be present even before the first worker response.
  if(!this.hasChunk(cx,cz))this.receive(cx,cz,generateChunk(cx,cz,this.seed));
 }
 centerAt(x,z,radius=6,yaw=0){
  if(!Number.isFinite(x)||!Number.isFinite(z))return;
  const cx=Math.floor(x/SIZE),cz=Math.floor(z/SIZE),r=Math.max(2,Math.min(12,Math.round(radius)))||6;
  if(this.center && this.center.x===cx&&this.center.z===cz&&this.center.r===r)return;
  this.center={x:cx,z:cz,r};
  const list=[],want=new Set,dx0=Math.sin(yaw),dz0=-Math.cos(yaw);
  for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){
   if(dx*dx+dz*dz>(r+.45)*(r+.45))continue;
   const xx=cx+dx,zz=cz+dz,k=key(xx,zz);want.add(k);
   if(!this.chunks.has(k)&&!this.jobs.has(k)){const dist=Math.hypot(dx,dz);list.push({x:xx,z:zz,k,priority:dist - .44*(dx*dx0+dz*dz0)/Math.max(1,dist)});}
  }
  this.want=want;this.queued=list.sort((a,b)=>a.priority-b.priority);
  for(const [k,c] of this.chunks)if(!want.has(k)){
   this.chunks.delete(k);this.dirty.delete(k);if(this.uploaded.delete(k))this.renderer?.removeChunk(c.x,c.z);
  }
  this.dispatch();
 }
 dispatch(){
  if(this.closed)return;
  for(const slot of this.workers)if(!slot.busy){
   let c;while((c=this.queued.shift())&&(this.chunks.has(c.k)||!this.want.has(c.k)||this.jobs.has(c.k))){}
   if(!c)break;
   slot.key=c.k;slot.busy=true;slot.job=++this.serial;this.jobs.set(c.k,slot);
   try{slot.worker.postMessage({cx:c.x,cz:c.z,seed:this.seed,job:slot.job});}catch(e){this.failWorker(slot,e);}
  }
 }
 pump(budgetMs=3){
  if(this.closed)return;
  if(!this.workers.length&&this.queued.length){
   const start=performance.now();
   do{const c=this.queued.shift();if(this.want.has(c.k)&&!this.chunks.has(c.k))this.receive(c.x,c.z,generateChunk(c.x,c.z,this.seed));}
   while(this.queued.length && performance.now()-start<budgetMs*.55);
  }
  if(!this.renderer)return;const start=performance.now();let n=0;
  for(const k of this.dirty){this.dirty.delete(k);const c=this.chunks.get(k);if(!c)continue;
   this.renderer.setChunk(c.x,c.z,c.data);this.uploaded.add(k);n++;
   if(n>=8||performance.now()-start>budgetMs)break;
  }
 }
 setRenderer(r){this.renderer=r;this.uploaded.clear();this.dirty=new Set(this.chunks.keys());}
 hasChunk(x,z){return this.chunks.has(key(x,z));}
 getBlock(x,y,z){if(y<0)return 14;if(y>=HEIGHT)return 0;return this.chunks.get(key(Math.floor(x/SIZE),Math.floor(z/SIZE)))?.data[index(x,y,z)]??0;}
 setBlock(x,y,z,id){
  if(y<0||y>=HEIGHT||!Number.isInteger(id)||id<0||id>19)return false;
  const k=key(Math.floor(x/SIZE),Math.floor(z/SIZE)),c=this.chunks.get(k),i=index(x,y,z);
  if(!c||c.data[i]===id)return false;
  c.data[i]=id;let changes=this.changed.get(k);if(!changes){changes=new Map;this.changed.set(k,changes);}changes.set(i,id);this.dirty.delete(k);
  // Prioritize player edits even while streaming in a new direction.
  if(this.renderer){this.renderer.setChunk(c.x,c.z,c.data);this.uploaded.add(k);}else this.dirty.add(k);
  this.editsVersion++;return true;
 }
 exportEdits(){return Object.fromEntries([...this.changed].map(([k,m])=>[k,[...m]]));}
 dispose(){this.closed=true;for(const s of this.workers)s.worker.terminate();this.workers=[];for(const k of this.uploaded){const c=this.chunks.get(k);if(c)this.renderer?.removeChunk(c.x,c.z);}this.chunks.clear();this.dirty.clear();this.uploaded.clear();this.jobs.clear();this.queued=[];this.renderer=null;}
}
