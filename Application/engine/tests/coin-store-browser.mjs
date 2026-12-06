import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openBrowser, delay } from './browserSession.mjs';
import { worldArchive } from './importFixtures.js';

let browser;
try {
  browser = await openBrowser(pathToFileURL(resolve('dist/index.html')).href, {width:390,height:844});
  const { evaluate, send } = browser;
  async function until(expression) {
    for (let n=0;n<300;n++) { if (await evaluate(expression)) return; await delay(100); }
    throw Error('Timed out: '+expression);
  }
  await until("typeof window.handleAndroidBackPress==='function'");
  await until("document.getElementById('first-launch-support-modal').classList.contains('open')");
  await evaluate("document.getElementById('first-launch-dismiss-btn').click()");
  const homeScreenshot=await browser.screenshot('coin-box-home');
  await evaluate(`window.coinAdLayouts=[];window.AndroidNative={
    setBannerPlacements:async value=>window.coinAdLayouts.push(JSON.parse(value)),
    getAdPrivacyStatus:async()=>JSON.stringify({ageGroup:'adult',privacyOptionsRequired:false})
  };window.dispatchEvent(new Event('adprivacystatuschanged'));`);
  await until('!!window.coinAdLayouts.at(-1)?.menu');
  const layouts=[];
  for (const [width,height] of [[390,844],[320,700],[820,360],[1280,720],[320,240]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    const header=await evaluate(`(()=>{const r=el=>el.getBoundingClientRect();const coin=r(document.getElementById('coin-store-btn')),title=r(document.getElementById('app-header-title'));return {left:coin.left,right:coin.right,top:coin.top,bottom:coin.bottom,height:coin.height,titleRight:title.right};})()`);
    assert.ok(header.left>=0 && header.right<=width && header.titleRight<=header.left && header.height>=44,JSON.stringify(header));
    await evaluate("document.getElementById('coin-store-btn').click()");
    await until("document.getElementById('coin-store-modal').open && window.coinAdLayouts.at(-1)?.menu===null");
    assert.equal(await evaluate('document.activeElement.id'),'close-coin-store-btn');
    const layout=await evaluate(`(()=>{const modal=document.getElementById('coin-store-modal'),body=modal.querySelector('.coin-store-scroll'),r=modal.getBoundingClientRect(),close=document.getElementById('close-coin-store-btn').getBoundingClientRect();return {width:innerWidth,height:innerHeight,left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflow:body.scrollWidth-body.clientWidth,scrollable:body.scrollHeight>body.clientHeight,closeTop:close.top,closeBottom:close.bottom};})()`);
    assert.ok(layout.left>=0 && layout.right<=width+.5 && layout.top>=0 && layout.bottom<=height+.5 && layout.overflow<=1,JSON.stringify(layout));
    assert.equal(layout.left,0); assert.equal(layout.top,0);
    assert.equal(layout.right,width); assert.equal(layout.bottom,height);
    assert.ok(layout.closeTop>=0 && layout.closeBottom<=height,JSON.stringify(layout));
    assert.equal(await evaluate("document.querySelectorAll('#coin-store-modal [data-get-coins]').length"),1);
    assert.equal(await evaluate("document.getElementById('get-coins-btn').disabled"),false);
    assert.ok(await evaluate("document.querySelector('.coin-paid-section').textContent.includes('Coming soon')"));
    assert.equal(await evaluate("document.querySelectorAll('#coin-store-modal a[href]').length"),0);
    await evaluate("document.querySelector('.coin-paid-card').scrollIntoView({block:'end'})");
    assert.ok(await evaluate("(()=>{const r=document.querySelector('.coin-paid-card').getBoundingClientRect(),body=document.querySelector('.coin-store-scroll').getBoundingClientRect();return r.bottom<=body.bottom+1;})()"));
    await evaluate("document.querySelector('.coin-store-scroll').scrollTop=0");
    if (width===390 || width===820) layout.screenshot=await browser.screenshot(`coin-store-${width}`);
    layouts.push(layout);
    await evaluate('window.handleAndroidBackPress()');
    await until(`!document.getElementById('coin-store-modal').open && ${height<=300 ? "window.coinAdLayouts.at(-1)?.menu===null" : "!!window.coinAdLayouts.at(-1)?.menu"}`);
    assert.equal(await evaluate('document.activeElement.id'),'coin-store-btn');
  }
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:700,deviceScaleFactor:1,mobile:true});
  await evaluate("document.getElementById('coin-store-btn').click()");
  const area=await evaluate("(()=>{const r=document.querySelector('.coin-store-scroll').getBoundingClientRect();return {x:r.x+r.width/2,start:r.bottom-25,end:r.top+25};})()");
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:area.x,y:area.start}]});
  for(let i=1;i<=8;i++){await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:area.x,y:area.start+(area.end-area.start)*i/8}]});await delay(25);}
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(300);
  assert.ok(await evaluate("document.querySelector('.coin-store-scroll').scrollTop>0"),'Store touch scrolling blocked');
  await evaluate("document.getElementById('close-coin-store-btn').click();document.getElementById('coin-store-btn').click()");
  await delay(80);
  assert.ok(await evaluate("document.getElementById('coin-store-modal').open"),'A stale close event closed the new store');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await until("!document.getElementById('coin-store-modal').open");
  await evaluate("document.getElementById('coin-store-btn').click()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:3,y:3,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:3,y:3,button:'left',clickCount:1});
  assert.ok(await evaluate("document.getElementById('coin-store-modal').open"),'Tapping the full-page background must keep the store open');
  await evaluate('window.handleAndroidBackPress()');
  await evaluate("document.getElementById('hamburger-btn').click()");
  await delay(400);
  assert.ok(await evaluate("(()=>{const link=document.getElementById('discord-btn'),r=link.getBoundingClientRect();return link.closest('#side-menu') && r.height>=44 && r.bottom<=innerHeight && link.href==='https://discord.gg/9Kr8Xqt2w';})()"));
  await evaluate('window.handleAndroidBackPress();delete window.AndroidNative');
  await evaluate("document.getElementById('import-btn').click()");
  const fixture=resolve(browser.profile,'coin-store.mcworld');await writeFile(fixture,worldArchive());
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine && document.getElementById('game-loading-screen').style.opacity==='0'");
  await send('Emulation.setDeviceMetricsOverride',{width:820,height:360,deviceScaleFactor:1,mobile:true});
  await evaluate("document.querySelector('.coin-counter-game').click()");
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),true);
  await evaluate("document.getElementById('close-coin-store-btn').click();document.querySelector('.coin-counter-game').click()");
  await delay(80);
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),true,'Stale close resumed the world behind the store');
  await evaluate('window.handleAndroidBackPress()');
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  await evaluate("window.structureWorldGame.openPauseMenu();document.querySelector('.coin-counter-game').click();document.getElementById('close-coin-store-btn').click()");
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),true,'Closing store resumed an already-paused world');
  await evaluate("document.getElementById('resume-game-btn').click();window.structureWorldGame.exitGame()");
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['header coin badge and small-screen bounds','full-page store at every viewport','store focus and Android Back/Escape close','background tap keeps store open','no native banner over store','portrait/landscape/tiny-screen layout','touch scrolling to paid section','Android reward availability and paid-coming-soon states','Discord shortcut preserved','world pause/resume and rapid reopen lifecycle'],layouts,homeScreenshot}));
} catch(error) {
  if(browser)console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('coin-store-failure')}));
  throw error;
} finally { browser?.close(); }
