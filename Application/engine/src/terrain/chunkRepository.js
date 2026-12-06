import {getWorldChunk} from '../storage/worldStorage.js';
import {decodeSection,sectionBlockAt,sectionBlocks} from '../leveldb/subChunkDecoder.js';

export function assertReadBounds(bounds){
  for(const name of ['minX','minY','minZ','sizeX','sizeY','sizeZ'])if(!Number.isSafeInteger(bounds?.[name]))throw new Error('Selection coordinates and sizes must be finite whole numbers.');
  if(bounds.sizeX<1||bounds.sizeY<1||bounds.sizeZ<1||bounds.sizeX*bounds.sizeY*bounds.sizeZ>2*1024*1024)throw new Error('Selection is too large to read safely.');
}

// A byte budget, rather than a block count, bounds palettes and packed indices alike.
export class ByteCache {
  constructor(limit){this.limit=limit;this.bytes=0;this.entries=new Map();}
  get(key){const entry=this.entries.get(key);if(!entry)return;this.entries.delete(key);this.entries.set(key,entry);return entry.value;}
  set(key,value,bytes){this.delete(key);if(bytes>this.limit)return value;this.entries.set(key,{value,bytes});this.bytes+=bytes;while(this.bytes>this.limit)this.delete(this.entries.keys().next().value);return value;}
  delete(key){const entry=this.entries.get(key);if(entry){this.bytes-=entry.bytes;this.entries.delete(key);}}
  clear(){this.entries.clear();this.bytes=0;}
}
export class ChunkRepository {
  constructor(world,{decode=async(bytes,y)=>decodeSection(bytes,y),rawBudget=8*1024*1024,decodedBudget=16*1024*1024}={}){
    this.world=world;this.decode=decode;this.raw=new ByteCache(rawBudget);this.sections=new ByteCache(decodedBudget);this.pending=new Map();this.errors=new Map();this.warnings=new Map();this.reportedVisualWarnings=new Set();
    this.index=world.chunkIndex||Object.fromEntries([...(world.chunks instanceof Map?world.chunks.entries():Object.entries(world.chunks||{}))].map(([key,column])=>[key,column.subChunks?column.subChunks.map(s=>s.y):[...new Set(column.map(b=>Math.floor(b.y/16)))]]));
    this.keys=new Set(Object.keys(this.index));this.closed=false;
  }
  close(){this.closed=true;this.raw.clear();this.sections.clear();this.pending.clear();this.warnings.clear();this.reportedVisualWarnings.clear();}
  async column(key){
    const local=this.world.chunks instanceof Map?this.world.chunks.get(key):this.world.chunks?.[key];if(local)return local;
    const cached=this.raw.get(key);if(cached)return cached;
    const value=await getWorldChunk(this.world.chunkStoreId,key);
    if(!value)throw new Error(`Saved chunk ${key} is missing from storage. Re-import the complete world.`);
    if(!this.closed)this.raw.set(key,value,value.subChunks?value.subChunks.reduce((n,s)=>n+s.bytes.byteLength+64,128)+JSON.stringify(value.visuals||{}).length*2:value.length*192);
    return value;
  }
  async section(key,y){
    if(this.closed)throw new Error('World loading cancelled.');
    if(!this.keys.has(key)||!this.index[key].includes(y))return null;
    const cacheKey=`${key},${y}`,cached=this.sections.get(cacheKey);if(cached)return cached;
    if(this.errors.has(cacheKey))throw this.errors.get(cacheKey);
    if(this.pending.has(cacheKey))return this.pending.get(cacheKey);
    const task=(async()=>{
      try{
        const column=await this.column(key);let section;
        if(column.subChunks){
          const raw=column.subChunks.find(s=>s.y===y);if(!raw)throw new Error('Section is indexed but missing from storage.');
          section=await this.decode(raw.bytes,y);
          if(column.visualWarning&&!this.reportedVisualWarnings.has(key)){this.warnings.set(key,column.visualWarning);this.reportedVisualWarnings.add(key);}
          const visuals={};
          for(const [position,visual]of Object.entries(column.visuals||{})){
            const [x,vy,z]=position.split(',').map(Number);if(Math.floor(vy/16)===y)visuals[((x&15)<<8)|((z&15)<<4)|(vy&15)]=visual;
          }
          section.visuals=visuals;section.byteLength+=JSON.stringify(visuals).length*2;
        }else{
          // Synthetic previews and older expanded imports use the same compact query interface.
          const paletteIndex=new Map(),layers=[],visuals={};
          for(const b of column){if(Math.floor(b.y/16)!==y)continue;const layer=b.layer||0;if(layer>1)throw new Error('Invalid block layer.');
            while(layers.length<=layer)layers.push({palette:[{id:'minecraft:air',states:{}}],indices:new Uint16Array(4096)});
            const storage=layers[layer],id=JSON.stringify([layer,b.id,b.states,b.stateTypes,b.version]);
            let index=paletteIndex.get(id);if(index===undefined){index=storage.palette.length;storage.palette.push({id:b.id,states:b.states||{},stateTypes:b.stateTypes,version:b.version});paletteIndex.set(id,index);}
            const position=((b.x&15)<<8)|((b.z&15)<<4)|(b.y&15);storage.indices[position]=index;
            if(b.visual&&!layer)visuals[position]=b.visual;
          }
          section={y,layers,visuals,byteLength:layers.reduce((n,l)=>n+l.indices.byteLength+l.palette.length*192,128)+JSON.stringify(visuals).length*2};
        }
        if(!this.closed)this.sections.set(cacheKey,section,section.byteLength);return section;
      }catch(error){const wrapped=new Error(`Cannot read chunk ${key}, section ${y}: ${error.message}`);if(!this.closed)this.errors.set(cacheKey,wrapped);throw wrapped;}
      finally{this.pending.delete(cacheKey);}
    })();this.pending.set(cacheKey,task);return task;
  }
  blockAt(x,y,z){
    const cx=Math.floor(x/16),cz=Math.floor(z/16),sy=Math.floor(y/16),section=this.sections.get(`${cx},${cz},${sy}`);
    return section?sectionBlockAt(section,cx,cz,x,y,z):null;
  }
  async context(cx,cz,y){
    const sections=[];
    // Include a one-block halo for boundary faces, connected models and corner shading.
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++){
      const key=`${cx+dx},${cz+dz}`,sy=y+dy;
      if(!this.index[key]?.includes(sy))continue;
      try{const section=await this.section(key,sy);if(section)sections.push({cx:cx+dx,cz:cz+dz,section});}
      catch(error){if(!dx&&!dz&&!dy)throw error;}
    }
    return sections;
  }
  async blocksInBox(bounds,{requireComplete=false,isCancelled=()=>false,onBlock=null}={}){
    assertReadBounds(bounds);const result=[];
    for(let cx=Math.floor(bounds.minX/16);cx<=Math.floor((bounds.minX+bounds.sizeX-1)/16);cx++)for(let cz=Math.floor(bounds.minZ/16);cz<=Math.floor((bounds.minZ+bounds.sizeZ-1)/16);cz++){
      if(this.closed||isCancelled())throw new Error('Selection changed.');
      const key=`${cx},${cz}`;
      if(!this.keys.has(key)){if(requireComplete)throw new Error(`Selected chunk ${key} was not saved by Minecraft. Choose a saved area.`);continue;}
      for(const y of this.index[key]){
        if(y*16>=bounds.minY+bounds.sizeY||(y+1)*16<=bounds.minY)continue;
        const section=await this.section(key,y);if(this.closed||isCancelled())throw new Error('Selection changed.');
        for(const block of sectionBlocks(section,cx,cz,bounds)){if(onBlock)onBlock(block);else result.push(block);}
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      // Let input and progress UI run even when every section was already cached.
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return result;
  }
}
