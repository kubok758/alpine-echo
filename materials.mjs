/** Alpine Echo • original seamless material library. No network except same-origin resources.
 * Data atlas is RG tangent-space normal X/Y, B roughness, A height (not opacity!).
 * Albedo RGB is sRGB colour; A encodes spatial metallic fraction (a*255-128)/127 for ore or leaf coverage for tile 5.
 * Top-left tile origin; within tiles U right, V down. Normal Z reconstruct sqrt(1-dot(xy,xy)).
 * World UV can be repeated before atlas addressing. Set a per-tile half-texel inset and use
 * explicit texture gradients when using fract(worldUV) to avoid gutter bleed at distance.
 */
const base=new URL('./assets/materials/',import.meta.url);
export const tileById=Object.freeze([2,0,1,2,3,14,15,5,6,7,8,9,14,10,11,12,13,14,5,0]);
export const sideTileById=Object.freeze([2,1,1,2,3,14,4,5,6,7,8,9,14,10,11,12,13,14,5,0]);
export const bottomTileById=Object.freeze(sideTileById.map((v,id)=>id===6?15:v));
export const metallicById=Object.freeze(tileById.map((_,id)=>id===9?.2:id===10?.68:id===17?.06:0));
export const tileNames=Object.freeze(['meadow','peat','gneiss','dune','spruce-bark','spruce-needles','wind-snow','anthracite','native-copper','honey-calcite','larch-boards','basalt','glacial-gravel','lichen-moss','lake-ice','larch-endgrain']);
export const botanicalTiles=Object.freeze({spruce:0,tallgrass:1,flower:2,dryGrass:3});
export const supportedTextureSizes=Object.freeze([128,256,512,1024]);
export const getMaterialTile=(id,normalY=1)=>(normalY>.5?tileById:normalY<-.5?bottomTileById:sideTileById)[id]??2;
export const materialAssetURL=(name)=>new URL(name,base).href;
export function materialResolution(quality){
 if(quality && typeof quality==='object')quality=quality.textures??quality.textureQuality??quality.preset;
 const presets={LOW:128,MEDIUM:256,HIGH:512,ULTRA:512,RTX:1024,'EXTREME PATH TRACING':1024};const v=presets[String(quality??'').toUpperCase()]??Number.parseInt(quality,10);
 return supportedTextureSizes.includes(v)?v:512;
}
async function readBitmap(name,{signal,data=false}={}){
 const url=materialAssetURL(name),res=await fetch(url,{signal,credentials:'same-origin'});if(!res.ok)throw Error(`Material ${name}: HTTP ${res.status}`);const blob=await res.blob();signal?.throwIfAborted?.();
 if(typeof createImageBitmap==='function'){
   try{return await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none',imageOrientation:'none'});}catch(e){if(signal?.aborted)throw e;}
 }
 // An HTMLImageElement fallback is notably important on older WebKit. Upload the image
 // straight to the GPU (do NOT draw this data through an alpha-premultiplying canvas).
 const src=URL.createObjectURL(blob);try {const img=new Image();img.decoding='async';await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error(`Invalid ${data?'data':'albedo'} texture: ${name}`));img.src=src;});return img;}finally{URL.revokeObjectURL(src);}
}
export async function loadMaterials(quality=512,{signal}={}){
 const tileSize=materialResolution(quality);const result=await Promise.allSettled([readBitmap(`albedo-${tileSize}.webp`,{signal}),readBitmap(`surface-${tileSize}.webp`,{signal,data:true})]);
 const clean=()=>{for(const r of result)if(r.status==='fulfilled')r.value?.close?.();};if(result.some(r=>r.status==='rejected')){clean();throw result.find(r=>r.status==='rejected').reason;}
 let [albedo,surface]=result.map(v=>v.value);const target=4*tileSize;if([albedo,surface].some(m=>m.width!==target||m.height!==target)){clean();throw Error('Material atlas dimensions did not match declared resolution.');}
 return {albedo,surface,tileSize,cols:4,rows:4,tileById,sideTileById,bottomTileById,metallicById,dispose:clean};
}
/** Optional artistic alpha-tested, vertically upright crosses, 2x2 sheet; separate from packed surface atlas. */
export const loadBotanics=({signal}={})=>readBitmap('botanics.webp',{signal});
/** Periodic RGB density, erosion, detail for optional dynamic atmospheric sampling. */
export const loadCloudField=({signal}={})=>readBitmap('cloud-field.jpg',{signal,data:true});
