/** The same independent capabilities and presets on every screen, with no user-agent checks. */
const names = ['LOW','MEDIUM','HIGH','ULTRA','RTX','EXTREME PATH TRACING'];
const columns = ['distance','textures','shadows','rays','bounces','gi','water','clouds','volumetrics','aa','post'];
const profileRows = [
 [3,128,1,1,0,0,1,1,0,0,1],
 [4,256,1,1,0,1,1,1,1,1,1],
 [5,512,2,1,0,2,2,2,2,1,2],
 [6,512,3,1,1,2,3,3,2,2,3],
 [7,1024,3,2,2,3,3,3,3,3,3],
 [8,1024,3,4,3,3,3,3,3,3,3]
];
export const PRESETS = Object.freeze(Object.fromEntries(names.map((name,i)=>[name,Object.freeze({
 preset:name,resolution:100,...Object.fromEntries(columns.map((key,j)=>[key,profileRows[i][j]]))
})])));
export const DEFAULT_SETTINGS = Object.freeze({...PRESETS.ULTRA,fps:0,auto:false,sensitivity:1,backend:'auto'});
const finite = (n,prev,min,max,interval=1)=>Number.isFinite(Number(n))? Math.min(max,Math.max(min,Math.round(Number(n)/interval)*interval)):prev;
const nearest = (n,prev,options)=>Number.isFinite(Number(n))?options.reduce((a,b)=>Math.abs(n-b)<Math.abs(n-a)?b:a):prev;
const bounded = {resolution:[25,200],distance:[2,12],shadows:[0,3],rays:[1,8],bounces:[0,4],gi:[0,3],water:[0,3],clouds:[0,3],volumetrics:[0,3],aa:[0,3],post:[0,3],sensitivity:[0.1,4,.05]};
export function changeSettings(prev = DEFAULT_SETTINGS,patch = {}) {
 const p=patch && typeof patch==='object' ? patch : {};
 const next={...DEFAULT_SETTINGS,...prev,...(Object.hasOwn(PRESETS,p.preset)?PRESETS[p.preset]:{})};
 for(const [key,range] of Object.entries(bounded)) if(key in p) next[key]=finite(p[key],next[key],...range);
 if('textures' in p) next.textures=nearest(p.textures,next.textures,[128,256,512,1024]);
 if('fps' in p) next.fps=nearest(p.fps,next.fps,[0,30,60,90,120]);
 if(typeof p.auto==='boolean') next.auto=p.auto;
 if(p.backend==='auto'||p.backend==='webgl2'||p.backend==='cpu') next.backend=p.backend;
 return next;
}
export function normalizedSeed(value) {
 const seed=String(value??'').trim().normalize('NFC').slice(0,100);
 return seed || 'Alpine Echo';
}
