import {decodeSection,sectionBlockAt,sectionBlocks} from '../leveldb/subChunkDecoder.js';
import {extractChunksFromLevelDbFiles} from '../leveldb/bedrockLevelDbReader.js';
import {createMeshDataJob} from '../renderer/meshBuilder.js';
export function createSectionMeshTask(payload){
  const {cx,cz,y,context,options}=payload,index=new Map(context.map(item=>[`${item.cx},${item.cz},${item.section.y}`,item.section]));
  const section=index.get(`${cx},${cz},${y}`);if(!section)throw new Error('Missing section for meshing.');
  const neighbor=(x,y,z)=>{const nx=Math.floor(x/16),nz=Math.floor(z/16),section=index.get(`${nx},${nz},${Math.floor(y/16)}`);return section?sectionBlockAt(section,nx,nz,x,y,z):null;};
  return createMeshDataJob(Array.from(sectionBlocks(section,cx,cz)),neighbor,options);
}
function checkReadableTerrain(chunks){
  let unreadable=false;
  // One readable section is enough to import; remaining sections stay on demand.
  for(const column of chunks.values())for(const sub of column.subChunks||[]){
    try{
      decodeSection(sub.bytes,sub.y);
      return unreadable?['Some saved sections could not be read. Other saved areas are still available.']:[];
    }catch{unreadable=true;}
  }
  throw new Error('No readable saved Overworld terrain was found. Try a complete world folder or a fresh .mcworld backup.');
}
export function runWorldTask(type,payload,onProgress){
  if(type==='decode')return decodeSection(payload.bytes,payload.y);
  if(type==='import')return extractChunksFromLevelDbFiles(payload.files,onProgress,{compact:true,requireManifest:true}).then(chunks=>({chunks:Object.fromEntries(chunks),playerPos:chunks.playerPos,importWarnings:checkReadableTerrain(chunks)}));
  if(type!=='mesh')throw new Error('Unknown terrain task.');
  const job=createSectionMeshTask(payload);let step;do{step=job.next();}while(!step.done);return step.value;
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=async({data:{id,type,payload}})=>{
    try{const result=await runWorldTask(type,payload,progress=>self.postMessage({id,progress})),transfers=[];
      if(type==='mesh'){for(const group of result.groups)for(const value of Object.values(group))if(ArrayBuffer.isView(value))transfers.push(value.buffer);}
      else if(type==='decode'){for(const layer of result.layers)if(layer.indices)transfers.push(layer.indices.buffer);}
      else if(type==='import'){for(const column of Object.values(result.chunks))for(const sub of column.subChunks)transfers.push(sub.bytes.buffer);}
      self.postMessage({id,result},transfers);
    }catch(error){self.postMessage({id,error:error.message});}
  };
}
