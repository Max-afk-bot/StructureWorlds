import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {unzipSync} from 'fflate';
import {extractChunksFromLevelDbFiles} from '../src/leveldb/bedrockLevelDbReader.js';
import {ChunkRepository} from '../src/terrain/chunkRepository.js';
import {sectionBlockAt} from '../src/leveldb/subChunkDecoder.js';
import {getBlockModel} from '../src/renderer/blockModels.js';
import {getOriginalAppearance} from '../src/renderer/textures/blockAppearance.js';
const files=unzipSync(new Uint8Array(await readFile(process.argv[2]))),chunks=await extractChunksFromLevelDbFiles(files,null,{compact:true,requireManifest:true}),repo=new ChunkRepository({chunks:Object.fromEntries(chunks)});
const report={columns:chunks.size,pistons:0,beds:0,pairedChests:0,singleChests:0,joinedChests:0,bedColours:[],warnings:[]},colours=new Set();
for(const [key,column]of chunks){
  if(column.visualWarning)report.warnings.push({key,message:column.visualWarning});
  for(const [position,visual]of Object.entries(column.visuals||{})){
    if(visual.piston){report.pistons++;continue;}
    const [x,y,z]=position.split(',').map(Number),cx=Math.floor(x/16),cz=Math.floor(z/16),context=await repo.context(cx,cz,Math.floor(y/16)),index=new Map(context.map(c=>[`${c.cx},${c.cz},${c.section.y}`,c.section]));
    const at=(x,y,z)=>{const xx=Math.floor(x/16),zz=Math.floor(z/16),section=index.get(`${xx},${zz},${Math.floor(y/16)}`);return section?sectionBlockAt(section,xx,zz,x,y,z):null;},block=at(x,y,z);
    assert.ok(block,position);
    if(visual.bed){report.beds++;colours.add(visual.bed.color);assert.ok(block.id.endsWith('bed'));assert.equal(getOriginalAppearance(block).coverage,'authored');}
    if(visual.chest){assert.ok(block.id.includes('chest'));const model=getBlockModel(block,at),joined=model.parts[0].box[0]===0||model.parts[0].box[3]===1;
      if(visual.chest.paired){report.pairedChests++;if(at(visual.chest.pairX,y,visual.chest.pairZ)){assert.ok(joined,position);report.joinedChests++;}}
      else{report.singleChests++;assert.equal(joined,false,position);}
    }
  }
}
report.bedColours=[...colours];assert.deepEqual(report.warnings,[]);console.log(JSON.stringify({passed:true,...report}));
