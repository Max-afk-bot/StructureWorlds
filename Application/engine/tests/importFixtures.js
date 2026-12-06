import {zipSync,strToU8} from 'fflate';
import {TAG,LittleEndianNbtWriter} from '../src/nbt/littleEndianNbt.js';

export function uniformSection(y=0,id='minecraft:stone') {
  const writer=new LittleEndianNbtWriter();
  writer.writeRootCompound('',{name:{type:TAG.STRING,value:id},states:{type:TAG.COMPOUND,value:{}}});
  return Uint8Array.from([9,1,y&255,0,...writer.getBytes()]);
}

export function worldEntries(sections=[{y:0,bytes:uniformSection()}]) {
  const writer=new LittleEndianNbtWriter();writer.writeRootCompound('',{LevelName:{type:TAG.STRING,value:'Import fixture'}});
  const payload=writer.getBytes(),level=new Uint8Array(payload.length+8);
  new DataView(level.buffer).setUint32(0,10,true);new DataView(level.buffer).setUint32(4,payload.length,true);level.set(payload,8);
  const parts=[];
  for(const section of sections){
    const key=new Uint8Array(10);key[8]=47;key[9]=section.y&255;
    const length=[];let n=section.bytes.length;do{length.push((n&127)|(n>127?128:0));n>>>=7;}while(n);
    parts.push(...[1,10,...key,...length,...section.bytes]);
  }
  const batch=new Uint8Array(12+parts.length);new DataView(batch.buffer).setBigUint64(0,1n,true);new DataView(batch.buffer).setUint32(8,sections.length,true);batch.set(parts,12);
  const log=new Uint8Array(batch.length+7);new DataView(log.buffer).setUint16(4,batch.length,true);log[6]=1;log.set(batch,7);
  return {'level.dat':level,'levelname.txt':strToU8('Import fixture'),'db/000001.log':log};
}

export const worldArchive=sections=>zipSync(worldEntries(sections));
export function folderFiles(entries=worldEntries()) {
  return Object.entries(entries).map(([path,bytes])=>{
    const file=new File([bytes],path.split('/').pop());Object.defineProperty(file,'webkitRelativePath',{value:'fixture/'+path});return file;
  });
}
