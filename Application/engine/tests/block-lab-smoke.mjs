import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';

const base=process.env.BLOCK_LAB_URL||'http://127.0.0.1:9999/block-lab.html';
const browser=await openBrowser(base);
const {evaluate,send}=browser;
async function until(expression,timeout=25000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await until('!!window.blockLab?.world?.engine && document.querySelector("#world-loading").hidden');
  assert.equal(await evaluate('window.blockLab.world.engine.meshOptions.ambientOcclusion'),true);
  assert.equal(await evaluate('document.querySelector("#pack")'),null);
  assert.ok(await evaluate('window.blockLab.world.engine.chunkMeshPool.size>0'));
  const overview=await browser.screenshot('world-original32');
  const before=await evaluate('({...window.blockLab.world.engine.player})');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});await delay(200);await send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
  const after=await evaluate('({...window.blockLab.world.engine.player})');assert.ok(Math.hypot(after.x-before.x,after.z-before.z)>.1);
  await evaluate('document.querySelector("[data-viewpoint=walk]").click()');assert.equal(await evaluate('window.blockLab.world.walking'),true);
  await evaluate('document.querySelector("[data-viewpoint=cabin]").click()');await delay(200);await browser.screenshot('cabin-original32');
  await evaluate('document.querySelector("#gallery-tab").click()');
  await until('!!document.querySelector("#block-grid").dataset.ready && document.querySelectorAll(".block-card").length===72');
  assert.equal(await evaluate('window.blockLab.entries.length'),1466);
  const gallery=await browser.screenshot('gallery-original32');
  await evaluate('document.querySelector("#block-search").value="chest";document.querySelector("#block-search").dispatchEvent(new Event("input"))');
  await until('document.querySelectorAll(".block-card").length>0 && [...document.querySelectorAll(".block-card")].every(card=>card.dataset.id.includes("chest"))');
  await evaluate('[...document.querySelectorAll(".block-card")].find(card=>card.dataset.id==="minecraft:chest").click()');
  assert.equal(await evaluate('document.querySelector("#block-inspector").open'),true);
  assert.equal(await evaluate('document.querySelectorAll("#face-textures canvas").length'),6);
  await browser.screenshot('chest-inspector');
  await evaluate('document.querySelector("#close-inspector").click();document.querySelector("#block-search").value="wooden_door";document.querySelector("#block-search").dispatchEvent(new Event("input"))');
  await until('document.querySelector(".block-card")?.dataset.id==="minecraft:wooden_door"');
  await evaluate('document.querySelector(".block-card").click()');
  const closed=await evaluate('document.querySelector("#inspector-canvas").toDataURL()');
  await evaluate('(()=>{const select=document.querySelector("select[aria-label=upper_block_bit]");select.value="1";select.dispatchEvent(new Event("change"));})()');
  const upper=await evaluate('document.querySelector("#inspector-canvas").toDataURL()');assert.notEqual(closed,upper);
  await evaluate('document.querySelector("#close-inspector").click();document.querySelector("#clear-filters").click()');
  await until('document.querySelectorAll(".block-card").length===72');
  await evaluate('document.querySelector("#next-page").click()');await until('document.querySelector("#page-number").textContent.startsWith("2 /" )');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(150);
  assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true);
  await browser.screenshot('gallery-mobile');
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['WebGL world','new artwork by default','old artwork selector removed','keyboard movement','ground viewpoint','catalog gallery','name search','state inspector','upper door artwork','pagination','mobile layout','no uncaught exceptions'],screenshots:browser.profile,overview,gallery}));
}catch(error){
  console.error(JSON.stringify({loading:await evaluate('document.querySelector("#world-loading")?.textContent'),status:await evaluate('window.blockLab?.world?{queue:window.blockLab.world.engine.chunkLoadQueue.length,jobs:window.blockLab.world.engine.meshJobs.size,chunks:window.blockLab.world.engine.chunkMeshPool.size}:null'),exceptions:browser.exceptions,screenshot:await browser.screenshot('failure')}));
  throw error;
}finally{browser.close();}
