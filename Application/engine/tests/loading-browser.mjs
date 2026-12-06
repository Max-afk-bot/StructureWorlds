import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';
const base=process.env.APP_URL||'http://127.0.0.1:9999';
const browser=await openBrowser(base+'/package.json');const {evaluate,send}=browser;
async function until(expression,timeout=60000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw new Error('Timed out: '+expression);}
try{
  // Seed the previous schema before the app opens IndexedDB.
  await evaluate(`new Promise((resolve,reject)=>{const r=indexedDB.open('WorldEditorAppDB',2);r.onupgradeneeded=()=>{const db=r.result,w=db.createObjectStore('worlds',{keyPath:'id'});w.createIndex('type','type');w.createIndex('dateAdded','dateAdded');const s=db.createObjectStore('structures',{keyPath:'id'});s.createIndex('dateExported','dateExported');w.put({id:'migration',name:'Migration fixture',type:'imported',dateAdded:0,terrainParserVersion:5,chunks:{'0,0':{subChunks:[{y:0,bytes:new Uint8Array([9,0,0])}]}},dbFiles:{'CURRENT':new Uint8Array([1,2,3])}});};r.onsuccess=()=>{r.result.close();resolve();};r.onerror=()=>reject(r.error);})`);
  await send('Page.navigate',{url:base});
  await until("!!document.querySelector('#first-launch-dismiss-btn') && typeof window.handleAndroidBackPress==='function'");
  await evaluate("document.querySelector('#first-launch-dismiss-btn').click()");
  const migrated=await evaluate(`(async()=>{const s=await import('/src/storage/worldStorage.js'),all=await s.getAllImportedWorlds(),world=await s.getImportedWorld('migration');return {metadata:all[0],world,chunk:await s.getWorldChunk('migration','0,0'),source:Array.from((await s.getWorldSourceFiles('migration')).CURRENT)};})()`);
  assert.equal(migrated.metadata.chunks,undefined);assert.equal(migrated.metadata.chunkIndex,undefined);assert.equal(migrated.metadata.dbFiles,undefined);
  assert.deepEqual(migrated.world.chunkIndex,{'0,0':[0]});assert.deepEqual(migrated.source,[1,2,3]);assert.equal(migrated.chunk.subChunks[0].y,0);
  const fixture=process.argv[2];if(!fixture)throw Error('Pass copied .mcworld fixture path.');
  await evaluate("document.getElementById('import-btn').click()");
  const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("document.getElementById('result-title').textContent==='World added successfully!' && document.getElementById('modal-view-result').style.display==='flex'",90000);
  const opened=await evaluate(`(async()=>{const s=await import('/src/storage/worldStorage.js'),{StructureWorldGame}=await import('/src/game/structureWorldGame.js');const worlds=await s.getAllImportedWorlds(),metadata=worlds.find(w=>w.id!=='migration');const world=await s.getImportedWorld(metadata.id);if(world.chunks||world.dbFiles)throw Error('World opened all payloads');window.loadingTestGame=new StructureWorldGame();const started=performance.now();await window.loadingTestGame.enterGame(world);return {columns:Object.keys(world.chunkIndex).length,loadMs:Math.round(performance.now()-started),worker:window.loadingTestGame.engine.worker.mode};})()`);
  assert.ok(opened.columns>0);assert.equal(opened.worker,'worker');
  await until('window.loadingTestGame.engine.chunkMeshPool.size>0');
  await delay(2000);
  const screenshot=await browser.screenshot('real-world-loading');
  const stats=await evaluate(`(()=>{const e=window.loadingTestGame.engine,gl=e.renderer.getContext();return {meshColumns:e.chunkMeshPool.size,geometryBytes:e.meshBytes,decodedBytes:e.repository.sections.bytes,rawBytes:e.repository.raw.bytes,errors:[...e.repository.errors.values()].map(e=>e.message),drawCalls:e.renderer.info.render.calls,triangles:e.renderer.info.render.triangles,glError:gl.getError(),worldHasPayloads:!!e.activeWorld.chunks,queue:e.chunkLoadQueue.length};})()`);
  assert.equal(stats.glError,0);assert.equal(stats.errors.length,0);assert.equal(stats.worldHasPayloads,false);assert.ok(stats.geometryBytes<=64*1048576);assert.ok(stats.decodedBytes<=16*1048576);assert.ok(stats.rawBytes<=8*1048576);
  const selection=await evaluate(`(async()=>{const e=window.loadingTestGame.engine,key=[...e.loadedChunkKeys][0],[cx,cz]=key.split(',').map(Number),y=e.repository.index[key][0];const bounds={minX:cx*16,minY:y*16,minZ:cz*16,sizeX:16,sizeY:16,sizeZ:16};const blocks=await e.readBlocksInBox(bounds,{requireComplete:true});const {buildMcstructureBinary,parseMcstructureBinary}=await import('/src/exporter/mcstructureExporter.js');const result=buildMcstructureBinary(blocks,bounds,'real-world.mcstructure');return {read:blocks.length,decoded:parseMcstructureBinary(result.bytes).blocks.length,bytes:result.bytes.length};})()`);
  assert.equal(selection.read,selection.decoded);
  await evaluate('window.loadingTestGame.engine.setRenderDistance(20)');await delay(1500);
  const distance20=await evaluate('({queued:window.loadingTestGame.engine.chunkLoadQueue.length,meshBytes:window.loadingTestGame.engine.meshBytes,worker:window.loadingTestGame.engine.worker.mode})');
  assert.ok(distance20.meshBytes<=64*1048576);
  await evaluate(`(async()=>{const g=window.loadingTestGame,s=await import('/src/storage/worldStorage.js'),metadata=(await s.getAllImportedWorlds()).find(w=>w.id!=='migration');window.cancelTestWorld=await s.getImportedWorld(metadata.id);window.cancelledWorldLoad=g.enterGame({...window.cancelTestWorld,terrainParserVersion:4});})()`);
  await until('!!window.loadingTestGame.loadingWorker');
  await evaluate(`(async()=>{const g=window.loadingTestGame;await g.exitGame();await g.enterGame(window.cancelTestWorld);await window.cancelledWorldLoad;if(g.engine.activeWorldId!==window.cancelTestWorld.id||!g.engine.repository)throw Error('Cancelled import replaced the newer world');})()`);
  await evaluate(`(async()=>{await window.loadingTestGame.exitGame();const s=await import('/src/storage/worldStorage.js');await s.deleteWorldFromStorage('migration');if(await s.getImportedWorld('migration')||await s.getWorldChunk('migration','0,0')||await s.getWorldSourceFiles('migration'))throw Error('Delete left source or chunks');})()`);
  assert.equal(await evaluate('window.loadingTestGame.engine.worker'),null);
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['v2 storage migration','metadata-only lists and open','real archive import','background terrain worker','real world WebGL rendering','raw/decoded/GPU byte budgets','saved selection binary round-trip','distance 20 scheduling','cancelled refresh cannot replace a newer world','exit releases terrain','delete payloads and source'],opened,stats,selection,distance20,screenshot}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,screenshot:await browser.screenshot('loading-failure')}));throw error;}
finally{browser.close();}
