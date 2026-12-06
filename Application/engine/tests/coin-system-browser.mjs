import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';
import {worldArchive} from './importFixtures.js';
import {installNativeCoins} from './coinFixtures.js';

const browser=await openBrowser(pathToFileURL(resolve('dist/index.html')).href,{width:390,height:844});
const {evaluate,send}=browser;
async function until(expression){for(let n=0;n<300;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
const balance = n => until(`document.querySelector('[data-coin-count]').textContent==='${n}'`);
try {
  await until("typeof window.handleAndroidBackPress==='function'");
  await balance(10);
  await until("document.getElementById('first-launch-support-modal').classList.contains('open')");
  await evaluate("document.getElementById('first-launch-dismiss-btn').click();document.getElementById('import-btn').click()");
  const fixture=resolve(browser.profile,'paid-export.mcworld');await writeFile(fixture,worldArchive());
  const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine && document.getElementById('game-loading-screen').style.opacity==='0'");
  const openExportMenu = () => evaluate(`(()=>{const g=window.structureWorldGame;g.enterExportMode();if(!g.structureBlockPlaced)g.placeStructureBlock(0,0,0);g.openStructureBlockDialog();g.selectionBounds={minX:0,minY:0,minZ:0,sizeX:1,sizeY:1,sizeZ:1};document.getElementById('do-export-structure-btn').click();})()`);
  const exportOne = async () => {
    await openExportMenu();
    await until("document.getElementById('export-coin-menu').open && !document.getElementById('confirm-coin-export-btn').disabled");
    await evaluate("document.getElementById('confirm-coin-export-btn').click()");
  };
  await evaluate(`(()=>{const engine=window.structureWorldGame.engine,original=engine.readBlocksInBox.bind(engine);engine.readBlocksInBox=(...args)=>{if(!args[1]?.requireComplete)return original(...args);engine.readBlocksInBox=original;window.testExportReadFailed=true;return Promise.reject(Error('Injected read failure'));};})()`);
  await exportOne();
  await until("window.testExportReadFailed && !window.structureWorldGame.exportInProgress && document.getElementById('export-result-modal').style.display==='none'");
  await balance(10);
  for(const expected of [5,0]){
    await exportOne();
    await until("document.getElementById('export-success-view').style.display==='flex' && !window.structureWorldGame.exportInProgress");
    await balance(expected);
    await evaluate("document.getElementById('close-export-result-btn').click()");
  }
  await openExportMenu();
  await until("document.getElementById('export-coin-menu').open && !window.structureWorldGame.exportInProgress");
  await balance(0);
  assert.equal(await evaluate("document.getElementById('confirm-coin-export-btn').disabled"),true);
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),true);
  assert.equal(await evaluate("document.querySelectorAll('#export-coin-menu [data-get-coins]').length"),1);
  assert.equal(await evaluate("document.getElementById('coin-bonus-offer')"),null);
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  for(const expected of [10,20]) {
    await until("!document.getElementById('export-get-coins-btn').disabled");
    await evaluate("document.getElementById('export-get-coins-btn').click()"); await balance(expected);
  }
  assert.equal(await evaluate("document.getElementById('confirm-coin-export-btn').disabled"),false);
  const menuLayouts=[];
  for(const [width,height]of [[390,844],[820,360],[320,240]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate("document.getElementById('export-coin-menu').scrollTop=0");await delay(150);
    const layout=await evaluate("(()=>{const d=document.getElementById('export-coin-menu'),r=d.getBoundingClientRect(),c=document.getElementById('close-export-coin-menu-btn').getBoundingClientRect();return {width:innerWidth,height:innerHeight,top:r.top,bottom:r.bottom,left:r.left,right:r.right,overflow:d.scrollWidth-d.clientWidth,closeTop:c.top,closeBottom:c.bottom};})()");
    assert.ok(layout.top>=0&&layout.bottom<=height+.5&&layout.left>=0&&layout.right<=width+.5&&layout.overflow<=1,JSON.stringify(layout));
    assert.ok(layout.closeTop>=0&&layout.closeBottom<=height,JSON.stringify(layout));menuLayouts.push(layout);
    if(width===390||width===820)layout.screenshot=await browser.screenshot('export-coins-'+width);
    await evaluate("document.getElementById('confirm-coin-export-btn').scrollIntoView({block:'nearest'})");
    assert.ok(await evaluate("(()=>{const r=document.getElementById('confirm-coin-export-btn').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()"));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  const selection=await evaluate('JSON.stringify(window.structureWorldGame.selectionBounds)');
  await evaluate("document.getElementById('close-export-coin-menu-btn').click()");
  assert.equal(await evaluate("document.getElementById('export-coin-menu').open"),false);
  assert.equal(await evaluate('JSON.stringify(window.structureWorldGame.selectionBounds)'),selection);
  await balance(20);
  await openExportMenu();await until("document.getElementById('export-coin-menu').open");
  await evaluate('window.handleAndroidBackPress()');
  assert.equal(await evaluate("document.getElementById('export-coin-menu').open"),false);
  assert.equal(await evaluate("document.getElementById('structure-block-modal').style.display"),'flex');
  await exportOne();await until("document.getElementById('export-success-view').style.display==='flex' && !window.structureWorldGame.exportInProgress");await balance(15);
  await evaluate("document.getElementById('close-export-result-btn').click()");
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await installNativeCoins(evaluate,0);
  await evaluate("window.testCoins.adState='blocked';window.testCoins.message='Ads unavailable';window.dispatchEvent(new Event('coinstoreupdated'))");
  await openExportMenu();await until("document.getElementById('export-coin-menu').open && !document.getElementById('export-get-coins-btn').disabled");await balance(0);
  async function claim(button, expected, adState) {
    await until(`!document.getElementById('${button}').disabled`);
    await evaluate(`document.getElementById('${button}').click()`);await balance(expected);
    await until(`window.testCoins.adState==='${adState}'`);
  }
  const loading=()=>evaluate("window.testCoins.adState='loading';window.dispatchEvent(new Event('coinstoreupdated'))");
  const pending=()=>until("window.testCoins.adRequested && document.getElementById('export-get-coins-btn').disabled");
  await claim('export-get-coins-btn',10,'blocked');assert.equal(await evaluate('window.testCoins.showCalls'),0);
  assert.equal(await evaluate('window.testCoins.requestCalls'),1,'Online blocked status must still reach native preparation/retry');
  assert.ok(await evaluate("document.getElementById('export-coin-claim-status').textContent.includes('Ads unavailable')"));
  await evaluate('window.makeTestCoinAdReady()');
  await claim('export-get-coins-btn',20,'showing');
  assert.equal(await evaluate("document.getElementById('coin-bonus-offer')"),null);
  await evaluate("document.getElementById('export-get-coins-btn').click();document.getElementById('export-get-coins-btn').click()");await balance(20);
  await evaluate('window.completeTestCoinAd(false)');await balance(20);
  await claim('export-get-coins-btn',30,'showing');
  await evaluate('window.completeTestCoinAd(true);window.completeTestCoinAd(true)');await balance(40);
  assert.equal(await evaluate('window.testCoins.showCalls'),2);
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await claim('export-get-coins-btn',50,'ready');assert.equal(await evaluate('window.testCoins.showCalls'),2);
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await loading();await claim('export-get-coins-btn',60,'loading');await pending();
  await evaluate("document.getElementById('export-get-coins-btn').click();document.getElementById('export-get-coins-btn').click()");await balance(60);
  await evaluate('window.makeTestCoinAdReady()');await until("window.testCoins.adState==='showing'");
  await evaluate('window.completeTestCoinAd(true);window.completeTestCoinAd(true)');await balance(70);
  await evaluate('window.makeTestCoinAdReady()');assert.equal(await evaluate('window.testCoins.showCalls'),3);
  await loading();await claim('export-get-coins-btn',80,'loading');await pending();
  await evaluate("document.getElementById('close-export-coin-menu-btn').click()");
  await until('!window.testCoins.open && !window.testCoins.adRequested');
  await evaluate('window.makeTestCoinAdReady()');assert.equal(await evaluate('window.testCoins.showCalls'),3);
  await openExportMenu();await until("document.getElementById('export-coin-menu').open");await balance(80);
  await loading();await claim('export-get-coins-btn',90,'loading');await pending();
  await evaluate('window.expireTestCoinAdRequest();window.makeTestCoinAdReady()');await balance(90);
  await until("!document.getElementById('export-get-coins-btn').disabled");assert.equal(await evaluate('window.testCoins.showCalls'),3);
  await loading();await claim('export-get-coins-btn',100,'loading');await pending();
  await evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))");
  await until('!window.testCoins.adRequested');
  await evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));window.makeTestCoinAdReady()");
  assert.equal(await evaluate('window.testCoins.showCalls'),3);
  await claim('export-get-coins-btn',110,'showing');await evaluate('window.completeTestCoinAd(false)');await balance(110);
  assert.equal(await evaluate('!!window.structureWorldGame.exportInProgress'),false);
  await evaluate("document.getElementById('confirm-coin-export-btn').click()");
  await until("document.getElementById('export-success-view').style.display==='flex' && !window.structureWorldGame.exportInProgress");await balance(105);
  await evaluate("document.getElementById('close-export-result-btn').click();window.structureWorldGame.closeStructureBlockDialog();window.structureWorldGame.exitGame()");
  await send('Page.reload');await until("typeof window.handleAndroidBackPress==='function'");await balance(15);

  // Controlled crash fixtures use actual persisted wallet/library records, without an app grant API.
  async function interrupted(saved) {
    await evaluate(`new Promise((resolve,reject)=>{const request=indexedDB.open('structureworld-coins',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('wallet','readwrite');tx.objectStore('wallet').put({version:1,balance:5,reward:'',pending:'interrupted',finished:'',saved:false},'balance');tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};})`);
    if(saved)await evaluate(`new Promise((resolve,reject)=>{const request=indexedDB.open('WorldEditorAppDB',4);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('structures','readwrite'),store=tx.objectStore('structures'),read=store.openCursor();read.onsuccess=()=>{const cursor=read.result;if(!cursor)throw Error('No saved structure');cursor.update({...cursor.value,coinExportId:'interrupted'});};tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};})`);
    await send('Page.reload');await until("typeof window.handleAndroidBackPress==='function'");await balance(saved?5:10);
  }
  await interrupted(false);await interrupted(true);
  await installNativeCoins(evaluate,10);
  await evaluate("document.getElementById('coin-store-btn').click()");await balance(10);
  assert.equal(await evaluate("document.querySelectorAll('#coin-store-modal [data-get-coins]').length"),1);
  await claim('get-coins-btn',20,'showing');await evaluate('window.completeTestCoinAd(false)');await balance(20);
  await claim('get-coins-btn',30,'showing');
  await evaluate('window.completeTestCoinAd(true);window.completeTestCoinAd(true)');await balance(40);
  const screenshot=await browser.screenshot('coin-reward-earned');
  assert.equal(await evaluate('window.testCoins.showCalls'),2);
  assert.equal(await evaluate('window.testCoins.balance'),40);
  await evaluate("(()=>{const original=window.AndroidNative.claimFreeCoins;window.AndroidNative.claimFreeCoins=()=>new Promise(resolve=>{window.finishDelayedClaim=async()=>{window.AndroidNative.claimFreeCoins=original;await original();resolve();};});document.getElementById('get-coins-btn').click();})()");
  await until("typeof window.finishDelayedClaim==='function'");
  await evaluate("document.getElementById('close-coin-store-btn').click();window.finishDelayedClaim()");await balance(50);
  await until("!document.getElementById('get-coins-btn').disabled");
  assert.equal(await evaluate("document.getElementById('coin-store-modal').open"),false);
  await evaluate("document.getElementById('coin-store-btn').click()");
  await evaluate("window.testCoins.adState='preparing';window.dispatchEvent(new Event('coinstoreupdated'))");
  await claim('get-coins-btn',60,'preparing');
  await until("window.testCoins.adRequested && document.getElementById('get-coins-btn').disabled");
  assert.ok(await evaluate("document.getElementById('coin-claim-status').textContent.includes('privacy settings')"));
  await evaluate("document.getElementById('get-coins-btn').click();document.getElementById('get-coins-btn').click()");await balance(60);
  await evaluate('window.makeTestCoinAdReady()');await until("window.testCoins.adState==='showing'");
  assert.equal(await evaluate('window.testCoins.showCalls'),3);
  await evaluate('window.completeTestCoinAd(false)');await balance(60);
  await evaluate("window.testCoins.balance=1000000000;window.dispatchEvent(new Event('coinstoreupdated'))");
  await until("document.querySelector('.coin-wallet-total [data-coin-count]').textContent==='1,000,000,000'");
  assert.ok(await evaluate("(()=>{const panel=document.querySelector('.coin-wallet-panel'),header=document.querySelector('.coin-store-header');return panel.scrollWidth<=panel.clientWidth && header.scrollWidth<=header.clientWidth;})()"));
  await evaluate("window.dispatchEvent(new CustomEvent('adprivacyupdated',{detail:{ageGroup:'under13'}}))");
  await until("document.getElementById('age-access-gate').open && !document.getElementById('coin-store-modal').open");
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['10 welcome coins once','real failed export refunds its reservation','large balance fits the store/header','two real exports deduct 5 each','zero-balance export menu permits repeatable base claims online/offline','responsive popup and selection-preserving Close/Back','earning coins never auto-exports','single Watch button saves base coins before requesting the ad','balance persists across reload','interrupted failed save refunds','interrupted library save remains charged','direct ready ad without confirmation; offline and early close retain base credit','online blocked state reaches native retry; preparation/loading disables duplicate taps and shows once','close/background/timeout prevent a late ad','one earned event adds 10 bonus once','age downgrade blocks app'],menuLayouts,screenshot}));
} catch(error) {
  console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('coin-system-failure')}));throw error;
} finally {browser.close();}
