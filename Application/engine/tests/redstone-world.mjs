import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {unzipSync} from 'fflate';
import {extractChunksFromLevelDbFiles} from '../src/leveldb/bedrockLevelDbReader.js';
import {sectionBlocks,sectionBlockAt} from '../src/leveldb/subChunkDecoder.js';
import {ChunkRepository} from '../src/terrain/chunkRepository.js';
import {getBlockModel} from '../src/renderer/blockModels.js';
import {pistonFacing} from '../src/renderer/redstoneModels.js';
import {createMeshDataJob} from '../src/renderer/meshBuilder.js';
const files=unzipSync(new Uint8Array(await readFile(process.argv[2]))),chunks=await extractChunksFromLevelDbFiles(files,null,{compact:true,requireManifest:true});
const repository=new ChunkRepository({chunks:Object.fromEntries(chunks)}),report={columns:chunks.size,pistons:0,extended:0,extendedHeadsMatched:0,modelsChecked:0,warnings:[]};
const vectors={north:[0,0,-1],south:[0,0,1],east:[1,0,0],west:[-1,0,0],up:[0,1,0],down:[0,-1,0]};
for(const [key,column]of chunks){
  if(column.visualWarning)report.warnings.push({key,message:column.visualWarning});
  for(const [position,visual]of Object.entries(column.visuals||{})){
    if(!visual.piston)continue;
    report.pistons++;const [x,y,z]=position.split(',').map(Number);await repository.section(key,Math.floor(y/16));const block=repository.blockAt(x,y,z);
    assert.ok(block?.id==='minecraft:piston'||block?.id==='minecraft:sticky_piston');assert.equal(block.visual.piston.progress,visual.piston.progress);
    if(visual.piston.progress===1){report.extended++;const [dx,dy,dz]=vectors[pistonFacing(block.states)];await repository.section(`${Math.floor((x+dx)/16)},${Math.floor((z+dz)/16)}`,Math.floor((y+dy)/16));const head=repository.blockAt(x+dx,y+dy,z+dz);assert.ok(head?.id.includes('piston_arm_collision'),position);assert.equal(pistonFacing(head.states),pistonFacing(block.states));report.extendedHeadsMatched++;}
  }
  for(const raw of column.subChunks){
    const [cx,cz]=key.split(',').map(Number),section=await repository.section(key,raw.y);
    if(!section.layers.some(l=>l.palette.some(p=>/redstone_wire|lever|repeater|comparator|piston|observer|redstone_torch/.test(p.id))))continue;
    const context=await repository.context(cx,cz,raw.y),known=new Map(context.map(c=>[`${c.cx},${c.cz},${c.section.y}`,c.section]));
    const neighbor=(x,y,z)=>{const cx=Math.floor(x/16),cz=Math.floor(z/16),s=known.get(`${cx},${cz},${Math.floor(y/16)}`);return s?sectionBlockAt(s,cx,cz,x,y,z):null;};
    const blocks=Array.from(sectionBlocks(section,cx,cz)).filter(b=>/redstone_wire|lever|repeater|comparator|piston|observer|redstone_torch/.test(b.id));
    for(const block of blocks){const before=JSON.stringify(block),model=getBlockModel(block,neighbor);assert.ok(model.parts.length);assert.equal(JSON.stringify(block),before);report.modelsChecked++;}
    const job=createMeshDataJob(blocks,neighbor);let step;do{step=job.next();}while(!step.done);
    for(const group of step.value.groups){assert.ok(group.positions.every(Number.isFinite));assert.ok(group.normals.every(Number.isFinite));assert.ok(group.uvs.every(Number.isFinite));}
  }
}
assert.deepEqual(report.warnings,[]);assert.ok(report.modelsChecked>0);console.log(JSON.stringify({passed:true,...report}));
