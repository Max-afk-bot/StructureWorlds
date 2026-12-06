import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {drawPixelTile,TILE_SIZE} from '../src/renderer/textures/pixelArt.js';
import {getOriginalAppearance} from '../src/renderer/textures/blockAppearance.js';
import {TexturePages} from '../src/renderer/textures/texturePages.js';
import {createMeshesFromDataJob,disposeChunkMeshes} from '../src/renderer/worldMesher.js';
import {getBlockModel} from '../src/renderer/blockModels.js';
import {createMeshDataJob} from '../src/renderer/meshBuilder.js';
import {VANILLA_BLOCKS,BLOCK_PROPERTIES,sampleStates} from '../src/renderer/catalog/vanillaCatalog.js';
import {readBlockVisuals} from '../src/leveldb/blockVisuals.js';
import {LittleEndianNbtWriter,TAG} from '../src/nbt/littleEndianNbt.js';
import {buildMcstructureBinary} from '../src/exporter/mcstructureExporter.js';

const b=(name,states={},extra={})=>({id:'minecraft:'+name,x:0,y:0,z:0,states,...extra});
const lookup=blocks=>{const map=new Map(blocks.map(b=>[`${b.x},${b.y},${b.z}`,b]));return(x,y,z)=>map.get(`${x},${y},${z}`)||null;};
const drain=job=>{let step;do{step=job.next();}while(!step.done);return step.value;};
const rgba=spec=>drawPixelTile(spec);

test('native artwork contains single-pixel detail at 32px across representative materials',()=>{
  assert.equal(TILE_SIZE,32);
  for(const name of ['stone','cobblestone','oak_planks','birch_log','diamond_ore','red_wool','glass','oak_leaves','water','chest','redstone_wire']){
    const spec=getOriginalAppearance(b(name)).faces[0],pixels=rgba(spec);assert.equal(pixels.length,4096);let detailed=0;
    for(let y=0;y<32;y+=2)for(let x=0;x<32;x+=2){const base=Array.from(pixels.subarray((y*32+x)*4,(y*32+x)*4+4));if([[1,0],[0,1],[1,1]].some(([dx,dy])=>base.some((v,c)=>pixels[((y+dy)*32+x+dx)*4+c]!==v)))detailed++;}
    assert.ok(detailed>0,name+' has no native fine detail');assert.deepEqual(rgba(spec),pixels);
  }
});

test('all catalog assignments and individual visual states paint at native resolution',()=>{
  const specs=new Map(),hashes=new Set();
  for(const entry of VANILLA_BLOCKS){const defaults=sampleStates(entry);for(const states of [defaults,...entry.properties.flatMap(name=>(BLOCK_PROPERTIES[name]||[]).map(value=>({...defaults,[name]:value})))]){
    const block=b(entry.id.slice(10),states);for(const spec of getOriginalAppearance(block).faces)specs.set(JSON.stringify(spec),spec);
    for(const part of getBlockModel(block).parts)for(const spec of part.appearance?.faces||[])specs.set(JSON.stringify(spec),spec);
  }}
  for(const spec of specs.values()){const pixels=rgba(spec);assert.equal(pixels.length,4096);hashes.add(createHash('sha256').update(pixels).digest('hex'));}
  assert.ok(specs.size>900);assert.ok(hashes.size>700);
  const pages=new TexturePages();for(const spec of specs.values())pages.allocate(spec);assert.ok(pages.stats().pages<=8);assert.ok(pages.stats().estimatedGpuBytesPerContext<12*1048576);pages.dispose();
});

test('texture pages reuse identical faces and bound complete mipmapped array layers',()=>{
  const pages=new TexturePages(),spec={pattern:'stone',color:'#8b9392'};
  const tile=pages.allocate(spec);assert.equal(pages.allocate({...spec}),tile);
  for(let i=0;i<257;i++)pages.allocate({pattern:'stone',color:'#'+(0x100000+i).toString(16)});
  assert.equal(pages.stats().pages,2);assert.equal(pages.pages[0].texture.image.depth,256);assert.equal(pages.pages[0].texture.image.width,32);assert.equal(pages.pages[0].texture.generateMipmaps,true);
  assert.equal(pages.pages[0].texture.image.data.byteLength,1048576);assert.equal(pages.stats().estimatedGpuBytesPerContext,2795520);
  const texture=pages.pages[0].texture;let released=false;texture.addEventListener('dispose',()=>released=true);pages.dispose();assert.equal(released,true);
});

test('meshes split quads across pages without changing texture assignments or indices',()=>{
  const tiles=Array.from({length:258},(_,i)=>({pattern:'stone',color:'#'+(0x200000+i).toString(16)}));
  const groups={layer:'opaque',positions:new Float32Array(6*12),normals:new Float32Array(6*12),uvs:new Float32Array(6*8),colors:new Float32Array(6*12).fill(1),tileIds:new Uint16Array(6*4),indices:new Uint16Array(6*6)};
  const assignments=[0,1,255,256,128,257];
  for(let face=0;face<6;face++){const x=face*2;groups.positions.set([x,0,0,x+1,0,0,x+1,1,0,x,1,0],face*12);groups.tileIds.fill(assignments[face],face*4,face*4+4);groups.indices.set([0,1,2,0,2,3].map(i=>i+face*4),face*6);}
  const meshes=drain(createMeshesFromDataJob({tiles,groups:[groups]}));assert.ok(meshes.length>=2);
  let faces=0;for(const mesh of meshes){const geometry=mesh.geometry,positions=geometry.getAttribute('position'),layers=geometry.getAttribute('tileLayer');assert.ok(geometry.index.array.every(i=>i<positions.count));
    for(let vertex=0;vertex<positions.count;vertex+=4){const face=positions.getX(vertex)/2,expected=rgba(tiles[assignments[face]]),offset=layers.getX(vertex)*4096;assert.deepEqual(mesh.material.map.image.data.subarray(offset,offset+4096),new Uint8Array(expected));faces++;}}
  assert.equal(faces,6);disposeChunkMeshes(meshes);
});

test('hanging signs have chains and correct wall/ceiling variants instead of a standing post',()=>{
  const ceiling=getBlockModel(b('oak_hanging_sign',{hanging:1,attached_bit:1,ground_sign_direction:3})),wall=getBlockModel(b('oak_hanging_sign',{hanging:0,facing_direction:3}));
  assert.equal(ceiling.parts.filter(p=>p.quad).length,4);assert.equal(wall.parts.filter(p=>p.quad).length,4);assert.equal(ceiling.parts.filter(p=>p.box).length,1);assert.equal(wall.parts.filter(p=>p.box).length,3);
  assert.equal(ceiling.angle,-3*Math.PI/8);assert.equal(wall.angle,Math.PI);
  const data=drain(createMeshDataJob([b('oak_hanging_sign',{hanging:1,attached_bit:1})]));for(const group of data.groups)assert.ok(group.positions.every(Number.isFinite));
});

test('stairs derive connected corners from same-height neighbors and respect explicit saved shapes',()=>{
  const stair=b('oak_stairs',{'minecraft:cardinal_direction':'north'}),front=b('oak_stairs',{'minecraft:cardinal_direction':'west'},{z:-1}),back={...front,z:1};
  const outer=getBlockModel(stair,lookup([front]));assert.equal(outer.parts[1].box[3],.5);assert.equal(outer.parts.length,2);
  assert.equal(getBlockModel(stair,lookup([back])).parts.length,3);
  assert.equal(getBlockModel({...stair,states:{...stair.states,'minecraft:corner':'none'}},lookup([back])).parts.length,2);
  assert.equal(getBlockModel(stair,lookup([{...back,states:{...back.states,upside_down_bit:1}}])).parts.length,2);
});

test('saved chest pairing controls joins and complete chest faces use the full texture extent',()=>{
  const states={facing_direction:2},right=b('chest',states,{x:1});
  const single=b('chest',states,{visual:{chest:{paired:false}}}),paired=b('chest',states,{visual:{chest:{paired:true,pairX:1,pairZ:0}}});
  assert.equal(getBlockModel(single,lookup([right])).parts[0].box[3],.9375);assert.equal(getBlockModel(paired,lookup([right])).parts[0].box[3],1);
  const data=drain(createMeshDataJob([single]));const uvs=data.groups.flatMap(g=>Array.from(g.uvs));assert.ok(uvs.includes(0));assert.ok(uvs.includes(1));
});

test('bed colours and door hinge artwork do not modify saved block states',()=>{
  const bed=b('bed',{head_piece_bit:1},{visual:{bed:{color:'lime'}}}),before=JSON.stringify(bed.states),lime=getOriginalAppearance(bed),red=getOriginalAppearance(b('bed',{head_piece_bit:1}));
  assert.notDeepEqual(lime.faces,red.faces);assert.equal(JSON.stringify(bed.states),before);
  const door=b('wooden_door',{upper_block_bit:0,door_hinge_bit:0}),faces=getOriginalAppearance(door).faces;
  const front=rgba(faces[5]),back=rgba(faces[4]);for(let y=0;y<32;y++)for(let x=0;x<32;x++)assert.deepEqual(front.subarray((y*32+x)*4,(y*32+x)*4+4),back.subarray((y*32+31-x)*4,(y*32+32-x)*4));
});

test('lantern metal frames remain shaded while their windows use emissive material',()=>{
  const floor=getBlockModel(b('lantern')),hanging=getBlockModel(b('soul_lantern',{hanging:1}));
  assert.ok(floor.parts.length>2);assert.ok(floor.parts.some(p=>p.appearance?.layer==='emissive'));assert.ok(floor.parts.some(p=>p.appearance?.layer==='opaque'));
  assert.equal(hanging.parts[0].box[1]-floor.parts[0].box[1],.25);
});

test('visual metadata retains bed colour and pairing without retaining items or altering export',()=>{
  const writer=new LittleEndianNbtWriter();writer.writeRootCompound('',{id:{type:TAG.STRING,value:'Bed'},x:{type:TAG.INT,value:0},y:{type:TAG.INT,value:1},z:{type:TAG.INT,value:0},color:{type:TAG.BYTE,value:5}});
  writer.writeRootCompound('',{id:{type:TAG.STRING,value:'Chest'},x:{type:TAG.INT,value:1},y:{type:TAG.INT,value:1},z:{type:TAG.INT,value:0},pairx:{type:TAG.INT,value:2},pairz:{type:TAG.INT,value:0},Items:{type:TAG.LIST,value:{itemType:TAG.COMPOUND,items:[]}}});
  const visuals=readBlockVisuals(writer.getBytes(),0,0);assert.equal(visuals['0,1,0'].bed.color,'lime');assert.equal(visuals['1,1,0'].chest.pairX,2);assert.equal(JSON.stringify(visuals).includes('Items'),false);
  const blocks=[b('bed',{head_piece_bit:1})],bounds={minX:0,minY:0,minZ:0,sizeX:2,sizeY:2,sizeZ:2},before=buildMcstructureBinary(blocks,bounds).bytes;
  blocks[0].visual=visuals['0,1,0'];getBlockModel(blocks[0]);getOriginalAppearance(blocks[0]);assert.deepEqual(buildMcstructureBinary(blocks,bounds).bytes,before);
});
