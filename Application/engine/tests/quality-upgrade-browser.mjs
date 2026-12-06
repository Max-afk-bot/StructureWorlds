import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';
import {TERRAIN_PARSER_VERSION} from '../src/leveldb/bedrockLevelDbReader.js';
const browser=await openBrowser(process.env.APP_URL||'http://127.0.0.1:9999');const {evaluate,send}=browser;
async function until(expression,timeout=90000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await until("!!document.querySelector('#first-launch-dismiss-btn') && typeof window.handleAndroidBackPress==='function'");
  await evaluate("document.querySelector('#first-launch-dismiss-btn').click();document.querySelector('#import-btn').click()");
  const {root}=await send('DOM.getDocument'),{nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[process.argv[2]]});
  await until("document.getElementById('result-title').textContent==='World added successfully!' && document.getElementById('modal-view-result').style.display==='flex'");
  const result=await evaluate(`(async()=>{
    const storage=await import('/src/storage/worldStorage.js'),{StructureWorldGame}=await import('/src/game/structureWorldGame.js');
    let world=await storage.getImportedWorld((await storage.getAllImportedWorlds())[0].id);
    await storage.saveWorldToStorage({...world,terrainParserVersion:6});world=await storage.getImportedWorld(world.id);
    const before=world.terrainParserVersion;window.upgradeGame=new StructureWorldGame();await window.upgradeGame.enterGame(world);
    const after=await storage.getImportedWorld(world.id),column=await storage.getWorldChunk(world.chunkStoreId,'0,-124');
    const bed=column.visuals['15,102,-1970'];
    const meshes=[...window.upgradeGame.engine.chunkMeshPool.values()].flat();
    const native32=meshes.length>0&&meshes.every(mesh=>mesh.material.map.isDataArrayTexture&&mesh.material.map.image.width===32);
    const error=window.upgradeGame.engine.renderer.getContext().getError();await window.upgradeGame.exitGame();
    return {before,after:after.terrainParserVersion,bedColour:bed.bed.color,native32,error,eagerPayloads:!!after.chunks||!!after.dbFiles};
  })()`);
  assert.equal(result.before,6);assert.equal(result.after,TERRAIN_PARSER_VERSION);assert.equal(result.bedColour,'magenta');assert.equal(result.native32,true);assert.equal(result.error,0);assert.equal(result.eagerPayloads,false);
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);console.log(JSON.stringify({passed:true,checks:['older import refresh','appearance metadata persisted','native 32 rendering after refresh','terrain stays on demand'],result}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('upgrade-failure')}));throw error;}
finally{browser.close();}
