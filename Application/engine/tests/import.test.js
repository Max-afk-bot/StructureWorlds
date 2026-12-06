import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAndExtractWorld,readDirectoryHandleRecursive} from '../src/importer/worldValidator.js';
import {MAX_WORLD_BYTES,MAX_WORLD_FILES} from '../src/importer/importLimits.js';
import {getNativeTempFileList} from '../src/bridge/androidBridge.js';
import {decodeSection} from '../src/leveldb/subChunkDecoder.js';
import {worldArchive,worldEntries,uniformSection,folderFiles} from './importFixtures.js';
import {zipSync,strToU8} from 'fflate';

test('single metadata files and folders without terrain never report success',async()=>{
  const file=folderFiles()[0],progress=[];
  await assert.rejects(validateAndExtractWorld(file),/complete world folder/);
  await assert.rejects(validateAndExtractWorld([file],n=>progress.push(n)),/No saved terrain/);
  assert.ok(!progress.includes(100));
});

test('empty or unreadable terrain is rejected for both archives and folders',async()=>{
  for(const sections of [[],[{y:0,bytes:new Uint8Array([9,1,0,2])}]]){
    const progress=[];
    await assert.rejects(validateAndExtractWorld(new File([worldArchive(sections)],'world.mcworld'),n=>progress.push(n)),/No readable saved Overworld terrain/);
    await assert.rejects(validateAndExtractWorld(folderFiles(worldEntries(sections))),/No readable saved Overworld terrain/);
    assert.ok(!progress.includes(100));
  }
});

test('worlds import without optional name/icon files and keep custom block identifiers',async()=>{
  const entries=worldEntries([{y:0,bytes:uniformSection(0,'max:test_block')}]);delete entries['levelname.txt'];
  const world=await validateAndExtractWorld(folderFiles(entries));
  assert.ok(world.chunks['0,0']);assert.deepEqual(world.importWarnings,[]);
  assert.equal(decodeSection(world.chunks['0,0'].subChunks[0].bytes,0).layers[0].palette[0].id,'max:test_block');
});

test('partially readable worlds import with a note and retain unreadable source sections',async()=>{
  const broken=new Uint8Array([9,1,0,2]);
  const world=await validateAndExtractWorld(new File([worldArchive([{y:0,bytes:broken},{y:1,bytes:uniformSection(1)}])],'partial.mcworld'));
  assert.equal(world.chunks['0,0'].subChunks.length,2);assert.equal(world.importWarnings.length,1);
  assert.deepEqual(world.chunks['0,0'].subChunks[0].bytes,broken);
});

test('a readable section is sufficient; import does not reject later unsupported sections',async()=>{
  const world=await validateAndExtractWorld(new File([worldArchive([{y:0,bytes:uniformSection()},{y:1,bytes:new Uint8Array([255])}])],'partial.mcworld'));
  assert.equal(world.chunks['0,0'].subChunks.length,2);
});

test('valid saved empty sections are accepted',async()=>{
  const world=await validateAndExtractWorld(new File([worldArchive([{y:0,bytes:new Uint8Array([9,0,0])}])],'empty-saved-section.mcworld'));
  assert.equal(world.chunks['0,0'].subChunks.length,1);
});

test('multiple world roots cannot mix metadata and terrain in archives or folder selections',async()=>{
  const entries={};
  for(const [root,id]of [['WorldA','minecraft:stone'],['WorldB','minecraft:gold_block']]){
    for(const[path,bytes]of Object.entries(worldEntries([{y:0,bytes:uniformSection(0,id)}])))entries[root+'/'+path]=bytes;
  }
  await assert.rejects(validateAndExtractWorld(new File([zipSync(entries)],'worlds.zip')),/more than one Minecraft world/);
  await assert.rejects(validateAndExtractWorld(folderFiles(entries)),/more than one Minecraft world/);
});

test('wrapped worlds ignore unrelated database and name files outside their root',async()=>{
  const entries={};
  for(const[path,bytes]of Object.entries(worldEntries()))entries['WorldA/'+path]=bytes;
  entries['other/000001.log']=worldEntries([{y:0,bytes:uniformSection(0,'minecraft:gold_block')}])['db/000001.log'];
  entries['other/levelname.txt']=strToU8('Wrong name');
  const world=await validateAndExtractWorld(new File([zipSync(entries)],'world.zip'));
  assert.equal(world.name,'Import fixture');
  assert.equal(decodeSection(world.chunks['0,0'].subChunks[0].bytes,0).layers[0].palette[0].id,'minecraft:stone');
});

test('single-world backups retain old metadata and flat database compatibility',async()=>{
  const entries=worldEntries();entries['level.dat_old']=entries['level.dat'];delete entries['level.dat'];
  entries['000001.log']=entries['db/000001.log'];delete entries['db/000001.log'];
  const world=await validateAndExtractWorld(new File([zipSync(entries)],'flat.zip'));
  assert.ok(world.chunks['0,0']);
});

test('folder byte/count limits reject before file contents are read',async()=>{
  let reads=0;const large={name:'level.dat',size:MAX_WORLD_BYTES+1,arrayBuffer(){reads++;throw Error('Must not read');}};
  await assert.rejects(validateAndExtractWorld([large]),/100 MB/);
  await assert.rejects(validateAndExtractWorld(Array(MAX_WORLD_FILES+1).fill({...large,size:0})),/10,000/);
  assert.equal(reads,0);
});

test('directory enumeration shares its metadata budget across subfolders',async()=>{
  let reads=0;
  const item=name=>({kind:'file',name,getFile:async()=>({name,size:60*1024*1024,arrayBuffer(){reads++;}})});
  const child={kind:'directory',name:'db',async *values(){yield item('000001.ldb');}};
  const root={kind:'directory',name:'world',async *values(){yield item('level.dat');yield child;}};
  await assert.rejects(readDirectoryHandleRecursive(root),/100 MB/);assert.equal(reads,0);
});

test('native preflight errors reach the caller before requesting file bytes',async()=>{
  const previous=globalThis.window;let reads=0;
  try{
    globalThis.window={AndroidNative:{getTempWorldFileList:()=>JSON.stringify({error:'World too large: 100 MB limit.'}),getTempWorldFileBase64(){reads++;}}};
    await assert.rejects(getNativeTempFileList(),/100 MB/);assert.equal(reads,0);
    window.AndroidNative.getTempWorldFileList=()=>JSON.stringify(['level.dat','db/000001.log']);
    assert.deepEqual(await getNativeTempFileList(),['level.dat','db/000001.log']);
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
