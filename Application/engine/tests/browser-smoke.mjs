import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const profile=await mkdtemp(join(tmpdir(),'structureworld-browser-'));
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:['ignore','pipe','pipe']});
let chrome,socket;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  for(let i=0;i<60;i++) {
    try { if((await fetch('http://127.0.0.1:4173')).ok)break; }catch{}
    if(i===59)throw Error('Vite did not start.');
    await delay(100);
  }
  chrome=spawn('/usr/bin/chromium',[
    '--headless','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check',
    '--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=0',
    '--host-resolver-rules=MAP *.youtube.com ~NOTFOUND, MAP *.youtube-nocookie.com ~NOTFOUND',
    `--user-data-dir=${profile}`,'about:blank'
  ],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{
    let output='';const timeout=setTimeout(()=>reject(Error('Chromium did not start: '+output.slice(-1000))),20000);
    chrome.stderr.on('data',chunk=>{output+=chunk;const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timeout);resolve(match[1]);}});
    chrome.on('exit',code=>{clearTimeout(timeout);reject(Error('Chromium exited: '+code+' '+output.slice(-1000)));});
  });
  const port=new URL(endpoint).port;
  const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map(),exceptions=[];
  socket.onmessage=event=>{
    const message=JSON.parse(event.data);
    if(message.id){const p=pending.get(message.id);pending.delete(message.id);message.error?p.reject(Error(JSON.stringify(message.error))):p.resolve(message.result);}
    if(message.method==='Runtime.exceptionThrown')exceptions.push(message.params.exceptionDetails);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{const seq=++id;pending.set(seq,{resolve,reject});socket.send(JSON.stringify({id:seq,method,params}));});
  const evaluate=async(expression)=>{
    const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send('Page.enable');await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:960,height:540,deviceScaleFactor:1,mobile:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
  await send('Page.navigate',{url:'http://127.0.0.1:4173'});
  for(let i=0;i<60;i++){await delay(100);if(await evaluate("!!document.getElementById('first-launch-dismiss-btn') && typeof window.handleAndroidBackPress==='function'"))break;}
  assert.equal(await evaluate("document.querySelector('#app-header-title').textContent"),'WORLD EDITOR');
  await evaluate("document.getElementById('first-launch-dismiss-btn').click()");
  await evaluate(`(async()=>{
    const {StructureWorldGame}=await import('/src/game/structureWorldGame.js');
    const blocks=[];
    for(let x=0;x<16;x++)for(let z=0;z<16;z++)blocks.push({id:'minecraft:grass_block',states:{},x,y:0,z});
    ['minecraft:chest','minecraft:oak_stairs','minecraft:oak_slab','minecraft:oak_door','minecraft:glass','minecraft:poppy','minecraft:oak_fence','minecraft:water'].forEach((id,i)=>blocks.push({id,states:{facing_direction:i%4+2},x:i+2,y:1,z:6}));
    window.testGame=new StructureWorldGame();
    const {TERRAIN_PARSER_VERSION}=await import('/src/leveldb/bedrockLevelDbReader.js');
    await window.testGame.enterGame({id:'smoke',name:'Test world',chunks:{'0,0':blocks},terrainParserVersion:TERRAIN_PARSER_VERSION,playerX:8,playerY:5,playerZ:13});
    window.testGame.engine.player.pitch=-.3;window.testGame.engine.updateCameraTransform();
  })()`);
  await delay(1200);
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  const screenshotPath=join(profile,'world.png');await writeFile(screenshotPath,Buffer.from(screenshot.data,'base64'));
  assert.equal(await evaluate('window.testGame.engine.hasRealChunks'),true);
  const editorState=()=>evaluate(`(()=>{const g=window.testGame;return {blocks:g.placedStructureBlocks.size,meshes:g.engine.placedStructureBlockMeshes.size,selection:g.engine.selectionGroup.visible,placed:g.structureBlockPlaced,position:g.structureBlockPos,slot:g.selectedSlot};})()`);
  const emptyEditor={blocks:0,meshes:0,selection:false,placed:false,position:null,slot:'hand'};
  await evaluate('window.testGame.enterExportMode()');assert.deepEqual(await editorState(),emptyEditor);
  await evaluate('window.testGame.enterPreviewMode();window.testGame.enterExportMode()');assert.deepEqual(await editorState(),emptyEditor);
  await evaluate(`(()=>{const g=window.testGame,raycast=g.engine.raycastCrosshair;document.getElementById('hotbar-slot-structure').click();g.engine.raycastCrosshair=()=>({type:'terrain',placePos:{x:0,y:1,z:0}});try{g.handleCrosshairTap();}finally{g.engine.raycastCrosshair=raycast;}})()`);
  assert.equal((await editorState()).blocks,1);assert.equal((await editorState()).meshes,1);
  await evaluate('window.testGame.enterPreviewMode();window.testGame.enterExportMode()');
  assert.deepEqual(await editorState(),{blocks:1,meshes:1,selection:true,placed:true,position:{x:0,y:1,z:0},slot:'hand'});
  await evaluate('window.testGame.breakStructureBlock({x:0,y:1,z:0});window.testGame.enterPreviewMode();window.testGame.enterExportMode()');assert.deepEqual(await editorState(),emptyEditor);
  await evaluate(`(()=>{const g=window.testGame;g.enterExportMode();g.placeStructureBlock(0,0,0);g.openStructureBlockDialog();document.getElementById('stepper-x-val').value=12;document.getElementById('stepper-x-val').dispatchEvent(new Event('input'));document.getElementById('sb-offset-x').value=1;document.getElementById('sb-offset-x').dispatchEvent(new Event('input'));})()`);
  assert.deepEqual(await evaluate('window.testGame.selectionBounds'),{minX:1,minY:0,minZ:0,sizeX:12,sizeY:16,sizeZ:16});
  await delay(600);
  const dialog=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(profile,'selection.png'),Buffer.from(dialog.data,'base64'));
  await evaluate('window.testGame.executeStructureExport()');
  assert.equal(await evaluate("document.getElementById('export-success-view').style.display"),'flex');
  const saved=await evaluate(`(async()=>{const {getAllExportedStructures}=await import('/src/storage/worldStorage.js');const s=(await getAllExportedStructures())[0];const {parseMcstructureBinary}=await import('/src/exporter/mcstructureExporter.js');const p=parseMcstructureBinary(new Uint8Array(await s.blob.arrayBuffer()));return {count:p.blocks.length,id:p.blocks.find(b=>b.id==='minecraft:chest')?.id,record:s};})()`);
  assert.ok(saved.count>0);assert.equal(saved.id,'minecraft:chest');
  await evaluate('window.testGame.handleBackPress();window.AndroidNative={saveStructureFile:()=>false};window.testGame.executeStructureExport()');
  assert.ok((await evaluate("document.getElementById('dest-file-name-1').textContent")).includes('failed'));
  await evaluate('delete window.AndroidNative');
  await evaluate(`(async()=>{const {getAllExportedStructures}=await import('/src/storage/worldStorage.js');await window.testGame.exitGame();await window.testGame.enterStructurePreview((await getAllExportedStructures())[0]);})()`);
  await delay(600);
  assert.equal(await evaluate('window.testGame.currentMode'),'structure-preview');
  assert.equal(await evaluate("document.getElementById('game-pause-menu').style.display"),'none');
  assert.equal(await evaluate("document.getElementById('editor-hotbar').style.display"),'none');
  const preview=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(profile,'saved-preview.png'),Buffer.from(preview.data,'base64'));
  await evaluate(`(async()=>{
    await window.testGame.exitGame();
    const {zipSync,strToU8}=await import('/node_modules/fflate/esm/browser.js');
    const {TAG,LittleEndianNbtWriter}=await import('/src/nbt/littleEndianNbt.js');
    const writer=new LittleEndianNbtWriter();writer.writeRootCompound('',{name:{type:TAG.STRING,value:'minecraft:stone'},states:{type:TAG.COMPOUND,value:{}}});
    const palette=writer.getBytes(),sub=new Uint8Array(4+palette.length);sub.set([9,1,0,0]);sub.set(palette,4);
    const key=new Uint8Array(10);key[8]=47;
    const batch=new Uint8Array(12+1+1+10+1+sub.length),view=new DataView(batch.buffer);
    view.setBigUint64(0,1n,true);view.setUint32(8,1,true);batch.set([1,10],12);batch.set(key,14);batch[24]=sub.length;batch.set(sub,25);
    const log=new Uint8Array(7+batch.length);new DataView(log.buffer).setUint16(4,batch.length,true);log[6]=1;log.set(batch,7);
    const name='<img src=x onerror="window.importXSS=1">';
    const datWriter=new LittleEndianNbtWriter();datWriter.writeRootCompound('',{LevelName:{type:TAG.STRING,value:name}});
    const data=datWriter.getBytes(),dat=new Uint8Array(data.length+8);new DataView(dat.buffer).setUint32(0,10,true);new DataView(dat.buffer).setUint32(4,data.length,true);dat.set(data,8);
    window.importFixtureEntries={'level.dat':dat,'levelname.txt':strToU8(name),'db/000001.log':log};
    const archive=zipSync(window.importFixtureEntries);
    document.getElementById('import-btn').click();
    const transfer=new DataTransfer();transfer.items.add(new File([archive],'fixture.mcworld'));
    const input=document.getElementById('world-file-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));
  })()`);
  for(let i=0;i<60;i++){await delay(100);if(await evaluate("document.getElementById('result-title').textContent==='World added successfully!' && document.getElementById('modal-view-result').style.display==='flex'"))break;}
  assert.equal(await evaluate("document.getElementById('result-title').textContent"),'World added successfully!');
  assert.equal(await evaluate('typeof window.importXSS'),'undefined');
  assert.equal(await evaluate("document.querySelector('#result-card-preview .world-name').textContent"),'<img src=x onerror="window.importXSS=1">');
  assert.equal(await evaluate(`(async()=>{const {getAllImportedWorlds,getImportedWorld,getWorldChunk}=await import('/src/storage/worldStorage.js');const metadata=(await getAllImportedWorlds())[0];if(metadata.chunks)throw Error('List contains terrain');const world=await getImportedWorld(metadata.id);if(world.chunks||world.dbFiles)throw Error('Open eagerly loads terrain');return (await getWorldChunk(world.chunkStoreId,'0,0')).subChunks.length;})()`),1);
  assert.deepEqual(await evaluate(`(()=>{const modal=document.getElementById('import-modal');return {buttons:[...modal.querySelectorAll('.import-options-container button')].map(b=>b.id),removedInput:!!document.getElementById('world-files-input'),obsoleteTip:modal.textContent.includes('Select Files / level.dat')};})()`),{buttons:['modal-import-folder-btn','modal-import-archive-btn'],removedInput:false,obsoleteTip:false});
  await evaluate(`(()=>{document.getElementById('import-btn').click();const transfer=new DataTransfer();for(const[name,bytes]of Object.entries(window.importFixtureEntries)){const file=new File([bytes],name.split('/').pop());Object.defineProperty(file,'webkitRelativePath',{value:'fixture/'+name});transfer.items.add(file);}const input=document.getElementById('world-folder-input');input.files=transfer.files;input.dispatchEvent(new Event('change'));})()`);
  for(let i=0;i<60;i++){await delay(100);if(await evaluate("document.getElementById('result-title').textContent==='World added successfully!'"))break;}
  assert.equal(await evaluate("document.getElementById('result-title').textContent"),'World added successfully!');
  assert.equal(await evaluate(`(async()=>{const{getAllImportedWorlds}=await import('/src/storage/worldStorage.js');return(await getAllImportedWorlds()).length;})()`),2);
  const rejected=await evaluate(`(async()=>{const g=window.testGame,{getAllExportedStructures}=await import('/src/storage/worldStorage.js');const before=(await getAllExportedStructures()).length;g.engine.loadWorld({id:'damaged',chunks:{'0,0':{subChunks:[{y:0,bytes:new Uint8Array([9,1,0,2])}]}}});g.selectionBounds={minX:0,minY:0,minZ:0,sizeX:16,sizeY:1,sizeZ:16};await g.executeStructureExport();return {before,after:(await getAllExportedStructures()).length,busy:g.exportInProgress};})()`);
  assert.equal(rejected.after,rejected.before);assert.equal(rejected.busy,false);
  await evaluate(`(async()=>{const {TERRAIN_PARSER_VERSION}=await import('/src/leveldb/bedrockLevelDbReader.js');const pending=window.testGame.enterGame({id:'cancelled',name:'Cancelled load',chunks:{},terrainParserVersion:TERRAIN_PARSER_VERSION});await window.testGame.exitGame();await pending;})()`);
  assert.equal(await evaluate("document.getElementById('game-container').style.display"),'none');
  assert.deepEqual(exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['startup','WebGL world render','editor entry without automatic placement','manual placement and mode switching','last removed block stays removed','selection offset and size','export and IndexedDB','native download failure feedback','saved binary preview','archive import','two import options without loose files','folder input import','world-name escaping','metadata-only world lists','damaged terrain cannot export','cancelled loading','no uncaught browser errors'],screenshots:profile}));
} finally {
  socket?.close();chrome?.kill('SIGTERM');vite.kill('SIGTERM');
}
