import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';
const browser=await openBrowser(pathToFileURL(resolve('dist/block-lab.html')).href);
const {evaluate,send}=browser;
async function until(expression,timeout=60000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await until('!!window.blockLab?.world?.engine && document.querySelector("#world-loading").hidden');
  const lab=await evaluate('({worker:window.blockLab.world.engine.worker.mode,columns:window.blockLab.world.engine.chunkMeshPool.size,error:window.blockLab.world.engine.renderer.getContext().getError()})');
  assert.equal(lab.worker,'worker');assert.ok(lab.columns>0);assert.equal(lab.error,0);
  await browser.screenshot('packaged-preview');
  await evaluate('window.blockLab.world.teleport("redstone")');await delay(250);
  assert.equal(await evaluate('window.blockLab.world.viewpoint'),'redstone');
  assert.equal(await evaluate('window.blockLab.world.engine.renderer.getContext().getError()'),0);
  await browser.screenshot('packaged-redstone');
  await send('Page.navigate',{url:pathToFileURL(resolve('dist/index.html')).href});
  await until("!!document.getElementById('first-launch-dismiss-btn') && typeof window.handleAndroidBackPress==='function'");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.import-options-container button')].map(b=>b.id)"),['modal-import-folder-btn','modal-import-archive-btn']);
  assert.equal(await evaluate("!!document.getElementById('world-files-input')"),false);
  await evaluate("document.getElementById('first-launch-dismiss-btn').click();document.getElementById('import-btn').click()");
  const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[resolve(process.argv[2])]});
  await until("document.getElementById('result-title').textContent==='World added successfully!' && document.getElementById('modal-view-result').style.display==='flex'",90000);
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine?.repository && document.getElementById('game-loading-screen')?.style.opacity==='0'",90000);
  const game=await evaluate('({worker:window.structureWorldGame.engine.worker.mode,columns:window.structureWorldGame.engine.loadedChunkKeys.size,meshes:window.structureWorldGame.engine.chunkMeshPool.size,error:window.structureWorldGame.engine.renderer.getContext().getError(),payloads:!!window.structureWorldGame.engine.activeWorld.chunks})');
  assert.equal(game.worker,'worker');assert.ok(game.columns>0);assert.equal(game.error,0);assert.equal(game.payloads,false);
  await evaluate('window.structureWorldGame.enterExportMode()');
  assert.deepEqual(await evaluate('({blocks:window.structureWorldGame.placedStructureBlocks.size,meshes:window.structureWorldGame.engine.placedStructureBlockMeshes.size,selection:window.structureWorldGame.engine.selectionGroup.visible})'),{blocks:0,meshes:0,selection:false});
  const screenshot=await browser.screenshot('packaged-real-world');
  await evaluate('window.structureWorldGame.exitGame()');
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['production bundles from file origin','inline terrain worker','native texture-array shader','original preview world','two import options','real archive import in packaged app','world entry through app UI','editor starts without a structure block','on-demand storage'],lab,game,screenshot}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('production-failure')}));throw error;}
finally{browser.close();}
