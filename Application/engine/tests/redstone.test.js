import test from 'node:test';
import assert from 'node:assert/strict';
import {getBlockModel,blockShape,blockFacing,facingAngle,isFullOpaque} from '../src/renderer/blockModels.js';
import {dustConnections,pistonFacing} from '../src/renderer/redstoneModels.js';
import {getOriginalAppearance} from '../src/renderer/textures/blockAppearance.js';
import {drawPixelTile} from '../src/renderer/textures/pixelArt.js';
import {createMeshDataJob} from '../src/renderer/meshBuilder.js';
import {ChunkRepository} from '../src/terrain/chunkRepository.js';
import {sectionBlockAt} from '../src/leveldb/subChunkDecoder.js';
import {runWorldTask} from '../src/terrain/worldWorker.js';
import {buildMcstructureBinary} from '../src/exporter/mcstructureExporter.js';
import {TAG,LittleEndianNbtWriter} from '../src/nbt/littleEndianNbt.js';
import {readBlockVisuals} from '../src/leveldb/blockVisuals.js';
import {extractChunksFromLevelDbFiles} from '../src/leveldb/bedrockLevelDbReader.js';
import {createPreviewScene} from '../src/preview/scene.js';
const block=(name,states={},extra={})=>({id:'minecraft:'+name,x:0,y:0,z:0,states,...extra});
const helpers={shape:blockShape,facing:blockFacing,angle:facingAngle,solid:isFullOpaque};
const lookup=blocks=>{const map=new Map(blocks.map(b=>[`${b.x},${b.y},${b.z}`,b]));return (x,y,z)=>map.get(`${x},${y},${z}`)||null;};
const data=(blocks,neighbor)=>{const job=createMeshDataJob(blocks,neighbor);let step;do{step=job.next();}while(!step.done);return step.value;};
const extents=(b,neighbor)=>{const positions=data([b],neighbor).groups.flatMap(g=>Array.from(g.positions));return [0,1,2].map(axis=>positions.filter((_,i)=>i%3===axis)).map(values=>[Math.min(...values),Math.max(...values)]);};
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-6,`${value} != ${expected}`);

test('dust uses saved 0–15 levels for distinct artwork without calculating power',()=>{
  const variants=new Set();
  for(let signal=0;signal<16;signal++)variants.add(JSON.stringify(getOriginalAppearance(block('redstone_wire',{redstone_signal:signal})).faces));
  assert.equal(variants.size,16);
  const wire=block('redstone_wire',{redstone_signal:0}),source=block('redstone_block',{}, {x:1});
  getBlockModel(wire,lookup([source]));assert.equal(wire.states.redstone_signal,0);
  const mesh=data([wire]);assert.equal(mesh.groups[0].layer,'cutout');assert.equal(mesh.groups[0].positions.length,12);
});

test('dust connects to neighbors, crosses into adjacent sections, and does not cache old topology',async()=>{
  const wire=block('redstone_wire',{redstone_signal:4},{x:15}),other=block('redstone_wire',{redstone_signal:3},{x:16});
  assert.equal(getBlockModel(wire).connections.east,'none');assert.equal(getBlockModel(wire,lookup([other])).connections.east,'side');
  const repository=new ChunkRepository({chunks:{'0,0':[wire],'1,0':[other]}}),context=await repository.context(0,0,0);
  const left=sectionBlockAt(context.find(c=>c.cx===0&&c.cz===0&&c.section.y===0).section,0,0,15,0,0);
  const right=sectionBlockAt(context.find(c=>c.cx===1&&c.cz===0&&c.section.y===0).section,1,0,16,0,0);
  assert.equal(getBlockModel(left,lookup([right])).connections.east,'side');
  const result=runWorldTask('mesh',{cx:0,cz:0,y:0,context,options:{}});assert.ok(result.groups.length);assert.equal(left.states.redstone_signal,4);
});

test('dust respects explicit connections and distinguishes corners, junctions and upward steps',()=>{
  const wire=block('redstone_wire'),neighbor=lookup([block('redstone_wire',{}, {x:1}),block('redstone_wire',{}, {z:-1})]);
  const corner=getBlockModel(wire,neighbor);assert.equal(corner.parts.length,3);assert.equal(corner.connections.north,'side');
  const cross=getBlockModel(wire,lookup([block('redstone_wire',{}, {x:1}),block('redstone_wire',{}, {x:-1}),block('redstone_wire',{}, {z:1}),block('redstone_wire',{}, {z:-1})]));assert.equal(cross.parts.length,5);
  const up=lookup([block('stone',{}, {x:1}),block('redstone_wire',{}, {x:1,y:1})]);
  assert.equal(getBlockModel(wire,up).connections.east,'up');assert.ok(getBlockModel(wire,up).parts.some(p=>p.normal?.[0]===-1));
  const blocked=lookup([block('stone',{}, {x:1}),block('redstone_wire',{}, {x:1,y:1}),block('stone',{}, {y:1})]);assert.equal(getBlockModel(wire,blocked).connections.east,'none');
  assert.equal(dustConnections(block('redstone_wire',{redstone_east:'none'}),neighbor,helpers).east,'none');
  assert.equal(getBlockModel(wire,lookup([block('redstone_wire',{}, {x:1,y:-1})])).connections.east,'side');
});

test('repeaters have four rear-post positions and comparators have three separate torches',()=>{
  const positions=[];
  for(let delay=0;delay<4;delay++){const model=getBlockModel(block('unpowered_repeater',{repeater_delay:delay}));assert.equal(model.parts.length,3);positions.push((model.parts[2].box[2]+model.parts[2].box[5])/2);}
  assert.deepEqual(positions,[.5,.625,.75,.875]);
  const compare=getBlockModel(block('powered_comparator',{output_subtract_bit:0,output_lit_bit:1})),subtract=getBlockModel(block('powered_comparator',{output_subtract_bit:1,output_lit_bit:1}));
  assert.equal(compare.parts.length,4);assert.equal(subtract.parts.length,4);assert.ok(subtract.parts[3].box[4]>compare.parts[3].box[4]);
  const lock=block('powered_repeater',{'minecraft:cardinal_direction':'west'},{x:1});assert.equal(getBlockModel(block('unpowered_repeater'),lookup([lock])).parts[2].box[3]-.125,.75);
});

test('all lever mounts and both switch positions use the saved geometry',()=>{
  for(const mount of ['up_north_south','up_east_west','down_north_south','down_east_west','north','south','east','west']){
    const off=block('lever',{lever_direction:mount,open_bit:0}),on=block('lever',{lever_direction:mount,open_bit:1});
    assert.notDeepEqual(Array.from(data([off]).groups[0].positions),Array.from(data([on]).groups[0].positions));
    const bounds=extents(off);assert.ok(bounds.flat().every(Number.isFinite));
    if(mount.startsWith('up'))near(bounds[1][0],0);
    if(mount.startsWith('down'))near(bounds[1][1],1);
    if(mount==='north')near(bounds[2][1],1);
    if(mount==='south')near(bounds[2][0],0);
    if(mount==='east')near(bounds[0][0],0);
    if(mount==='west')near(bounds[0][1],1);
  }
});

test('buttons use six mounting faces and pressure plates retain their pressed height',()=>{
  for(let face=0;face<6;face++){
    const off=extents(block('stone_button',{facing_direction:face,button_pressed_bit:0})),on=extents(block('stone_button',{facing_direction:face,button_pressed_bit:1}));
    const axis=face<2?1:face<4?2:0;near(off[axis][1]-off[axis][0],.125);near(on[axis][1]-on[axis][0],.0625);
    near(off[axis][face===0||face===2||face===4?1:0],face===0||face===2||face===4?1:0);
  }
  near(getBlockModel(block('stone_pressure_plate',{redstone_signal:0})).parts[0].box[4],1/16);
  near(getBlockModel(block('stone_pressure_plate',{redstone_signal:15})).parts[0].box[4],1/32);
});

test('redstone torches attach to their saved supporting wall and unlit heads stay dark',()=>{
  const top=extents(block('redstone_torch',{torch_facing_direction:'top'}));near(top[1][0],0);
  for(const wall of ['north','south','east','west']){
    const bounds=extents(block('redstone_torch',{torch_facing_direction:wall}));assert.ok(bounds[1][0]>0);
    const axis=wall==='north'||wall==='south'?2:0;
    assert.ok(wall==='north'||wall==='west'?bounds[axis][0]<.1:bounds[axis][1]>.9);
  }
  assert.equal(getBlockModel(block('unlit_redstone_torch')).parts[1].appearance.layer,'opaque');
  assert.equal(getBlockModel(block('redstone_torch')).parts[1].appearance.layer,'emissive');
});

test('pistons use Bedrock facing, saved extension and sticky head material without activating',()=>{
  const expected=['down','up','south','north','east','west'],vectors=[[0,-1,0],[0,1,0],[0,0,1],[0,0,-1],[1,0,0],[-1,0,0]];
  for(let face=0;face<6;face++){
    assert.equal(pistonFacing({facing_direction:face}),expected[face]);
    const b=block('piston',{facing_direction:face},{visual:{piston:{progress:1,state:2}}}),bounds=extents(b),axis=vectors[face].findIndex(v=>v!==0),sign=vectors[face][axis];
    near(bounds[axis][0],sign<0?-1:0);near(bounds[axis][1],sign>0?2:1);
    const retracted=extents({...b,visual:{piston:{progress:0,state:0}}});near(retracted[axis][0],0);near(retracted[axis][1],1);
  }
  const base=block('sticky_piston',{facing_direction:2}),head=block('sticky_piston_arm_collision',{facing_direction:2},{z:1});
  assert.equal(getBlockModel(base,lookup([head])).parts.length,2);
  assert.notDeepEqual(getOriginalAppearance(head).faces,getOriginalAppearance(block('piston_arm_collision')).faces);
  assert.equal(getBlockModel(block('piston',{facing_direction:3},{visual:{piston:{progress:.5,state:1}}})).parts[1].box[2],-.5);
  const movingBase=block('sticky_piston',{facing_direction:2},{visual:{piston:{progress:.5,state:1}}});
  assert.equal(getBlockModel(head,lookup([movingBase])).parts.length,0);
  const bounds=extents(movingBase,lookup([head]));near(bounds[2][1],1.5);
});

test('saved lamp, bulb, observer, rail and daylight-detector states have distinct art',()=>{
  const pixels=b=>drawPixelTile(getOriginalAppearance(b).faces[4]);
  assert.notDeepEqual(pixels(block('redstone_lamp')),pixels(block('lit_redstone_lamp')));
  for(const name of ['copper_bulb','observer','golden_rail','detector_rail','activator_rail']){
    const property=name==='copper_bulb'?'lit':name==='observer'?'powered_bit':'rail_data_bit';
    assert.notDeepEqual(pixels(block(name,{[property]:0})),pixels(block(name,{[property]:1})),name);
  }
  assert.notDeepEqual(drawPixelTile(getOriginalAppearance(block('daylight_detector')).faces[2]),drawPixelTile(getOriginalAppearance(block('daylight_detector_inverted')).faces[2]));
});

function metadata(x=0,z=0,progress=1,state=2){const w=new LittleEndianNbtWriter();w.writeRootCompound('',{id:{type:TAG.STRING,value:'PistonArm'},x:{type:TAG.INT,value:x},y:{type:TAG.INT,value:1},z:{type:TAG.INT,value:z},State:{type:TAG.BYTE,value:state},Progress:{type:TAG.FLOAT,value:progress}});return w.getBytes();}
function wal(sequence,key,value,deleted=false){
  const varint=n=>{const result=[];do{const byte=n&127;n>>>=7;result.push(n?byte|128:byte);}while(n);return result;};
  const body=Uint8Array.from([deleted?0:1,...varint(key.length),...key,...(deleted?[]:[...varint(value.length),...value])]),batch=new Uint8Array(12+body.length);
  new DataView(batch.buffer).setBigUint64(0,BigInt(sequence),true);new DataView(batch.buffer).setUint32(8,1,true);batch.set(body,12);
  const record=new Uint8Array(7+batch.length);new DataView(record.buffer).setUint16(4,batch.length,true);record[6]=1;record.set(batch,7);return record;
}
const concat=(...arrays)=>{const result=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let offset=0;for(const a of arrays){result.set(a,offset);offset+=a.length;}return result;};

test('saved piston metadata follows sequence numbers and tombstones without importing inventories',async()=>{
  const sectionKey=new Uint8Array(10);sectionKey[8]=47;const visualKey=sectionKey.slice(0,9);visualKey[8]=49;
  const empty=new Uint8Array([9,0,0]),old=metadata(0,0,0),current=metadata();
  assert.deepEqual(readBlockVisuals(current,0,0),{'0,1,0':{piston:{progress:1,state:2}}});
  const files=new Map([['world.log',concat(wal(1,sectionKey,empty),wal(20,visualKey,current),wal(10,visualKey,old))]]);
  const imported=await extractChunksFromLevelDbFiles(files,null,{compact:true});assert.equal(imported.get('0,0').visuals['0,1,0'].piston.progress,1);
  files.set('deleted.log',wal(30,visualKey,new Uint8Array(),true));const removed=await extractChunksFromLevelDbFiles(files,null,{compact:true});assert.equal(removed.get('0,0').visuals,undefined);
  assert.throws(()=>readBlockVisuals(metadata(16,0),0,0),/outside/);assert.throws(()=>readBlockVisuals(metadata(0,0,2),0,0),/extension/);assert.throws(()=>readBlockVisuals(metadata(0,0,1,4),0,0),/state/);assert.throws(()=>readBlockVisuals(current.slice(0,-1),0,0));
  files.set('bad.log',wal(40,visualKey,current.slice(0,-1)));const damaged=await extractChunksFromLevelDbFiles(files,null,{compact:true});
  const column=damaged.get('0,0');assert.ok(column.visualWarning);assert.equal(column.subChunks.length,1);
  column.subChunks.push({y:1,bytes:new Uint8Array([9,0,1])});const repository=new ChunkRepository({chunks:Object.fromEntries(damaged)});
  await repository.section('0,0',0);assert.equal(repository.warnings.size,1);repository.warnings.clear();await repository.section('0,0',1);assert.equal(repository.warnings.size,0);
  const w=new LittleEndianNbtWriter();w.writeRootCompound('',{id:{type:TAG.STRING,value:'Chest'},x:{type:TAG.INT,value:0},y:{type:TAG.INT,value:1},z:{type:TAG.INT,value:0},Items:{type:TAG.LIST,value:{itemType:TAG.COMPOUND,items:[]}}});assert.deepEqual(readBlockVisuals(w.getBytes(),0,0),{'0,1,0':{chest:{paired:false}}});
});

test('rendering and metadata transport leave block IDs, states and export bytes unchanged',async()=>{
  const blocks=[block('redstone_wire',{redstone_signal:4}),block('powered_comparator',{output_subtract_bit:1},{x:1}),block('piston',{facing_direction:2},{x:2,visual:{piston:{progress:1,state:2}}})];
  const before=JSON.stringify(blocks),bounds={minX:0,minY:0,minZ:0,sizeX:4,sizeY:2,sizeZ:4},encoded=buildMcstructureBinary(blocks,bounds).bytes;
  const repository=new ChunkRepository({chunks:{'0,0':blocks}}),context=await repository.context(0,0,0);runWorldTask('mesh',{cx:0,cz:0,y:0,context,options:{}});
  const decoded=await repository.blocksInBox(bounds,{requireComplete:true});assert.equal(decoded.find(b=>b.id==='minecraft:piston').visual.piston.progress,1);
  assert.equal(JSON.stringify(blocks),before);assert.deepEqual(buildMcstructureBinary(blocks,bounds).bytes,encoded);assert.deepEqual(buildMcstructureBinary(decoded,bounds).bytes,encoded);
});

test('the static display contains all dust levels, repeater delays, comparator modes and extended pistons',()=>{
  const {cells}=createPreviewScene(),blocks=[...cells.values()];
  assert.equal(new Set(blocks.filter(b=>b.id==='minecraft:redstone_wire').map(b=>b.states.redstone_signal)).size,16);
  assert.equal(new Set(blocks.filter(b=>b.id.endsWith('_repeater')).map(b=>b.states.repeater_delay)).size,4);
  assert.ok(blocks.some(b=>b.visual?.piston.progress===1));assert.ok(blocks.some(b=>b.states.output_subtract_bit===1));
});
