import {generateChunk} from './world.mjs';
self.onmessage=({data})=>{
 const {cx,cz,seed,job}=data;
 try{
  const voxels=generateChunk(cx,cz,seed);
  self.postMessage({cx,cz,seed,job,voxels},[voxels.buffer]);
 }catch(error){self.postMessage({cx,cz,seed,job,error:String(error)})}
};
