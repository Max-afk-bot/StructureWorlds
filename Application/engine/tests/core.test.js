import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMcstructureBinary, parseMcstructureBinary, resolveUniqueStructureFileName } from '../src/exporter/mcstructureExporter.js';
import { TAG, LittleEndianNbtWriter, LittleEndianNbtReader } from '../src/nbt/littleEndianNbt.js';
import { parseSubChunkPayload, extractChunksFromLevelDbFiles, parseLogRecords, readLiveFiles } from '../src/leveldb/bedrockLevelDbReader.js';
import { GameEngine } from '../src/renderer/gameEngine.js';
import { StructureWorldGame } from '../src/game/structureWorldGame.js';
import { selectionFromBlock } from '../src/game/selectionBounds.js';
import { getBlockModel, blockFacing } from '../src/renderer/blockModels.js';
import { createChunkMeshJob, disposeChunkMeshes } from '../src/renderer/worldMesher.js';
import { escapeHtml } from '../src/ui/html.js';
import { VANILLA_BLOCKS, BLOCK_PROPERTIES, sampleStates } from '../src/renderer/catalog/vanillaCatalog.js';
import { getOriginalAppearance } from '../src/renderer/textures/blockAppearance.js';
import { drawPixelTile } from '../src/renderer/textures/pixelArt.js';
import {WorldWorkerClient} from '../src/terrain/workerClient.js';
import {ChunkRepository,ByteCache} from '../src/terrain/chunkRepository.js';
import {decodeSection,sectionBlockAt} from '../src/leveldb/subChunkDecoder.js';
import {runWorldTask} from '../src/terrain/worldWorker.js';
import {createMeshesFromDataJob} from '../src/renderer/worldMesher.js';
import { blockShape } from '../src/renderer/blockModels.js';

const bounds = {minX:-32,minY:-64,minZ:100,sizeX:2,sizeY:2,sizeZ:2};
const block = (id='minecraft:stone',extra={}) => ({id,states:{},x:-32,y:-64,z:100,...extra});
const root = bytes => new LittleEndianNbtReader(bytes,{strict:true}).readRootCompound().payload;
const canvas = () => ({width:16,height:16,getContext:()=>new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(target,key)=>key in target?target[key]:key==='imageSmoothingEnabled'?false:()=>{}})});
globalThis.document = {createElement:canvas};
globalThis.window = {};

test('custom namespaces, typed states, layers, dimensions and negative origin survive export',()=>{
  const result=buildMcstructureBinary([
    block('max:brick',{states:{powered_bit:1},stateTypes:{powered_bit:TAG.BYTE}}),
    block('minecraft:water',{layer:1})
  ],bounds,'build');
  const parsed=parseMcstructureBinary(result.bytes), data=root(result.bytes);
  assert.equal(data.format_version,2);
  assert.equal(parsed.blocks[0].id,'max:brick');
  assert.equal(parsed.blocks[0].states.powered_bit,1);
  assert.equal(parsed.blocks[0].stateTypes.powered_bit,TAG.BYTE);
  assert.deepEqual(parsed.origin,[-32,-64,100]);
  assert.equal(parsed.blocks[1].layer,1);
  assert.deepEqual([parsed.blocks[0].x,parsed.blocks[0].y,parsed.blocks[0].z],[0,0,0]);
});
test('air and secondary-layer export controls change the binary',()=>{
  const result=buildMcstructureBinary([block(),block('minecraft:water',{layer:1})],bounds,'build',{includeAir:true,includeLayer1:false});
  const data=root(result.bytes),palette=data.structure.palette.default.block_palette;
  assert.ok(palette.some(p=>p.name==='minecraft:air'));
  assert.ok([...data.structure.block_indices[1]].every(n=>n===-1));
  assert.ok([...data.structure.block_indices[0]].every(n=>n>=0));
});
test('filenames avoid collisions and invalid dimensions fail before allocation',()=>{
  assert.equal(resolveUniqueStructureFileName('house',['house.mcstructure','house_1.mcstructure']).fileName,'house_2.mcstructure');
  assert.throws(()=>buildMcstructureBinary([],{...bounds,sizeX:Infinity}));
  assert.throws(()=>parseMcstructureBinary(Uint8Array.from([10,0,0,3])));
});
test('uniform subchunk retains all 4096 blocks, interior and state types',()=>{
  const writer=new LittleEndianNbtWriter();
  writer.writeRootCompound('',{name:{type:TAG.STRING,value:'minecraft:stone'},states:{type:TAG.COMPOUND,value:{test_bit:{type:TAG.BYTE,value:1}}}});
  const palette=writer.getBytes(),data=new Uint8Array(4+palette.length);
  data.set([9,1,252,0]);data.set(palette,4);
  const blocks=parseSubChunkPayload(-2,3,-4,data);
  assert.equal(blocks.length,4096);
  assert.ok(blocks.some(b=>b.x===-31&&b.y===-63&&b.z===49));
  assert.equal(blocks[0].stateTypes.test_bit,TAG.BYTE);
});
function engine() {
  const e=Object.create(GameEngine.prototype);
  Object.assign(e,{scene:new THREE.Scene(),player:{x:0,y:70,z:0},loadedChunkKeys:new Set(),chunks:new Map(),chunkMeshPool:new Map(),meshJobs:new Map(),placedStructureBlockMeshes:new Map(),renderDistance:20,chunkLoadQueue:[],meshBytes:0,meshBudget:64*1024*1024});
  return e;
}
test('missing chunks never generate terrain or enter export queries',async()=>{
  const e=engine();e.hasRealChunks=true;e.loadOrGenerateChunk(20,20);
  assert.equal(e.chunks.size,0);
  assert.deepEqual(await e.readBlocksInBox({minX:320,minY:0,minZ:320,sizeX:16,sizeY:64,sizeZ:16}),[]);
  assert.deepEqual(e.getMissingChunks({minX:320,minY:0,minZ:320,sizeX:16,sizeY:1,sizeZ:16}),['20,20']);
});
test('world load queues only saved chunks and refuses metadata-only worlds',()=>{
  const e=engine();e.updateCameraTransform=()=>{};
  e.loadWorld({id:'world',chunks:{'0,0':[block('minecraft:stone',{x:0,y:64,z:0})]}});
  assert.equal(e.chunkLoadQueue.length,1);assert.equal(e.chunkLoadQueue[0].cx,0);
  assert.throws(()=>e.loadWorld({id:'empty'}),/No readable saved terrain/);
});
test('offset editing retains the anchor, custom sizes and negative coordinates',()=>{
  const g=Object.create(StructureWorldGame.prototype);
  Object.assign(g,{structureBlockPos:{x:100,y:60,z:-200},selectionBounds:{sizeX:24,sizeY:10,sizeZ:20},currentChunk:{cx:6,cz:-13,spanX:1,spanZ:1},currentOffset:{x:1,y:2,z:3},persistActiveSelection(){},syncDialogInputs(){},updateSelectionBoxMesh(){}});
  g.recalculateSelectionFromChunk(false,false);
  assert.deepEqual(g.selectionBounds,{minX:101,minY:62,minZ:-197,sizeX:24,sizeY:10,sizeZ:20});
  assert.deepEqual(selectionFromBlock({x:-16,y:-64,z:0,offsetX:-1,sizeX:200,sizeY:1,sizeZ:1}),{minX:-17,minY:-64,minZ:0,sizeX:64,sizeY:1,sizeZ:1});
});
test('breaking an aimed block does not delete the previously selected one',()=>{
  const g=Object.create(StructureWorldGame.prototype),a={x:1,y:60,z:1},b={x:5,y:60,z:5};
  Object.assign(g,{activeStructureBlockKey:'1,60,1',placedStructureBlocks:new Map([['1,60,1',a],['5,60,5',b]]),engine:{syncPlacedStructureBlocks(){}},selectPlacedStructureBlock(){}});
  g.breakStructureBlock(b);assert.deepEqual([...g.placedStructureBlocks.keys()],['1,60,1']);
});
test('editor entry never places a structure block and restores only an existing selection',()=>{
  const g=Object.create(StructureWorldGame.prototype),mesh={visible:false};let hidden=0,restored=0;
  Object.assign(g,{engine:{player:{x:4,y:70,z:9},placedStructureBlockMeshes:new Map([['4,70,9',mesh]]),hideSelectionBox(){hidden++;}},structureBlockPlaced:false,structureBlockPos:null,selectHotbarSlot(slot){this.selectedSlot=slot;},updateSelectionBoxMesh(){restored++;},placeStructureBlock(){assert.fail('Editor entry must not place a block');}});
  g.enterExportMode();assert.equal(g.selectedSlot,'hand');assert.equal(hidden,1);assert.equal(restored,0);
  g.structureBlockPlaced=true;g.structureBlockPos={x:4,y:70,z:9};g.enterExportMode();
  assert.equal(restored,1);assert.equal(mesh.visible,true);
  g.structureBlockPlaced=false;g.structureBlockPos=null;g.enterExportMode();assert.equal(hidden,2);
});
test('nearest terrain occludes a farther virtual structure block',()=>{
  const e=engine(),sb=new THREE.Mesh(),terrain=new THREE.Mesh();sb.userData={x:0,y:0,z:0};
  e.camera={};e.placedStructureBlockMeshes.set('0,0,0',sb);e.chunkMeshPool.set('0,0',[terrain]);e.selectionGroup={visible:false};
  e.raycaster={setFromCamera(){},intersectObjects: objects=>objects[0]===sb?[{object:sb,distance:10}]:[{object:terrain,distance:2,point:new THREE.Vector3(.5,1,.5),face:{normal:new THREE.Vector3(0,1,0)}}]};
  assert.equal(e.raycastCrosshair().type,'terrain');
});
test('chest, stairs, slabs, plants and neighboring fences have distinct shapes and facing',()=>{
  const chest=getBlockModel(block('minecraft:chest',{states:{facing_direction:5}}));
  assert.equal(chest.parts.length,3);assert.equal(chest.angle,-Math.PI/2);
  assert.equal(blockFacing({weirdo_direction:0},true),'east');
  assert.equal(getBlockModel(block('minecraft:oak_slab')).parts[0].box[4],.5);
  assert.equal(getBlockModel(block('minecraft:oak_stairs')).parts.length,2);
  assert.ok(getBlockModel(block('minecraft:poppy')).parts[0].cross);
  assert.equal(getBlockModel(block('minecraft:oak_fence'),()=>block()).parts.length,9);
});
test('shared mesher removes interior cube faces and releases owned geometry',()=>{
  const job=createChunkMeshJob([block('minecraft:stone',{x:0,y:0,z:0}),block('minecraft:stone',{x:1,y:0,z:0})]);
  let step;do{step=job.next();}while(!step.done);
  assert.equal(step.value.length,1);
  assert.equal(step.value[0].geometry.getAttribute('position').count,24);
  assert.equal(step.value[0].geometry.getAttribute('color').count,24);
  assert.equal(step.value[0].material.map.generateMipmaps,true);
  let disposed=false;step.value[0].geometry.addEventListener('dispose',()=>disposed=true);
  disposeChunkMeshes(step.value);assert.equal(disposed,true);
});
test('unequal fluid levels keep exposed sides while equal levels hide their shared face',()=>{
  for (const id of ['minecraft:water','minecraft:lava']) {
    for (const axis of ['x','z']) {
      for (const depths of [[0,7],[7,0],[0,0]]) {
        const blocks=depths.map((depth,i)=>block(id,{x:0,y:0,z:0,[axis]:i,states:{liquid_depth:depth}}));
        const job=createChunkMeshJob(blocks);
        let step;do{step=job.next();}while(!step.done);
        const shared=[];
        for(const mesh of step.value){
          const p=mesh.geometry.getAttribute('position');
          for(let i=0;i<p.count;i+=4){
            const coords=[0,1,2,3].map(j=>p.getComponent(i+j,axis==='x'?0:2));
            if(coords.every(v=>Math.abs(v-1)<1e-6)) shared.push([0,1,2,3].map(j=>p.getY(i+j)));
          }
        }
        assert.equal(shared.length,depths[0]===depths[1]?0:1,`${id} ${axis} ${depths}`);
        if(shared.length){
          assert.ok(Math.abs(Math.min(...shared[0])-1/9)<1e-6);
          assert.ok(Math.abs(Math.max(...shared[0])-8/9)<1e-6);
        }
        disposeChunkMeshes(step.value);
      }
    }
  }
});
test('structure preview centers decoded local coordinates without mutating input',async()=>{
  const e=engine();e.hideSelectionBox=()=>{};e.recenterStructureView=()=>{};
  const input=[block('minecraft:stone',{x:0,y:0,z:0})];
  await e.loadStructureOnly(input,[2,2,2]);
  const b=e.previewBlocks[0];
  assert.deepEqual([b.x,b.y,b.z],[-1,64,-1]);assert.equal(input[0].y,0);
});

function walRecord(sequence,key,value,deleted=false) {
  const payload=new Uint8Array(12+1+1+key.length+(deleted?0:1+value.length));
  const view=new DataView(payload.buffer);view.setBigUint64(0,BigInt(sequence),true);view.setUint32(8,1,true);
  let n=12;payload[n++]=deleted?0:1;payload[n++]=key.length;payload.set(key,n);n+=key.length;
  if(!deleted){payload[n++]=value.length;payload.set(value,n);}
  const out=new Uint8Array(payload.length+7);new DataView(out.buffer).setUint16(4,payload.length,true);out[6]=1;out.set(payload,7);return out;
}
function solidPayload(id) {
  const writer=new LittleEndianNbtWriter();writer.writeRootCompound('',{name:{type:TAG.STRING,value:id},states:{type:TAG.COMPOUND,value:{}}});
  const palette=writer.getBytes(),data=new Uint8Array(4+palette.length);data.set([9,1,0,0]);data.set(palette,4);return data;
}
test('WAL sequence numbers choose newest subchunk and preserve deletion tombstones',async()=>{
  const key=new Uint8Array(10);key[8]=47;
  const newer=walRecord(20,key,solidPayload('minecraft:gold_block'));
  const older=walRecord(10,key,solidPayload('minecraft:stone'));
  const chunks=await extractChunksFromLevelDbFiles(new Map([['new.log',newer],['old.log',older]]));
  assert.equal(chunks.get('0,0')[0].id,'minecraft:gold_block');
  const deleted=await extractChunksFromLevelDbFiles(new Map([['delete.log',walRecord(30,key,new Uint8Array(),true)],['old.log',older]]));
  assert.equal(deleted.size,0);
});
test('player position uses the newest sequence regardless of file order and honors deletion',async()=>{
  const key=new TextEncoder().encode('~local_player');
  const position=x=>{
    const writer=new LittleEndianNbtWriter();
    writer.writeRootCompound('',{Pos:{type:TAG.LIST,value:{itemType:TAG.FLOAT,items:[x,70,-20]}}});
    return writer.getBytes();
  };
  const records=[['000020.log',walRecord(20,key,position(200))],['000010.log',walRecord(10,key,position(100))]];
  for(const entries of [records,[...records].reverse()]){
    const chunks=await extractChunksFromLevelDbFiles(new Map(entries));
    assert.deepEqual(chunks.playerPos,{x:200,y:70,z:-20});
    const deleted=await extractChunksFromLevelDbFiles(new Map([['000030.log',walRecord(30,key,new Uint8Array(),true)],...entries]));
    assert.equal(deleted.playerPos,null);
  }
});
test('WAL reader skips six-byte physical-block trailers',()=>{
  const key=new Uint8Array([1]);
  const record=walRecord(100,key,new Uint8Array([2]));
  // Padding records fill the first block up to its mandatory six-byte trailer.
  const fill=new Uint8Array(32768+record.length);
  new DataView(fill.buffer).setUint16(4,32755,true);fill[6]=1;
  fill.set(record,32768);
  const records=parseLogRecords(fill);
  assert.equal(records.length,1);assert.equal(records[0].sequence,100n);
});

test('compact world import decodes only requested chunks and export still includes interiors',async()=>{
  const key=new Uint8Array(10);key[8]=47;
  const chunks=await extractChunksFromLevelDbFiles(new Map([['world.log',walRecord(1,key,solidPayload('minecraft:stone'))]]),null,{compact:true});
  assert.equal(chunks.get('0,0').subChunks.length,1);
  assert.equal(Array.isArray(chunks.get('0,0')),false);
  const repository=new ChunkRepository({chunks:Object.fromEntries(chunks)});
  assert.equal(repository.sections.bytes,0);
  const selected=await repository.blocksInBox({minX:1,minY:1,minZ:1,sizeX:1,sizeY:1,sizeZ:1},{requireComplete:true});
  assert.equal(selected.length,1);assert.equal(selected[0].id,'minecraft:stone');
  assert.ok(repository.sections.bytes<1024); // uniform sections keep one palette entry, not 4096 objects.
});
test('byte caches evict the oldest entry and never retain an oversized allocation',()=>{
  const cache=new ByteCache(100);cache.set('a',1,40);cache.set('b',2,40);cache.get('a');cache.set('c',3,40);
  assert.equal(cache.get('b'),undefined);assert.equal(cache.get('a'),1);assert.equal(cache.bytes,80);
  cache.set('large',4,101);assert.equal(cache.get('large'),undefined);assert.ok(cache.bytes<=100);
});
test('truncated, unsupported and invalid saved sections cannot become valid empty sections',()=>{
  for(const bytes of [new Uint8Array([9,1,0,2]),new Uint8Array([9,1,0,0,10,0,0]),new Uint8Array([10,0,0]),new Uint8Array([9,1,0,1])])assert.throws(()=>decodeSection(bytes,0));
  assert.throws(()=>decodeSection(new Uint8Array([9,0,1]),0),/position/);
  assert.equal(decodeSection(new Uint8Array([9,0,0]),0).layers.length,0);
});
test('export validates corrupt saved chunks even when the column exists in the index',async()=>{
  const repository=new ChunkRepository({chunks:{'0,0':{subChunks:[{y:0,bytes:solidPayload('max:brick')}]},'1,0':{subChunks:[{y:0,bytes:new Uint8Array([9,1,0,2])}]}}});
  const box={minX:0,minY:0,minZ:0,sizeX:32,sizeY:1,sizeZ:1};
  await assert.rejects(repository.blocksInBox(box,{requireComplete:true}),/Cannot read chunk 1,0/);
  assert.equal(repository.errors.size,1);
  await assert.rejects(repository.blocksInBox({...box,minX:32,sizeX:1},{requireComplete:true}),/was not saved/);
});
test('empty saved sections remain valid and queries preserve negative coordinates and custom IDs',async()=>{
  const bytes=solidPayload('max:brick');bytes[2]=255;
  const repository=new ChunkRepository({chunks:{'-1,-2':{subChunks:[{y:-1,bytes},{y:0,bytes:new Uint8Array([9,0,0])}]}}});
  const selected=await repository.blocksInBox({minX:-1,minY:-1,minZ:-17,sizeX:1,sizeY:2,sizeZ:1},{requireComplete:true});
  assert.equal(selected.length,1);assert.equal(selected[0].id,'max:brick');assert.equal(selected[0].y,-1);
  assert.equal(repository.blockAt(-1,-1,-17).id,'max:brick');
});
test('packed palette references outside the saved palette fail validation',()=>{
  const palette=solidPayload('minecraft:stone').subarray(4),bytes=new Uint8Array(4+512+4+palette.length);
  bytes.set([9,1,0,2]);bytes[4]=1;new DataView(bytes.buffer).setInt32(516,1,true);bytes.set(palette,520);
  assert.throws(()=>decodeSection(bytes,0),/missing palette/);
  bytes[4]=0;const section=decodeSection(bytes,0);assert.equal(sectionBlockAt(section,0,0,1,1,1).id,'minecraft:stone');
});
test('uniform solid section merges to six tiled quads and keeps transferred typed buffers',()=>{
  const section=decodeSection(solidPayload('minecraft:stone'),0);
  const data=runWorldTask('mesh',{cx:0,cz:0,y:0,context:[{cx:0,cz:0,section}],options:{ambientOcclusion:true}});
  assert.equal(data.groups[0].positions.length/3,24);assert.equal(data.groups[0].indices.length,36);
  assert.ok(Math.max(...data.groups[0].uvs)>=16);
  const job=createMeshesFromDataJob(data);let step;do{step=job.next();}while(!step.done);
  assert.equal(step.value[0].geometry.getAttribute('position').array,data.groups[0].positions);disposeChunkMeshes(step.value);
});
test('world scheduler uses coordinate lookups, keeps a retention margin and bounds GPU geometry',()=>{
  const e=engine();e.updateCameraTransform=()=>{};
  e.loadWorld({id:'large',chunks:{'0,0':[block('minecraft:stone',{x:0,y:0,z:0})],'1,0':[block('minecraft:stone',{x:16,y:0,z:0})]}});
  e.loadedChunkKeys[Symbol.iterator]=()=>{throw Error('Scheduler scanned all saved keys');};e.updateChunksAroundPlayer();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.ownsGeometry=true;
  e.chunkMeshPool.set('21,0',[mesh]);e.completedSections.add('21,0,0');e.player.x=0;e.updateChunksAroundPlayer();assert.ok(e.chunkMeshPool.has('21,0'));assert.equal(mesh.visible,false);
  e.meshBytes=2000;e.meshBudget=1;e.enforceMeshBudget();assert.equal(e.chunkMeshPool.size,0);
  e.clearAllCaches();
});

function varint(n) {
  const bytes=[];let value=BigInt(n);
  do {let b=Number(value&127n);value>>=7n;bytes.push(value?b|128:b);}while(value);
  return Uint8Array.from(bytes);
}
function concat(...parts) { const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){result.set(p,at);at+=p.length;}return result; }
function physicalRecord(data) { const head=new Uint8Array(7);new DataView(head.buffer).setUint16(4,data.length,true);head[6]=1;return concat(head,data); }
function sst(entries) {
  const makeBlock = records => concat(...records.map(({key,value})=>concat(varint(0),varint(key.length),varint(value.length),key,value)),new Uint8Array([0,0,0,0,1,0,0,0]));
  const data=makeBlock(entries.map(({sequence,id,deleted=false})=>{
    const key=new Uint8Array(18);key[8]=47;new DataView(key.buffer).setBigUint64(10,(BigInt(sequence)<<8n)|(deleted?0n:1n),true);
    return {key,value:deleted?new Uint8Array():solidPayload(id)};
  }));
  const index=makeBlock([{key:new Uint8Array([1]),value:concat(varint(0),varint(data.length))}]);
  const footer=new Uint8Array(48);footer.set(concat(varint(0),varint(0),varint(data.length+5),varint(index.length)));
  footer.set([0x57,0xfb,0x80,0x8b,0x24,0x75,0x47,0xdb],40);
  return concat(data,new Uint8Array(5),index,new Uint8Array(5),footer);
}
test('SSTable internal-key order cannot overwrite the newest block with an older value',async()=>{
  const chunks=await extractChunksFromLevelDbFiles(new Map([['000001.ldb',sst([{sequence:100,id:'minecraft:gold_block'},{sequence:50,id:'minecraft:stone'}])]]));
  assert.equal(chunks.get('0,0')[0].id,'minecraft:gold_block');
});
test('CURRENT manifest excludes obsolete tables and old WAL files',async()=>{
  const file = number=>concat(varint(7),varint(0),varint(number),varint(100),varint(0),varint(0));
  const edit=concat(varint(2),varint(5),file(1),varint(6),varint(0),varint(1),file(2));
  const key=new Uint8Array(10);key[8]=47;
  const files=new Map([
    ['CURRENT',new TextEncoder().encode('MANIFEST-000001\n')],['MANIFEST-000001',physicalRecord(edit)],
    ['000001.ldb',sst([{sequence:100,id:'minecraft:diamond_block'}])],
    ['000002.ldb',sst([{sequence:50,id:'minecraft:stone'}])],
    ['000004.log',walRecord(200,key,solidPayload('minecraft:emerald_block'))],
    ['000005.log',walRecord(60,key,solidPayload('minecraft:gold_block'))]
  ]);
  assert.deepEqual([...readLiveFiles([...files]).tables],['2']);
  const chunks=await extractChunksFromLevelDbFiles(files);
  assert.equal(chunks.get('0,0')[0].id,'minecraft:gold_block');
});
test('world names are escaped before insertion into HTML',()=>{
  assert.equal(escapeHtml('<img src=x onerror="bad()">'), '&lt;img src=x onerror=&quot;bad()&quot;&gt;');
});
test('secondary-only blocks remain in the secondary layer',()=>{
  const result=buildMcstructureBinary([block('minecraft:water',{layer:1})],bounds,'water');
  const data=root(result.bytes);
  assert.equal(data.structure.block_indices[0][0],-1);
  assert.equal(data.structure.block_indices[1][0],0);
});
test('partial block faces place virtual blocks in an adjacent voxel',()=>{
  const e=engine(),terrain=new THREE.Mesh();
  e.camera={};e.selectionGroup={visible:false};e.chunkMeshPool.set('0,0',[terrain]);
  e.raycaster={setFromCamera(){},intersectObjects:()=>[{object:terrain,distance:2,point:new THREE.Vector3(.5,.5,.5),face:{normal:new THREE.Vector3(0,1,0)}}]};
  assert.deepEqual(e.raycastCrosshair().placePos,{x:0,y:1,z:0});
});

test('every catalog ID has six original face assignments with valid native 32px artwork',()=>{
  assert.equal(VANILLA_BLOCKS.length,1466);assert.equal(new Set(VANILLA_BLOCKS.map(b=>b.id)).size,1466);
  const drawn=new Map();
  for(const entry of VANILLA_BLOCKS){
    const appearance=getOriginalAppearance({id:entry.id,states:sampleStates(entry)});
    assert.equal(appearance.known,true,entry.id);assert.equal(appearance.coverage,'authored',entry.id);assert.equal(appearance.faces.length,6);
    for(const face of appearance.faces){const key=JSON.stringify(face);if(!drawn.has(key))drawn.set(key,drawPixelTile(face));assert.equal(drawn.get(key).length,4096);}
  }
  assert.ok(drawn.size>300,'Material faces should not all reuse one generic tile');
});
test('catalog model samples and individual allowed state changes produce finite geometry',()=>{
  for(const entry of VANILLA_BLOCKS){
    const states=sampleStates(entry),samples=[states];
    for(const name of entry.properties)for(const value of BLOCK_PROPERTIES[name]||[])samples.push({...states,[name]:value});
    for(const sample of samples){
      const model=getBlockModel({id:entry.id,states:sample,x:0,y:0,z:0});
      assert.ok(Number.isFinite(model.angle),entry.id);
      for(const part of model.parts){
        if(part.box)assert.ok(part.box.every(Number.isFinite),entry.id);
        if(part.quad)assert.ok(part.quad.flat().every(Number.isFinite),entry.id);
      }
    }
  }
});
test('campfires, pots, bookcases, invisible lights, rails and custom IDs select appropriate shapes',()=>{
  assert.equal(blockShape('minecraft:campfire'),'campfire');assert.equal(blockShape('minecraft:soul_campfire'),'campfire');
  assert.equal(blockShape('minecraft:flower_pot'),'pot');assert.equal(blockShape('minecraft:bookshelf'),'cube');
  assert.equal(blockShape('minecraft:light_block_15'),'invisible');assert.equal(blockShape('max:flower_pot'),'cube');
  const rail=getBlockModel({id:'minecraft:rail',states:{rail_direction:2},x:0,y:0,z:0});
  assert.ok(rail.parts[0].quad[1][1]>rail.parts[0].quad[0][1]);
});
test('wall posts honor both boolean inspection states and numeric saved states',()=>{
  for(const bit of [false,0,true,1]){
    const model=getBlockModel({id:'minecraft:stone_brick_wall',x:0,y:0,z:0,states:{wall_post_bit:bit,wall_connection_type_north:'short',wall_connection_type_south:'tall'}});
    assert.equal(model.parts.length,bit?3:2);
    assert.ok(model.parts.some(part=>part.box[4]===.875));
    assert.ok(model.parts.some(part=>part.box[4]===1));
  }
});
test('new artwork distinguishes materials, door halves, foliage holes and custom fallback',()=>{
  const pixels=(id,states={})=>drawPixelTile(getOriginalAppearance({id,states}).faces[5]);
  assert.notDeepEqual(pixels('minecraft:stone'),pixels('minecraft:cobblestone'));
  assert.notDeepEqual(pixels('minecraft:oak_planks'),pixels('minecraft:birch_planks'));
  assert.notDeepEqual(pixels('minecraft:chest'),pixels('minecraft:ender_chest'));
  assert.notDeepEqual(pixels('minecraft:wooden_door',{upper_block_bit:0}),pixels('minecraft:wooden_door',{upper_block_bit:1}));
  const leaves=pixels('minecraft:oak_leaves');assert.ok(leaves.some((v,i)=>i%4===3&&v===0));assert.ok(leaves.some((v,i)=>i%4===3&&v===255));
  assert.equal(getOriginalAppearance('max:stone').coverage,'custom');
});
test('original mesher keeps UV scale on half blocks and bakes corner shading without changing IDs',()=>{
  const blocks=[{id:'minecraft:oak_slab',x:0,y:0,z:0,states:{}},{id:'minecraft:stone',x:1,y:0,z:0,states:{}}];
  const job=createChunkMeshJob(blocks);let step;do{step=job.next();}while(!step.done);
  assert.ok(step.value.length>0);
  for(const mesh of step.value){const p=mesh.geometry.getAttribute('position'),color=mesh.geometry.getAttribute('color');assert.equal(color.count,p.count);assert.ok([...color.array].every(v=>v>=.6&&v<=1));}
  assert.equal(blocks[0].id,'minecraft:oak_slab');disposeChunkMeshes(step.value);
});

test('slab side UVs use half the tile height and diagonal cubes darken neighboring corners',()=>{
  const meshBlocks=(blocks,ambientOcclusion)=>{const job=createChunkMeshJob(blocks,undefined,{ambientOcclusion});let step;do{step=job.next();}while(!step.done);return step.value;};
  const slab=meshBlocks([{id:'minecraft:oak_slab',x:0,y:0,z:0,states:{}}],true);
  const geometry=slab[0].geometry,normal=geometry.getAttribute('normal'),uv=geometry.getAttribute('uv');
  let side;
  for(let i=0;i<normal.count;i+=4)if(normal.getZ(i)===-1)side=[0,1,2,3].map(k=>[uv.getX(i+k),uv.getY(i+k)]);
  const span=axis=>Math.max(...side.map(p=>p[axis]))-Math.min(...side.map(p=>p[axis]));
  assert.ok(Math.abs(span(1)/span(0)-.5)<1e-5);disposeChunkMeshes(slab);
  const blocks=[{id:'minecraft:stone',x:0,y:0,z:0,states:{}},{id:'minecraft:stone',x:1,y:1,z:0,states:{}}];
  const shaded=meshBlocks(blocks,true),unshaded=meshBlocks(blocks,false);
  assert.ok(shaded.some(mesh=>[...mesh.geometry.getAttribute('color').array].some(c=>c<.95)));
  assert.ok(unshaded.every(mesh=>[...mesh.geometry.getAttribute('color').array].every(c=>c===1)));
  disposeChunkMeshes(shaded);disposeChunkMeshes(unshaded);
});

test('cooperative fallback builds sections and rejects work after cancellation',async()=>{
  const client=new WorldWorkerClient(),section=await client.run('decode',{bytes:solidPayload('minecraft:stone'),y:0});
  assert.equal(client.mode,'cooperative');
  const data=await client.run('mesh',{cx:0,cz:0,y:0,context:[{cx:0,cz:0,section}],options:{}});assert.equal(data.groups[0].positions.length,72);
  client.close();await assert.rejects(client.run('decode',{bytes:new Uint8Array(),y:0}),/cancelled/);
});
test('stale terrain jobs cannot upload after the world is cleared',async()=>{
  const e=engine();let resolveContext;
  e.repository={context:()=>new Promise(resolve=>resolveContext=resolve),close(){}};e.worker={run:async()=>({tiles:[],groups:[]}),close(){}};
  e.completedSections=new Set();e.loadedChunkKeys.add('0,0');e.loadOrGenerateChunk(0,0,0);
  e.clearAllCaches();resolveContext([]);await new Promise(resolve=>setTimeout(resolve,0));assert.equal(e.meshJobs.size,0);assert.equal(e.chunkMeshPool.size,0);
});
test('selection reads reject infinite coordinates and height scans need no retained block array',async()=>{
  const repository=new ChunkRepository({chunks:{'0,0':{subChunks:[{y:0,bytes:solidPayload('minecraft:stone')}]}}});
  const bounds={minX:0,minY:0,minZ:0,sizeX:1,sizeY:16,sizeZ:1};
  await assert.rejects(repository.blocksInBox({...bounds,minX:Infinity}),/finite/);
  let minY=Infinity,maxY=-Infinity;const blocks=await repository.blocksInBox(bounds,{onBlock:b=>{minY=Math.min(minY,b.y);maxY=Math.max(maxY,b.y);}});
  assert.equal(blocks.length,0);assert.deepEqual([minY,maxY],[0,15]);
});
test('render distance 20 schedules all saved columns without inventing missing columns',()=>{
  const e=engine();e.updateCameraTransform=()=>{};const chunkIndex={};for(let x=-20;x<=20;x++)for(let z=-20;z<=20;z++)chunkIndex[`${x},${z}`]=[0];
  e.loadWorld({id:'distance20',chunkIndex,chunkStoreId:'fixture'});assert.equal(e.chunkLoadQueue.length,1681);
  delete e.repository.index['0,1'];e.loadedChunkKeys.delete('0,1');e.updateChunksAroundPlayer();assert.equal(e.chunkLoadQueue.length,1680);e.clearAllCaches();
});
test('miniature preview refuses excessive geometry without changing export data',()=>{
  const blocks=[block('minecraft:chest',{x:0,y:0,z:0})],job=createChunkMeshJob(blocks,undefined,{maxVertices:4});
  assert.throws(()=>{let step;do{step=job.next();}while(!step.done);},/too detailed/);assert.equal(blocks[0].id,'minecraft:chest');
});
