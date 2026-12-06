import {LittleEndianNbtReader} from '../nbt/littleEndianNbt.js';
import {isAir,normalizeBlockId} from '../renderer/blockIdentity.js';

export class ChunkDecodeError extends Error {
  constructor(message){super(message);this.name='ChunkDecodeError';}
}

// Compact decoded sections retain palette entries once instead of 4096 block objects.
export function decodeSection(bytes,sectionY){
  if(!(bytes instanceof Uint8Array)||bytes.length<2)throw new ChunkDecodeError('Truncated saved section header.');
  const version=bytes[0];
  if(version!==8&&version!==9)throw new ChunkDecodeError(`Unsupported saved section version ${version}. Open and save this world in the supported Minecraft version, then import it again.`);
  const count=bytes[1];let offset=2;
  if(version===9){if(bytes.length<3)throw new ChunkDecodeError('Truncated saved section position.');const storedY=(bytes[2]<<24)>>24;if(storedY!==sectionY)throw new ChunkDecodeError('Saved section position does not match its database key.');offset++;}
  if(count>2)throw new ChunkDecodeError('Unsupported number of saved block layers.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),layers=[];
  const paletteEntry=()=>{
    const reader=new LittleEndianNbtReader(bytes.subarray(offset),{strict:true});
    const {payload}=reader.readRootCompound();offset+=reader.offset;
    const name=payload.name??payload.Name;
    if(typeof name!=='string'||!name.trim())throw new ChunkDecodeError('Saved palette entry has no block identifier.');
    return {id:normalizeBlockId(name),states:payload.states??payload.States??{},stateTypes:payload.states?.__nbtTypes??payload.States?.__nbtTypes??{},version:payload.version};
  };
  try{
    for(let layer=0;layer<count;layer++){
      if(offset>=bytes.length)throw new ChunkDecodeError('Truncated saved block layer.');
      const header=bytes[offset++],bits=header>>1;
      if(header&1)throw new ChunkDecodeError('Runtime-only block palettes cannot be safely decoded from this save.');
      if(![0,1,2,3,4,5,6,8,16].includes(bits))throw new ChunkDecodeError('Invalid saved palette bit width.');
      if(bits===0){
        // Both persistent uniform encodings occur in supported saves: NBT directly or a count of one.
        if(offset+5<=bytes.length&&view.getInt32(offset,true)===1&&bytes[offset+4]===10)offset+=4;
        layers.push({palette:[paletteEntry()],indices:null});continue;
      }
      const perWord=Math.floor(32/bits),wordCount=Math.ceil(4096/perWord),wordOffset=offset;
      offset+=wordCount*4;
      if(offset+4>bytes.length)throw new ChunkDecodeError('Truncated saved block indices.');
      const size=view.getInt32(offset,true);offset+=4;
      if(size<1||size>4096)throw new ChunkDecodeError('Invalid saved palette size.');
      const palette=[];for(let i=0;i<size;i++)palette.push(paletteEntry());
      const indices=new Uint16Array(4096),mask=(1<<bits)-1;
      for(let i=0;i<4096;i++){
        const index=(view.getUint32(wordOffset+Math.floor(i/perWord)*4,true)>>>((i%perWord)*bits))&mask;
        if(index>=palette.length)throw new ChunkDecodeError('Saved block references a missing palette entry.');indices[i]=index;
      }
      layers.push({palette,indices});
    }
  }catch(error){throw error instanceof ChunkDecodeError?error:new ChunkDecodeError('Invalid saved section: '+error.message);}
  const byteLength=layers.reduce((n,layer)=>n+(layer.indices?.byteLength||0)+layer.palette.reduce((s,p)=>s+96+p.id.length*2+JSON.stringify(p.states).length*2,0),128);
  return {y:sectionY,version,layers,byteLength};
}

export function sectionBlockAt(section,cx,cz,x,y,z,layerIndex=null){
  const index=((x&15)<<8)|((z&15)<<4)|(y&15);
  const layers=layerIndex===null?section.layers.map((_,i)=>i):[layerIndex];
  let fluid=null;
  for(const layer of layers){
    const storage=section.layers[layer];if(!storage)continue;
    const entry=storage.palette[storage.indices?storage.indices[index]:0];
    if(isAir(entry.id))continue;
    const block={...entry,x:cx*16+(x&15),y:section.y*16+(y&15),z:cz*16+(z&15),layer};
    if(!layer&&section.visuals?.[index])block.visual=section.visuals[index];
    if(layerIndex!==null||!/^(minecraft:)(flowing_)?(water|lava)$/.test(entry.id))return block;
    fluid=block;
  }
  return fluid;
}

export function* sectionBlocks(section,cx,cz,bounds=null){
  for(let layer=0;layer<section.layers.length;layer++){
    const storage=section.layers[layer];
    if(storage.palette.length===1&&isAir(storage.palette[0].id))continue;
    for(let i=0;i<4096;i++){
      const entry=storage.palette[storage.indices?storage.indices[i]:0];if(isAir(entry.id))continue;
      const x=cx*16+(i>>8),y=section.y*16+(i&15),z=cz*16+((i>>4)&15);
      if(bounds&&(x<bounds.minX||x>=bounds.minX+bounds.sizeX||y<bounds.minY||y>=bounds.minY+bounds.sizeY||z<bounds.minZ||z>=bounds.minZ+bounds.sizeZ))continue;
      const block={...entry,x,y,z,layer};if(!layer&&section.visuals?.[i])block.visual=section.visuals[i];
      yield block;
    }
  }
}
