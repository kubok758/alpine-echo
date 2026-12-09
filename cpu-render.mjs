// Original software backend. Voxel-space DDA on the CPU, not hardware RT.
import {tileById,sideTileById,bottomTileById} from './materials.mjs';
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const frac=x=>x-Math.floor(x);
const sat=x=>clamp(x,0,1);
const blend=(a,b,t)=>a+(b-a)*t;
const ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)};
const ease5=t=>t*t*t*t*t;
const inv=x=>1/(Math.abs(x)<1e-10?(x<0?-1e-10:1e-10):x);
const FALLBACK=[[0,0,0],[104,133,63],[100,69,46],[133,135,128],[194,166,104],[50,114,124],[94,72,49],[52,92,55],[232,239,239],[53,57,58],[139,92,68],[237,151,73],[139,190,204],[163,121,73],[57,63,66],[133,134,124],[82,116,69],[157,211,225],[242,176,77],[83,120,54]];
const LINEAR=Float32Array.from({length:256},(_,i)=>(i/255)**2.12);
const GAMMA=Uint8Array.from({length:4096},(_,i)=>Math.round((i/4095)**.46*255));
const E=0.00011,TILE=64;
function output(channel){const x=Math.max(0,channel);return GAMMA[(4095*Math.min(1,x*(1.70*x+.075)/(x*(1.68*x+.63)+.17)))|0]}
function hash(x,z){let a=Math.imul(x|0,0x632be5ab)^Math.imul(z|0,0x85157af5)^0x218257;a=Math.imul(a^(a>>>16),0x45d9f3b);a=Math.imul(a^(a>>>16),0x45d9f3b);return ((a^(a>>>16))>>>0)/4294967296}
function noise(x,z){let i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;u*=u*(3-2*u);v*=v*(3-2*v);return blend(blend(hash(i,j),hash(i+1,j),u),blend(hash(i,j+1),hash(i+1,j+1),u),v)}
function surfaceView(image,sz){
 if(!image)return null;
 try{const c=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(sz,sz):Object.assign(document.createElement('canvas'),{width:sz,height:sz});
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,sz,sz);return ctx.getImageData(0,0,sz,sz).data;
 }catch{return null}
}
function chunkRecord(v){
 const macro=new Uint8Array(512),lights=[];
 for(let i=0;i<32768;i++){const id=v[i];if(!id)continue;
  const x=i&15,z=(i>>4)&15,y=i>>8;macro[(x>>2)+(z>>2)*4+(y>>2)*16]=1;
  if(id===11&&lights.length<48)lights.push([x+.5,y+.5,z+.5]);
 }
 return {v,macro,lights};
}
export function makeCPUField(){
 const records=new Map();
 let x0=0,z0=0,edge=0,slots=[],count=0;
 function set(cx,cz,v){if(v?.length!==32768)return;const r=chunkRecord(v);records.set(cx+','+cz,r);const ix=cx-x0,iz=cz-z0;
  if(ix>=0&&ix<edge&&iz>=0&&iz<edge){const k=ix+iz*edge;if(!slots[k])count++;slots[k]=r;}
 }
 function del(cx,cz){records.delete(cx+','+cz);const ix=cx-x0,iz=cz-z0;if(ix>=0&&ix<edge&&iz>=0&&iz<edge){const k=ix+iz*edge;if(slots[k])count--;slots[k]=null}}
 function center(cx,cz,r){const a=cx-r,b=cz-r,n=r*2+1;if(a===x0&&b===z0&&n===edge)return;
  x0=a;z0=b;edge=n;slots=new Array(n*n);count=0;for(let dz=0;dz<n;dz++)for(let dx=0;dx<n;dx++){const r=records.get((a+dx)+','+(b+dz));if(r){slots[dx+dz*n]=r;count++;}}
 }
 function get(x,y,z){const ix=(x>>4)-x0,iz=(z>>4)-z0;return y<0||y>=128||ix<0||iz<0||ix>=edge||iz>=edge?0:(slots[ix+iz*edge]?.v[(x&15)+(z&15)*16+y*256]||0)}
 function trace(ox,oy,oz,dx,dy,dz,maxT,flags,h,phase=0){
  // flags: 1 skip water, 2 skip transparent glass, 4 skip narrow vegetation.
  const ix=inv(dx),iy=inv(dy),iz=inv(dz),sx=dx<0?-1:1,sy=dy<0?-1:1,sz=dz<0?-1:1;
  let ax=(x0*16-ox)*ix,bx=((x0+edge)*16-ox)*ix,ay=-oy*iy,by=(128-oy)*iy,az=(z0*16-oz)*iz,bz=((z0+edge)*16-oz)*iz;
  let t=Math.max(0,Math.min(ax,bx),Math.min(ay,by),Math.min(az,bz))+E;
  const stop=Math.min(maxT,Math.max(ax,bx),Math.max(ay,by),Math.max(az,bz));
  let face=3;const mask=flags&4;
  for(let i=0;i<650&&t<=stop;i++){
   const px=ox+dx*t,py=oy+dy*t,pz=oz+dz*t,x=Math.floor(px),y=Math.floor(py),z=Math.floor(pz);
   if(y<0||y>=128)break;
   const ix0=(x>>4)-x0,iz0=(z>>4)-z0;
   if(ix0<0||iz0<0||ix0>=edge||iz0>=edge)break;
   const rec=slots[ix0+iz0*edge],lx=x&15,lz=z&15;
   const stride=!rec?16:(!rec.macro[(lx>>2)+(lz>>2)*4+(y>>2)*16]?4:1);
   const id=stride===1?rec.v[lx+lz*16+y*256]:0;
   if(id&&(id!==5||!(flags&1))&&(id!==12||!(flags&2))){
    if(id<18){h[0]=t;h[1]=id;h[2]=face;h[3]=px;h[4]=py;h[5]=pz;return id}
    if(!mask)for(let k=0;k<5;k++){const u=t+k*.112,qx=ox+dx*u,qy=oy+dy*u,qz=oz+dz*u;
      if(Math.floor(qx)!==x||Math.floor(qy)!==y||Math.floor(qz)!==z)break;
      const yf=qy-y,hx=qx-x-.5+Math.sin(x*.81+z*.59+phase*1.35)*.074*yf,hz=qz-z-.5;
      if((id===18&&yf>.38&&yf<.55&&hx*hx+hz*hz<.023)||(yf<.5&&Math.abs(hx)<.20&&Math.abs(hz)<.20&&Math.min(Math.abs(hx+hz*.65),Math.abs(hz-hx*.54))<.055*(1-yf))){
       h[0]=u;h[1]=id;h[2]=3;h[3]=qx;h[4]=qy;h[5]=qz;return id;
      }
    }
   }
   const m=~(stride-1);
   ax=((x&m)+(sx>0?stride:0)-ox)*ix;
   ay=((y&m)+(sy>0?stride:0)-oy)*iy;
   az=((z&m)+(sz>0?stride:0)-oz)*iz;
   if(ax<=ay&&ax<=az){t=Math.max(t,ax)+E;face=sx>0?-1:1}
   else if(ay<=az){t=Math.max(t,ay)+E;face=sy>0?-2:2}
   else{t=Math.max(t,az)+E;face=sz>0?-3:3}
  }
  h[0]=Infinity;h[1]=0;return 0;
 }
 function nearbyLights(x,y,z){const result=[];
  for(let j=0;j<slots.length;j++){const c=slots[j];if(!c?.lights.length)continue;
   const px=(j%edge+x0)*16,pz=(Math.floor(j/edge)+z0)*16;
   if(Math.abs(x-px-8)>29||Math.abs(z-pz-8)>29)continue;
   for(const a of c.lights){const xx=a[0]+px,yy=a[1],zz=a[2]+pz,d=(x-xx)**2+(y-yy)**2+(z-zz)**2;if(d<400)result.push([xx,yy,zz,d]);}
  }
  return result.sort((a,b)=>a[3]-b[3]).slice(0,4)
 }
 return {set,del,center,get,trace,nearbyLights,count:()=>count,clear:()=>{records.clear();slots=[];count=0;edge=0;}};
}
export async function makeCPURenderer(canvas,settings={},materials){
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)throw new Error('Canvas 2D недоступен');
 const world=makeCPUField(),defaults={preset:'ULTRA',resolution:100,distance:6,shadows:3,water:3,clouds:3,gi:2,post:3};
 let conf={...defaults,...settings},albedo=null,texSide=256,tiles=tileById,sideTiles=sideTileById,bottomTiles=bottomTileById;
 let alive=true,rev=0,cacheKey='',width=0,height=0,im=null,frames=0,frameMs=0,warn='',phase=0;
 let eye=[0,0,0],sy=1,sx=0,sz=0,day=1,storm=0,skyR=.18,skyG=.31,skyB=.48,horR=.7,horG=.83,horB=.91,sunR=1,sunG=.9,sunB=.75;
 let radius=6,far=115,sel=null,lamps=[],mobBoxes=[],time=0;
 const hit=new Float64Array(6),other=new Float64Array(6),shadow=new Float64Array(6);
 const out=new Float64Array(3),reflectColor=new Float64Array(3),refractionColor=new Float64Array(3);
 function setMaterials(m){texSide=TILE*4;albedo=surfaceView(m?.albedo,texSide);tiles=m?.tileById??tileById;sideTiles=m?.sideTileById??sideTileById;bottomTiles=m?.bottomTileById??bottomTileById;rev++;}
 setMaterials(materials);
 function sky(dx,dy,dz,o,clouds=true){
  const u=Math.sqrt(Math.max(0,dy)),mu=Math.max(0,sx*dx+sy*dy+sz*dz),satSun=Math.max(0,day-.08);
  const a=ease5(mu),sunGlow=(a*a*.12+a*a*a*a*.15+(mu>.99965?2.55:0))*satSun;
  const moonMu=-sx*dx-sy*dy-sz*dz,moonGlow=day<.8&&moonMu>.99924?(1-day)*1.25:0;
  o[0]=blend(horR,skyR,u)+sunR*sunGlow+moonGlow*.76;
  o[1]=blend(horG,skyG,u)+sunG*sunGlow+moonGlow*.89;
  o[2]=blend(horB,skyB,u)+sunB*sunGlow+moonGlow;
  if(day<.49&&dy>.025){
   const x0=dx*178+dy*72,z0=dz*184+dy*151,st=hash(Math.floor(x0),Math.floor(z0));
   if(st>.993){const h=1-2.8*Math.hypot(frac(x0)-.5,frac(z0)-.5);if(h>0){const v=h*(1-day)*.9;o[0]+=v*.91;o[1]+=v*.89;o[2]+=v;}}
  }
  if(clouds&&conf.clouds>0&&dy>.042){
   const cd=(154-eye[1])/Math.max(.055,dy),x=(eye[0]+dx*cd)*.022+phase*.025,z=(eye[2]+dz*cd)*.022-phase*.006;
   const n=.66*noise(x,z)+.23*noise(x*2.15+11,z*2.15)+.11*noise(x*5.7,z*5.7+12),c=ease(.52-storm*.10,.75,n)*ease(.045,.15,dy);
   if(c>.002){
    const sh=1-ease(.43,.75,n*.55+.45*noise(x+sx*.7,z+sz*.7));
    const lum=blend(.023,(.46+.47*sh)*(1-storm*.57),day),glow=ease5(mu)*satSun*.30;
    o[0]=blend(o[0],lum+glow*sunR,c*.93);
    o[1]=blend(o[1],lum*1.016+glow*sunG,c*.93);
    o[2]=blend(o[2],lum*1.021+glow*sunB,c*.93);
   }
  }
 }
 function paint(h,o,secondary=false){
  const t=h[0],id=h[1],f=h[2],x=h[3],y=h[4],z=h[5],axis=Math.abs(f);
  const nx=axis===1?Math.sign(f):0,ny=axis===2?Math.sign(f):0,nz=axis===3?Math.sign(f):0;
  const u=frac(axis===1?-z:x),v=frac(axis===2?z:y),iy=Math.floor(y-ny*E*2),ix=Math.floor(x-nx*E*2),iz=Math.floor(z-nz*E*2);
  let r,g,b,al=(ny>.5?tiles:ny<-.5?bottomTiles:sideTiles)[id]??2;
  if(id===1&&axis!==2&&v>.84+.05*noise(x*5.1,z*5.3))al=0;
  if(albedo){
   const tx=(al&3)*TILE,tz=(al>>2)*TILE;
   const q=t>44?3:t>20?1:0,ix0=Math.min(TILE-1,(u*TILE+.5)|0),iy0=Math.min(TILE-1,(v*TILE+.5)|0);
   const i=(tx+(ix0&~q)+(tz+(iy0&~q))*texSide)*4;
   if(q){const j=((tx+Math.min(TILE-1,ix0+q))+(tz+Math.min(TILE-1,iy0+q))*texSide)*4;
    r=(LINEAR[albedo[i]]+LINEAR[albedo[j]])*.5;g=(LINEAR[albedo[i+1]]+LINEAR[albedo[j+1]])*.5;b=(LINEAR[albedo[i+2]]+LINEAR[albedo[j+2]])*.5;
   }else{r=LINEAR[albedo[i]];g=LINEAR[albedo[i+1]];b=LINEAR[albedo[i+2]]}
  }else{
   const c=FALLBACK[id]||FALLBACK[3];r=LINEAR[c[0]];g=LINEAR[c[1]];b=LINEAR[c[2]];
  }
  if(id===18&&frac(y)>.37){r=.85;g=.43;b=.08}
  if(id===19){r*=.83;g*=1.33;b*=.72}
  let shade=1;
  const dp=nx*sx+ny*sy+nz*sz;
  if(id===7&&dp<.15)shade=.83;
  if(conf.shadows&&dp>.025&&sy>.04&&t<115&&!secondary){
   const obstruction=world.trace(x+nx*.003,y+ny*.003,z+nz*.003,sx,sy,sz,Math.min(62,far),7,shadow,phase);
   if(obstruction)shade=obstruction===7?.47:obstruction===17?.67:.14;
  }
  let ao=1;
  if(conf.gi&&t<63&&!secondary&&id!==7){
   const d0=u<.5?-1:1,d1=v<.5?-1:1;let qa=0,qb=0,qc=0;
   if(axis===1){qa=world.get(ix+nx,iy,iz-d0);qb=world.get(ix+nx,iy+d1,iz);qc=world.get(ix+nx,iy+d1,iz-d0)}
   else if(axis===2){qa=world.get(ix+d0,iy+ny,iz);qb=world.get(ix,iy+ny,iz+d1);qc=world.get(ix+d0,iy+ny,iz+d1)}
   else {qa=world.get(ix+d0,iy,iz+nz);qb=world.get(ix,iy+d1,iz+nz);qc=world.get(ix+d0,iy+d1,iz+nz)}
   ao=1-.43*sat((qa&&qa!==5?Math.abs(u-.5)*1.65:0)+(qb&&qb!==5?Math.abs(v-.5)*1.65:0)+(qc&&qc!==5?Math.abs((u-.5)*(v-.5))*1.28:0));
  }
  const ambient=(.23+.16*(ny*.5+.5))*day*ao,variation=.86+.19*hash(ix+iy*9,iz);
  let direct=Math.max(0,dp)*day*shade*1.83*(1-storm*.76), wet=storm*.12;
  if(id===7)direct+=.19*day*shade;
  let fire=0;
  if(id!==11)for(const l of lamps){const dx=l[0]-x,dy=l[1]-y,dz=l[2]-z,ds=dx*dx+dy*dy+dz*dz;if(ds<38){fire+=.95*(1-ds/38)/(1+ds*.16)*(.31+.69*Math.max(0,(nx*dx+ny*dy+nz*dz)/Math.sqrt(ds+.04)));}}
  const shadeMul=variation*(1-wet);
  o[0]=r*shadeMul*(ambient*.76+.027+sunR*direct+fire*2.0);
  o[1]=g*shadeMul*(ambient*.98+.033+sunG*direct+fire*.93);
  o[2]=b*shadeMul*(ambient*1.27+.057+sunB*direct+fire*.24);
  if(id===11){o[0]+=1.23;o[1]+=.43;o[2]+=.082;}
  if(id===17||id===12){o[0]+=.032*day;o[1]+=.057*day;o[2]+=.084*day;}
  if(!secondary&&sel&&sel.x===ix&&sel.y===iy&&sel.z===iz){
   const edge=Math.max(Math.abs(u-.5),Math.abs(v-.5));
   if(edge>.455){o[0]=blend(o[0],1.28,.68);o[1]=blend(o[1],1.02,.68);o[2]=blend(o[2],.54,.68)}
  }
 }
 function fog(o,t,dy){
  const f=1-Math.exp(-t*(.00068+Math.min(t,135)*.000016+storm*.010)*(1-.34*Math.max(0,dy)));
  o[0]=blend(o[0],horR*.74,f);o[1]=blend(o[1],horG*.83,f);o[2]=blend(o[2],horB*.92,f);
 }
 function fluid(h,dx,dy,dz,o){
  const d=h[0],axis=Math.abs(h[2]),sign=Math.sign(h[2]),x=h[3],y=h[4],z=h[5],wat=h[1]===5;
  let nx=axis===1?sign:0,ny=axis===2?sign:0,nz=axis===3?sign:0;
  let ripple=0;
  if(conf.water&&wat&&ny>0){
   const wave0=Math.sin(x*.91+z*1.32+phase*1.6),wave1=Math.sin(x*2.51-z*1.82+phase*2.1),wave2=Math.sin(z*3.1+x*1.34-phase*2.7),damp=.026/(1+.012*d);
   nx=(wave0+wave1*.40-wave2*.27)*damp;nz=(wave0*.53-wave1*.47+wave2*.46)*damp;ny=1/Math.sqrt(1+nx*nx+nz*nz);nx*=ny;nz*=ny;
   ripple=(wave0+wave1+wave2)*.018;
  }
  const raw=dx*nx+dy*ny+dz*nz,rx=dx-2*raw*nx,ry=dy-2*raw*ny,rz=dz-2*raw*nz;
  if(conf.water>=2&&world.trace(x+nx*.014,y+ny*.014,z+nz*.014,rx,ry,rz,Math.min(93,far),7,other,phase)){paint(other,reflectColor,true);fog(reflectColor,other[0],ry)}
  else sky(rx,ry,rz,reflectColor,conf.water>=2);
  const F=wat?.077+ease5(1-sat(-raw))*.87:.10+ease5(1-sat(-raw))*.83;
  const eta=wat?.751:.68,k=1-eta*eta*(1-raw*raw),q=eta*raw+Math.sqrt(Math.max(0,k));
  const tx=eta*dx-q*nx,ty=eta*dy-q*ny,tz=eta*dz-q*nz;
  const below=world.trace(x-nx*.012,y-ny*.012,z-nz*.012,tx,ty,tz,wat?32:44,7,other,phase);
  let depth=29;
  if(below){depth=other[0];paint(other,refractionColor,true);}
  else{refractionColor[0]=.044;refractionColor[1]=.15;refractionColor[2]=.167;}
  const a=wat?Math.exp(-depth*.18):.92;
  const foam=wat&&axis!==2?.25+.33*ease(.28,.88,noise((x+z*.87)*5.5,y*1.63+phase*5.6)):wat&&ny>0&&depth<1.6?.19*(1-depth/1.6):0;
  const glint=Math.max(0,rx*sx+ry*sy+rz*sz),gleam=(glint>.85?glint**48:0)*day*.47+foam*.61*day;
  const bodyLight=.16+.84*day;
  o[0]=blend((wat?.026:.09)*bodyLight,refractionColor[0],a*.78)+ripple*.13*bodyLight;
  o[1]=blend((wat?.118:.16)*bodyLight,refractionColor[1],a*.85)+ripple*.41*bodyLight;
  o[2]=blend((wat?.109:.18)*bodyLight,refractionColor[2],a*.87)+ripple*.53*bodyLight;
  o[0]=blend(o[0],reflectColor[0],F)+gleam*sunR;
  o[1]=blend(o[1],reflectColor[1],F)+gleam*sunG;
  o[2]=blend(o[2],reflectColor[2],F)+gleam*sunB;
 }
 function mobRay(dx,dy,dz,px,py,farT,o){
  let changed=false;
  for(let i=0;i<mobBoxes.length;i++){
   const m=mobBoxes[i];if(px<m[8]||px>m[9]||py<m[10]||py>m[11])continue;
   const a=(m[0]-eye[0])*inv(dx),b=(m[1]-eye[0])*inv(dx),c=(m[2]-eye[1])*inv(dy),d=(m[3]-eye[1])*inv(dy),e=(m[4]-eye[2])*inv(dz),f=(m[5]-eye[2])*inv(dz);
   const x=Math.min(a,b),y=Math.min(c,d),z=Math.min(e,f),t=Math.max(x,y,z);
   if(t<.01||t>=farT||t>Math.min(Math.max(a,b),Math.max(c,d),Math.max(e,f)))continue;
   farT=t;changed=true;
   const lit=y>=x&&y>=z?.5+.54*sy:x>=z?.46-.38*Math.sign(dx)*sx:.46-.38*Math.sign(dz)*sz;
   const w=m[6]===2?1.15:.15+day*lit;
   const color=m[6]===2?[.07,.88,1.18]:m[6]===1?[.35,.17,.062]:[.67,.66,.54];
   o[0]=color[0]*w*m[7];o[1]=color[1]*w*m[7];o[2]=color[2]*w*m[7];
  }
  if(changed)fog(o,farT,dy);
 }
 function render(frame={}){
  if(!alive||!frame.eye)return false;
  const start=performance.now(),ts=start*.001,rb=canvas.getBoundingClientRect();
  const scale=clamp(Number(conf.resolution)||100,25,200)/100, requestedW=Math.max(1,rb.width||(canvas.clientWidth??0)||640)*(globalThis.devicePixelRatio||1)*scale,
   requestedH=Math.max(1,rb.height||(canvas.clientHeight??0)||360)*(globalThis.devicePixelRatio||1)*scale;
  const budget=Math.min(122500,57600*scale*scale),mask=Math.min(1,Math.sqrt(budget/(requestedW*requestedH)),760/Math.max(requestedW,requestedH));
  const w=Math.max(1,Math.floor(requestedW*mask)),h=Math.max(1,Math.floor(requestedH*mask));
  if(!im||w!==width||h!==height){canvas.width=w;canvas.height=h;width=w;height=h;im=ctx.createImageData(w,h);rev++;}
  warn=mask<.999?'Резервный CPU: внутреннее разрешение '+w+'×'+h+' для доступной скорости. Не ограничивает GPU-режимы.':'';
  eye=frame.eye;time=frame.time??.30;phase=ts;const yaw=frame.yaw||0,pitch=frame.pitch||0;
  const precipitation=frame.weather||'clear';storm=precipitation==='storm'?1:precipitation==='rain'?.55:precipitation==='snow'?.4:0;
  const phaseSun=(time-.25)*Math.PI*2;
  sy=Math.sin(phaseSun);sx=Math.cos(phaseSun)*.72;sz=-Math.cos(phaseSun)*.694;
  day=ease(-.15,.22,sy);
  const warm=1-ease(.02,.46,Math.abs(sy));sunR=1.09;sunG=blend(.94,.50,warm);sunB=blend(.78,.23,warm);
  skyR=blend(.007,blend(.087,.20,storm),day);skyG=blend(.017,blend(.24,.25,storm),day);skyB=blend(.040,blend(.47,.31,storm),day);
  horR=blend(.021,blend(.60+.20*warm,.31,storm),day);horG=blend(.028,blend(.76-.27*warm,.36,storm),day);horB=blend(.058,blend(.86-.48*warm,.44,storm),day);
  radius=clamp(Math.round(conf.distance||6),1,12);far=(radius+1)*16*1.42;
  world.center(Math.floor(eye[0]/16),Math.floor(eye[2]/16),radius);
  sel=frame.selection;
  const hashFrame=[rev,w,h,eye.join(','),yaw,pitch,Math.floor(time*500),precipitation,sel?sel.x+','+sel.y+','+sel.z:'',frame.mobs?.length||0].join(':');
  if(cacheKey===hashFrame&&frames&&start-lastRendered<100)return false;
  cacheKey=hashFrame;
  lamps=world.nearbyLights(...eye);
  const cy=Math.cos(yaw),ay=Math.sin(yaw),cp=Math.cos(pitch),ap=Math.sin(pitch),tan=Math.tan(clamp(frame.fov||66,40,120)*Math.PI/360),tanW=tan*w/h;
  const fx=ay*cp,fy=ap,fz=-cy*cp,ux=-ay*ap,uy=cp,uz=cy*ap;
  const underwater=world.get(Math.floor(eye[0]),Math.floor(eye[1]),Math.floor(eye[2]))===5;
  mobBoxes=[];
  for(const a of (frame.mobs??[])){
   const dx=a.x-eye[0],dy=a.y+1-eye[1],dz=a.z-eye[2],dot=dx*fx+dy*fy+dz*fz;if(dot<-2||dot>48)continue;
   const projectX=(.5+.5*(dx*cy+dz*ay)/(Math.max(.04,dot)*tanW))*w,projectY=(.5-.5*(dx*ux+dy*uy+dz*uz)/(Math.max(.04,dot)*tan))*h,dim=h*1.44/Math.max(.03,dot*tan);
   const k=a.type==='wisp'?2:a.type==='sheep'?0:1, axis=Math.abs(Math.sin(a.yaw||0))>.707;
   function box(x,y,z,sx2,sy2,sz2,tone){
    mobBoxes.push([x-sx2,x+sx2,y-sy2,y+sy2,z-sz2,z+sz2,k,tone,projectX-dim,projectX+dim,projectY-dim,projectY+dim]);
   }
   if(k===2){box(a.x,a.y+.84+.12*Math.sin(ts*2.5),a.z,.23,.25,.23,1);}
   else{
    box(a.x,a.y+.80,a.z,axis?.58:.35,.33,axis?.35:.58,1);
    const ax=Math.sin(a.yaw||0)*.62,az=-Math.cos(a.yaw||0)*.62;
    box(a.x+ax,a.y+(k===1?1.22:1.04),a.z+az,.237,.235,.234,.81);
    for(const u of [-1,1])for(const v of [-1,1])box(a.x+u*(axis?.38:.22),a.y+.23,a.z+v*(axis?.22:.38),.091,.23,.091,.53);
   }
   if(mobBoxes.length>44)break;
  }
  const pixels=im.data,pulse=storm>.90?(Math.max(0,1-Math.abs(ts%11.2-1.0)*12)*.10+Math.max(0,1-Math.abs(ts%11.2-1.22)*16)*.34):0;
  let i=0;
  for(let j=0;j<h;j++){const v=(1-(j+.5)/h*2)*tan;
   for(let k=0;k<w;k++){
    const u=((k+.5)/w*2-1)*tanW,x=fx+cy*u+ux*v,y=fy+uy*v,z=fz+ay*u+uz*v, l=1/Math.sqrt(1+u*u+v*v);
    const dx=x*l,dy=y*l,dz=z*l,id=world.trace(eye[0],eye[1],eye[2],dx,dy,dz,far,underwater?1:0,hit,phase);
    if(!id)sky(dx,dy,dz,out);
    else{if(id===5||id===12)fluid(hit,dx,dy,dz,out);else paint(hit,out);fog(out,hit[0],dy)}
    if(mobBoxes.length)mobRay(dx,dy,dz,k,j,hit[0],out);
    if(underwater){const uf=1-Math.exp(-Math.min(hit[0],80)*.105);out[0]=blend(out[0]*.37,.024,uf);out[1]=blend(out[1]*.70,.13,uf);out[2]=blend(out[2]*.74,.146,uf);}
    if(pulse){out[0]+=pulse;out[1]+=pulse*1.02;out[2]+=pulse*1.17;}
    pixels[i++]=output(out[0]);pixels[i++]=output(out[1]);pixels[i++]=output(out[2]);pixels[i++]=255;
   }
  }
  ctx.putImageData(im,0,0);
  if(storm){
   ctx.save();ctx.globalAlpha=(precipitation==='snow'?.58:.35)*storm+.12;ctx.fillStyle='#deebef';ctx.strokeStyle='#bacbd8';
   if(precipitation==='snow'){
    for(let n=0;n<125;n++){const gy=frac(hash(n,6)+ts*(.05+.087*hash(n,7)))*h,gx=frac(hash(n,8)+.035*Math.sin(ts*.9+n))*w;
     ctx.fillRect(gx,gy,Math.max(.55,h/170*hash(n,4)),Math.max(.62,h/173*hash(n,4)));}
   }else{
    ctx.lineWidth=.8;ctx.beginPath();
    for(let n=0;n<157;n++){const gy=frac(hash(n,3)+ts*(.52+.22*hash(n,5)))*h,gx=(frac(hash(n,2)+ts*.12)-.11)*w;
     ctx.moveTo(gx+gy*.19,gy);ctx.lineTo(gx+gy*.19+2.6,gy+9+9*hash(n,14));}
    ctx.stroke();
   }
   ctx.restore();
  }
  lastRendered=start;frames++;frameMs=performance.now()-start;return true;
 }
 let lastRendered=0;
 return {
  setChunk(cx,cz,data){world.set(cx,cz,data);rev++;},removeChunk(cx,cz){world.del(cx,cz);rev++;},
  settings(s){conf={...conf,...s};rev++;},setMaterials,render,
  info(){return {api:'Canvas 2D (CPU)',softwareRayTracing:true,hardwareRT:false,renderRadius:radius,drawnChunks:world.count(),width,height,samples:1,completedFrames:frames,submittedFrames:frames,ready:frames>0,frameMs,warning:warn,technologies:[
      'Программные воксельные лучи (CPU DDA)',...(albedo?['Текстуры материалов 64² (CPU)']:[]),...(conf.shadows?['Лучевые тени']:[]),...(conf.gi?['Контактное AO']:[]),...(conf.water>1?['Лучевые отражения и преломление воды']:[]),...(conf.clouds?['Процедурная облачность']:[]),'Атмосферная дымка','День, ночь и осадки','Светящиеся блоки'],
      unsupported:{compute:'В режиме CPU WebGPU и WebGL 2 не используются',hardwareRT:'Аппаратная трассировка отсутствует',path:'Режимы RTX и EXTREME используют CPU-резерв; многолучевой path tracing отключён',cpuBudget:'Ползунок масштаба работает и на CPU; только программная ветка дополнительно ограничивает внутренний размер кадра.',pbr:'В режиме CPU используются цветовые материалы без PBR-карт, отражения только у воды и стекла',volumetrics:'CPU: атмосферная дымка без объёмного рассеивания',aa:'В CPU-режиме нет временного сглаживания',post:'CPU: используется фиксированное тональное преобразование без GPU-постобработки',rays:'CPU: один первичный луч на пиксель',bounces:'CPU: дочерние лучи только для воды и стекла',textures:'CPU использует упрощённые текстуры 64×64'},
      fallback:'Программная отрисовка на CPU',lost:false
  }},
  dispose(){alive=false;world.clear();im=null;albedo=null;}
 };
}
