/** Independent per-seed world saves. IDB for normal play, small Web Storage backup for unload/private-mode fallbacks. */
import {normalizedSeed,changeSettings,DEFAULT_SETTINGS} from './settings.mjs';
const APP='alpine.echo.v1.';
export const SETTINGS_KEY=APP+'settings'; const KEY=APP+'world.';
let dbPromise;
const local=()=>{try{return globalThis.localStorage}catch{return null}};
const readLocal=(key)=>{try{return JSON.parse(local()?.getItem(key)??'null')}catch{return null}};
export function readSettings(){return changeSettings(DEFAULT_SETTINGS,readLocal(SETTINGS_KEY)||{});}
export function storeSettings(s){try{local()?.setItem(SETTINGS_KEY,JSON.stringify(s));return true}catch{return false}}
function openDB(){
 if(!globalThis.indexedDB) return Promise.resolve(null);
 if(!dbPromise) dbPromise=new Promise(resolve=>{
  try {
   const req=globalThis.indexedDB.open('alpine-echo',1); let settled=false;
   const finish=db=>{if(settled){db?.close();return}settled=true;clearTimeout(timer);resolve(db)};
   const timer=setTimeout(()=>finish(null),2500);
   req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('worlds'))req.result.createObjectStore('worlds',{keyPath:'seed'});};
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();dbPromise=null};finish(db)};
   req.onerror=req.onblocked=()=>finish(null);
  } catch {resolve(null)}
 });
 return dbPromise;
}
async function op(mode,method,arg){
 const db=await openDB(); if(!db) return null;
 return new Promise((resolve,reject)=>{
  try{const tx=db.transaction('worlds',mode), store=tx.objectStore('worlds'), req=arg===undefined?store[method]():store[method](arg);
   tx.oncomplete=()=>resolve({value:req.result});tx.onabort=tx.onerror=()=>reject(tx.error??req.error??Error('IndexedDB'));
  }catch(err){reject(err)}
 });
}
export async function saveWorld(world){
 if(!world?.game || !world?.seed)throw Error('Пустой мир нельзя сохранить');
 const seed=normalizedSeed(world.seed); const s={...world,seed,version:1,updatedAt:Date.now()};
 // Serialize only modified cells, not every generated chunk.
 let backup=false;try { const data=JSON.stringify(s),storage=local(); if(storage&&data.length<650000){storage.setItem(KEY+seed,data);backup=true;} }catch{}
 try{if(await op('readwrite','put',s))return s.updatedAt}catch(e){if(!backup)throw e}
 if(!backup)throw Error('Хранилище браузера недоступно или заполнено');
 return s.updatedAt;
}
export async function loadWorld(raw){
 const seed=normalizedSeed(raw),backup=readLocal(KEY+seed);let actual;
 try{actual=(await op('readonly','get',seed))?.value}catch{}
 const valid=v=>v?.version===1&&v?.seed===seed&&v?.game;
 return [actual,backup].filter(valid).sort((a,b)=>b.updatedAt-a.updatedAt)[0]??null;
}
export async function listWorlds(){
 const result=new Map;let storage=local();
 const take=s=>{if(s?.version===1&&typeof s.seed==='string'&&s.game && (!result.has(s.seed)||(result.get(s.seed).updatedAt||0)<s.updatedAt))result.set(s.seed,{seed:s.seed,label:s.seed,updatedAt:s.updatedAt});};
 try{if(storage)for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(KEY))take(readLocal(k));}}catch{}
 try{const db=await openDB();if(db)await new Promise((res,rej)=>{const tx=db.transaction('worlds','readonly'),req=tx.objectStore('worlds').openCursor();req.onsuccess=()=>{const c=req.result;if(c){take(c.value);c.continue();}};tx.oncomplete=res;tx.onerror=tx.onabort=rej;});}catch{}
 return [...result.values()].sort((a,b)=>b.updatedAt-a.updatedAt);
}
