// Alpine Echo • deterministic, stateless terrain. Original procedural assets.
// Coordinates are block units; columns are ordered x + 16*z + 256*y.
export const CHUNK_SIZE=16, WORLD_HEIGHT=128, SEA_LEVEL=34, DEFAULT_SEED='Alpine Echo';
const N=16,H=128,S=SEA_LEVEL;
const saturate=a=>Math.min(1,Math.max(0,a)), mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=saturate((x-a)/(b-a));return t*t*(3-2*t)};
const clamp=(a,b,x)=>Math.max(a,Math.min(b,x));
const sqrt=Math.sqrt, abs=Math.abs, floor=Math.floor;
function scramble(h){h=Math.imul(h^(h>>>16),0x21f0aaad);h=Math.imul(h^(h>>>15),0x735a2d97);return (h^(h>>>15))>>>0}
function seedInt(s){s=String(s??DEFAULT_SEED);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return scramble(h)}
function hash(x,z,s){return scramble(Math.imul(x,0x632be5ab)^Math.imul(z,0x85157af5)^s)/4294967296}
function noise(x,z,seed){let i=floor(x),j=floor(z),u=x-i,v=z-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
 const a=hash(i,j,seed),b=hash(i+1,j,seed),c=hash(i,j+1,seed),d=hash(i+1,j+1,seed);
 return mix(mix(a,b,u),mix(c,d,u),v)*2-1;
}
const seeded=s=>{if(typeof s==='number') return s>>>0;return seedInt(s)};
function broad(x,z,k){return .67*noise(x,z,k)+.24*noise(x*2.08+13,z*2.08-29,k^443)+.09*noise(x*4.3-7,z*4.3+31,k^48342)}
function peak(x,z,sx,sz,rx,rz,height,tilt=0){const u=(x-sx+(z-sz)*tilt)/rx,v=(z-sz)/rz;
 // Convex mountain buttresses with planar spurs; not hemispheres.
 const d=.63*sqrt(u*u+v*v)+.37*Math.max(abs(u)+.24*abs(v),abs(v)+.15*abs(u));return height*Math.pow(Math.max(0,1-d),1.06)}
function sceneWeight(x,z){return 1-smooth(71,122,Math.max(abs(x)*.94,abs(z+15)*.98))}
function waterfallX(z,k){return 13+(z+34)*.10+1.25*Math.sin((z+34)*.15)+.85*noise(z*.105,2,k^144)}
function column(x,z,k){
 const n=broad(x*.036,z*.036,k^27213),micro=noise(x*.105,z*.105,k^446), 
       cont=broad(x*.0021+8,z*.0021-41,k^0x1308),hum=broad(x*.0061-18,z*.0061+31,k^0x1708),temp=broad(x*.0041+313,z*.0041-93,k^0xe280),
       ridge=noise(x*.009+82,z*.009-17,k^458), lf=noise(x*.024+19,z*.024,k^12901);
 let h=40+14*cont+5*n+3*lf, water=S,kind='meadow', cliff=0, fall=false;
 const ocean=smooth(.08,.51,-cont),mass=smooth(.14,.68,ridge+.17*cont),desert=smooth(.06,.43,temp-hum*.28),cold=smooth(.17,.61,-temp+.21*mass);
 h+=mass*(45+17*(1-abs(lf)))-ocean*25;
 const river=abs(noise(x*.0054+21,z*.0054-78,k^16456)+.1*n);
 const ravine=1-smooth(.022,.11,river);
 const landRiver=ravine*smooth(-.23,.04,cont)*(1-.83*mass);h=mix(h,S-2.8+1.15*n,landRiver);
 // Lakes follow the same sea surface as the outlets; coastlines therefore join continuously.
 const outerH=h;
 let scenic=sceneWeight(x,z),rho=10,snowLine=81-41*cold+5*n,localCliff=0;
 if(scenic>0){
   const u=(x+.5+1.6*micro)/33,v=(z+11+1.9*n)/24.5;rho=sqrt(u*u+v*v);
   let basin=25+10.0*Math.pow(Math.min(1.7,rho),1.72)+2.1*n+1.25*micro;
   const bench=smooth(.2,1.3,(z-5)/10)*Math.exp(-((x-1)*(x-1))/550)*4.8;
   basin+=bench;
   let ground=mix(basin,44.5+3*n+1.8*micro,smooth(1.22,1.61,rho));
   // Edge is a broken cirque: separated ridgelines read at different distances.
   const wx=x+2.2*noise(x*.05,z*.05,k^473),wz=z+1.8*micro;
   const shoulder=Math.max(peak(wx,wz,-25,-57,32,31,42,.35),peak(wx,wz,-51,-48,29,30,30,-.18),
                             peak(wx,wz,2,-79,38,43,35,.28),peak(wx,wz,34,-66,40,30,38,-.24),
                             peak(wx,wz,57,-31,29,29,27,-.23),peak(wx,wz,-62,-6,26,34,30,.19),
                             peak(wx,wz,0,-103,51,39,43));
   ground+=shoulder*(.92+.19*(1-abs(lf)))+Math.min(1,shoulder*.09)*(2.2*n+1.7*micro);
   const cx=waterfallX(z,k),d=abs(x-cx);
   const bluff=smooth(-29.5,-36.4,z)*smooth(9,4,d)*(1-smooth(15,26,-z-39));
   ground=mix(ground,48.5+1.35*micro,bluff);
   if(z<-26&&z>-68){
     const inlet=smooth(-66,-58,z),w=smooth(2.35,.85,d)*inlet;
     // A fluted ravine carries the stream from the alpine shelf onto the lip.
     const stream=49+Math.max(0,floor((-z-43)/7));
     let riverbed=stream-2;
     if(z>-35)riverbed=mix(S-2,stream-2,smooth(-31.9,-35.3,z)); 
     ground=mix(ground,riverbed,w);
     if(d<1.38 && z<=-31 && inlet>.55){water=stream-1;fall=true;}
   }
   h=mix(outerH,ground,scenic);
   snowLine=mix(snowLine,63+4*n-1.6*micro,scenic);
   localCliff=smooth(8,19,shoulder)*(.5+.5*micro);
   if(fall&&scenic<.99){water=S;fall=false}
 }
 h=clamp(4,119,floor(h)); if(h>=water)water=-1;
 const inScenic=scenic>.57;
 const isDesert=!inScenic&&desert>.58&&cold<.32, frosty=h>snowLine||(!inScenic&&cold>.74&&h>S+1); 
 const forest=inScenic?mix(.8,.3,smooth(50,65,h)):(.45+hum*.87+ridge*.10);
 if(water>=0)kind=fall?'waterfall':(!inScenic&&ocean>.40?'ocean':(!inScenic&&landRiver>.48?'river':'lake'));
 else if(frosty)kind='snow';else if(isDesert)kind='desert';else if(h>(inScenic?57:67)||mass>.64&&!inScenic)kind='mountain';else if(forest>.57)kind='forest';
 if(fall)kind='waterfall';
 let surface=1;
 if(water>=0){surface=h>S-4?(noise(x*.24,z*.24,k^263)>.12?15:4):(hum>0?3:15)}
 else if(frosty)surface=8;
 else if(isDesert||h<=S+1&&n<.45)surface=4;
 else if((h>snowLine-8||localCliff>.54)&&micro>-.32||kind==='mountain'&&n>.02||fall)surface=3;
 else if(h<=S+4 && micro>.48)surface=15;
 else if(forest>.60&&hum+.34*micro>.33)surface=16;
 cliff=localCliff;
 return {height:h,water,biome:kind,surface,forest,cold,scenic,snow:frosty,cliff};
}
export function sampleColumn(x,z,seed=DEFAULT_SEED){return column(floor(x),floor(z),seedInt(seed))}
export function sampleSurface(x,z,seed=DEFAULT_SEED){return sampleColumn(x,z,seed).height}
export function getSpawn(seed=DEFAULT_SEED){return [.5,sampleSurface(0,15,seed)+1.002,15.5]}
export function getSpawnCamera(){return {yaw:0,pitch:.035}}
function circles(x,z,cx,cz,rx,rz){const u=(x-cx)/rx,v=(z-cz)/rz;return u*u+v*v}
function carveIntervals(x,z,k,h,water){
 // Tube centre lines wander on two independent, folded horizontal contours.
 // Cutting a vertical interval per tube avoids a 3D noise evaluation per voxel.
 let a1=-7,b1=-8,a2=-7,b2=-8,a3=-7,b3=-8;
 let t=noise(x*.026,z*.026,k^0x16a8)+.22*noise(x*.057,z*.057,k^0xa3f8);
 let d=abs(t)/.184;
 if(d<1){const cy=17+9*noise(x*.024,z*.024,k^0x2451),r=(2.0+2.25*(noise(x*.042,z*.042,k^0xd625)+1))*sqrt(1-d*d);a1=Math.max(3,Math.ceil(cy-r));b1=Math.min(h-3,floor(cy+r))}
 t=noise(x*.021+18,z*.021+12,k^0x51b9)+.23*noise(x*.044,z*.044,k^0x813);
 d=abs(t)/.21;
 if(d<1){const cy=29.2+10*noise(x*.021,z*.021,k^0x7d09),r=(3+1.9*(noise(x*.035-9,z*.035+12,k^0x8647)+1))*sqrt(1-d*d);a2=Math.max(4,Math.ceil(cy-r));b2=Math.min(water>=0?h-3:h,floor(cy+r))}
 // Walk-in talus grotto on the western slope. Ceiling naturally breaks at the downhill mouth.
 if(x>=-66&&x<-23&&z>-7&&z<15) {
   const zz=4.5+1.8*Math.sin((x+32)*.17), dd=abs(z-zz)/3.45;
   const longitudinal=smooth(-65,-57,x)*smooth(-21,-28,x);
   if(dd<1&&longitudinal>.1){const cy=37.5+(-x-29)*.066,r=(3.4+.62*Math.sin(x*.31))*sqrt(1-dd*dd)*longitudinal;a3=Math.max(5,Math.ceil(cy-r));b3=Math.min(water>=0?h-2:h,floor(cy+r))}
 }
 return [a1,b1,a2,b2,a3,b3];
}
const openGround=s=>s===1||s===16||s===8;
function generate(x0,z0,k){
 const a=new Uint8Array(N*N*H),cols=new Array(256);
 for(let lz=0;lz<N;lz++)for(let lx=0;lx<N;lx++){
  const x=x0+lx,z=z0+lz,i=lx+lz*N,c=column(x,z,k);cols[i]=c;
  const h=c.height,w=c.water,sp=c.surface,cut=carveIntervals(x,z,k,h,w);
  const shore=sp===4||sp===15,soil=2+Math.floor(hash(x,z,k^22455)*2);
  const oreArea=noise(x*.086,z*.086,k^0x561e),copperArea=noise(x*.075,z*.075,k^0x42ae);
  a[i]=14;
  for(let y=1;y<=h;y++){
   if(y>=cut[0]&&y<=cut[1]||y>=cut[2]&&y<=cut[3]||y>=cut[4]&&y<=cut[5])continue;
   let id=y===h?sp:y>h-soil?(shore?sp:sp===3||sp===8&&h>63?3:2):3;
   if(id===3 && y<h-3){
    const t=((x*3+z*2+y*5+Math.floor(x/4)*3)&31);
    if(oreArea>.29&&t<3&&y<53)id=9;
    if(copperArea>.38&&t>=15&&t<=18&&y>5&&y<47)id=10;
    if((y===cut[1]+1||y===cut[3]+1||y===cut[5]+1)&&y<37&&hash(x,z,k^0xafe1)>.964)id=11;
   }
   a[i+y*256]=id;
  }
  for(let y=h+1;y<=w;y++)a[i+y*256]=(!c.scenic&&c.cold>.78&&y===w&&c.biome!=='waterfall')?17:5;
  if(h+1<H&&w<0&&openGround(sp)&&sp!==8&&a[i+h*256]!==0){
    const s=hash(x,z,k^0xc88b), bloom=noise(x*.10,z*.10,k^14268);
    if(s>.985&&bloom>-.2)a[i+(h+1)*256]=18;
    else if(s>.925&&bloom>-.29)a[i+(h+1)*256]=19;
  }
 }
 function paint(x,y,z,id){
  const lx=x-x0,lz=z-z0;if(lx<0||lx>=16||lz<0||lz>=16||y<0||y>=H)return;
  const i=lx+16*lz+256*y,old=a[i];if(old===0||old===18||old===19||old===7&&id===6)a[i]=id;
 }
 // Neighbouring anchors are considered even for a chunk generated in isolation.
 const step=6;
 for(let gz=floor((z0-5)/step);gz<=floor((z0+20)/step);gz++)for(let gx=floor((x0-5)/step);gx<=floor((x0+20)/step);gx++){
   const group=hash(gx,gz,k^0x52bf), jx=floor(hash(gx,gz,k^0x186c)*4),jz=floor(hash(gx,gz,k^0xb7d4)*4),
         x=gx*step+1+jx,z=gz*step+1+jz;
   if(x<x0-4||x>x0+19||z<z0-4||z>z0+19)continue;
   const dx=x-x0,dz=z-z0,c=dx>=0&&dx<16&&dz>=0&&dz<16?cols[dx+16*dz]:column(x,z,k);
   if(c.water>=0||!openGround(c.surface)||c.height>78||abs(x)<6&&z>6&&z<24||c.biome==='snow'&&c.height>66)continue;
   // Break up grids with continuous groves and occasional loners at their edges.
   const grove=noise(x*.038,z*.038,k^0xb6cf),chance=clamp(.05,.87,c.forest*.88+grove*.24-(c.cold>.7?.08:0));
   if(group>=chance)continue;
   if(circles(x,z,0,9,10,14)<1||circles(x,z,12,-31,5,6)<1)continue;
   const cuts=carveIntervals(x,z,k,c.height,-1); if(cuts[3]>=c.height||cuts[5]>=c.height)continue;
   const treeType=hash(gx,gz,k^0xbb23),pine=c.scenic>.56?(treeType<.88):c.biome==='snow'||treeType<.45+c.cold*.35,
         root=c.height+1,v=hash(gx,gz,k^0x192a), height=pine?7+floor(v*7):5+floor(v*4);
   for(let j=0;j<height;j++)paint(x,root+j,z,6);
   if(pine){
    // Irregular whorls rather than identical stacked cones. Lopsided individual boughs.
    const bottom=2+floor(hash(gx,gz,k^0x724a)*2),top=height+1;
    for(let j=bottom;j<=top;j++){
     const frac=(top-j)/(top-bottom),whorl=((j-bottom)%3===1?.60:(j-bottom)%3===2?.79:1);
     let rr=(.56+2.7*frac)*whorl;
     for(let oz=-3;oz<=3;oz++)for(let ox=-3;ox<=3;ox++){
      const dist=sqrt(ox*ox+oz*oz),rnd=hash(x+ox+j*5,z+oz-j*7,k);
      if(dist<=rr+(rnd-.48)*.87){paint(x+ox,root+j,z+oz,7);if(c.snow&&rr>1.3&&j%3===0&&rnd>.70)paint(x+ox,root+j+1,z+oz,8)}
     }
    }
   }else{
    for(let j=-3;j<=2;j++){
      const rr=j<-2?1.7:j>1?1.55:j===1?2.45:3.1;
      for(let oz=-3;oz<=3;oz++)for(let ox=-3;ox<=3;ox++){
        const d=ox*ox+oz*oz;if(d<(rr+hash(x+ox+j,z+oz,k)*.65)**2)paint(x+ox,root+height+j,z+oz,7)
      }
    }
   }
 }
 // Keep the entry collision volume clear even when neighbouring crowns project into it.
 if(x0<=0&&x0+15>=0&&z0<=15&&z0+15>=15){
   const i=(0-x0)+(15-z0)*16,h=cols[i].height;
   a[i+h*256]=cols[i].surface;
   for(let y=h+1;y<=h+3;y++)a[i+y*256]=0;
 }
 return a;
}
export function generateChunk(cx,cz,seed=DEFAULT_SEED){return generate(Math.trunc(cx)*N,Math.trunc(cz)*N,seedInt(seed))}
export const getSpawnView=()=>({yaw:0,pitch:.035,fov:66});
export const getBiome=(x,z,seed=DEFAULT_SEED)=>sampleColumn(x,z,seed).biome;

// Independent 16 × height × 16 extraction at ANY integer origin. Useful for seam
// regression tests and baking world-space tiles without relying on aligned chunks.
export const generateRegion16=(x0,z0,seed=DEFAULT_SEED)=>generate(Math.floor(x0),Math.floor(z0),seedInt(seed));
