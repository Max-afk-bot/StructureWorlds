import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';
import {worldArchive} from './importFixtures.js';
import {installNativeCoins} from './coinFixtures.js';

let browser;
try{
  browser=await openBrowser(pathToFileURL(resolve('dist/index.html')).href,{width:820,height:360});
  const {evaluate,send}=browser;
  async function until(expression){for(let n=0;n<300;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
  await until("typeof window.handleAndroidBackPress==='function'");
  console.log('Banner regression: app ready');
  await until("document.getElementById('first-launch-support-modal').classList.contains('open')");
  await evaluate("document.getElementById('first-launch-dismiss-btn')?.click();document.getElementById('import-btn').click()");
  const fixture=resolve(browser.profile,'export-banner.mcworld');await writeFile(fixture,worldArchive());
  const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine && document.getElementById('game-loading-screen').style.opacity==='0'");
  console.log('Banner regression: world entered');
  await send('Network.enable');await send('Network.setBlockedURLs',{urls:['*youtube.com/*','*youtube-nocookie.com/*']});
  await evaluate(`window.adCalls=[];window.adLayouts=[];window.adUnavailable=false;window.adPrivacyRequired=false;window.AndroidNative={
    setBannerPlacements:async value=>{window.adLayouts.push(JSON.parse(value));},
    beginExportBanner:async token=>{window.adCalls.push(['begin',token]);if(window.adUnavailable)throw Error('SDK unavailable');},
    showExportBanner:async token=>{window.adCalls.push(['show',token]);if(window.adUnavailable)throw Error('SDK unavailable');},
    cancelExportBanner:async token=>{window.adCalls.push(['cancel',token]);if(window.adUnavailable)throw Error('SDK unavailable');},
    getExportedStructuresList:async()=> '[]', saveStructureFile:async()=>true,
    getAdPrivacyStatus:async()=>JSON.stringify({ageGroup:window.adAgeGroup||'teen',privacyOptionsRequired:window.adPrivacyRequired}),
    chooseAdAgeGroup:async()=>{window.ageChoiceOpened=true;},
    showAdPrivacyOptions:async()=>{window.privacyChoiceOpened=true;}
  };window.dispatchEvent(new Event('adprivacystatuschanged'));`);
  await installNativeCoins(evaluate,100);
  const pauseLayouts=[];
  for(const group of ['teen','adult']){
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:true});
    await evaluate(`window.adAgeGroup='${group}';window.dispatchEvent(new Event('adprivacystatuschanged'));window.structureWorldGame.openPauseMenu()`);
    const allowed=['teen','adult'].includes(group);
    await until(`window.adLayouts.at(-1)?.menuKind==='pause' && ${allowed ? "window.adLayouts.at(-1)?.menu?.width===300" : "window.adLayouts.at(-1)?.menu===null"}`);
    assert.equal(await evaluate("document.getElementById('pause-ad-panel').hidden"),!allowed);
    if(allowed){
      const layout=await evaluate(`(()=>{const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};return {group:window.adAgeGroup,menu:rect(document.querySelector('#game-pause-menu .game-pause-card')),ad:rect(document.getElementById('pause-banner-slot')),buttons:[...document.querySelectorAll('#game-pause-menu .pause-action-btn')].map(rect)};})()`);
      assert.ok(layout.menu.right<layout.ad.left && layout.ad.top>=0 && layout.ad.bottom<=720,JSON.stringify(layout));
      assert.equal(layout.ad.height,250);
      assert.ok(layout.buttons.every(button=>button.top>=layout.menu.top && button.bottom<=layout.menu.bottom),JSON.stringify(layout));
      pauseLayouts.push(layout);
      if(group==='teen')layout.screenshot=await browser.screenshot('pause-banner-landscape');
      await evaluate("document.getElementById('open-game-settings-btn').click()");
      await until('window.adLayouts.at(-1)?.menu===null');
      await evaluate("document.getElementById('settings-close-btn').click()");
      await until("window.adLayouts.at(-1)?.menuKind==='pause' && !!window.adLayouts.at(-1)?.menu");
    }
    await evaluate("document.getElementById('resume-game-btn').click()");
    await until('window.adLayouts.at(-1)?.menu===null');
    assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  }
  await evaluate("window.adAgeGroup='teen';window.dispatchEvent(new Event('adprivacystatuschanged'));window.structureWorldGame.openPauseMenu()");
  for(const [width,height] of [[820,360],[640,320],[390,844],[320,240],[1280,280]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await until("document.getElementById('pause-ad-panel').hidden && window.adLayouts.at(-1)?.menu===null");
    const layout=await evaluate(`(()=>{const card=document.querySelector('#game-pause-menu .game-pause-card'),r=card.getBoundingClientRect();return {width:innerWidth,height:innerHeight,left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflow:card.scrollWidth-card.clientWidth};})()`);
    assert.ok(layout.left>=0 && layout.right<=width+.5 && layout.top>=0 && layout.bottom<=height+.5 && layout.overflow<=1,JSON.stringify(layout));
    pauseLayouts.push(layout);
  }
  await evaluate('window.structureWorldGame.handleBackPress()');
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  await send('Emulation.setDeviceMetricsOverride',{width:820,height:360,deviceScaleFactor:1,mobile:true});
  const exportOne=async()=>{
    await evaluate(`(()=>{const g=window.structureWorldGame;g.enterExportMode();if(!g.structureBlockPlaced)g.placeStructureBlock(0,0,0);g.openStructureBlockDialog();g.selectionBounds={minX:0,minY:0,minZ:0,sizeX:1,sizeY:1,sizeZ:1};document.getElementById('do-export-structure-btn').click();})()`);
    await until("document.getElementById('export-coin-menu').open && !document.getElementById('confirm-coin-export-btn').disabled");
    await evaluate("document.getElementById('confirm-coin-export-btn').click()");
    await until("document.getElementById('export-success-view').style.display==='flex' && !window.structureWorldGame.exportInProgress");
  };
  await exportOne();
  console.log('Banner regression: first export completed');
  assert.deepEqual(await evaluate('window.adCalls.map(c=>c[0])'),['begin','show']);
  await until('window.adLayouts.at(-1)?.export?.width===300');
  const split=await evaluate(`(()=>{const details=document.querySelector('.export-result-details').getBoundingClientRect(),ad=document.getElementById('export-banner-slot').getBoundingClientRect();return {detailsRight:details.right,adLeft:ad.left,adWidth:ad.width,adHeight:ad.height};})()`);
  assert.ok(split.detailsRight<split.adLeft,JSON.stringify(split));
  assert.equal(split.adHeight,250);
  const layouts=[];
  // Details remain reachable when a rectangular banner cannot fit a short viewport.
  for(const[width,height]of [[820,230],[390,714],[320,700],[320,240]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate("document.querySelector('#export-result-modal').getAnimations({subtree:true}).forEach(a=>a.finish());document.getElementById('close-export-result-btn').scrollIntoView({block:'nearest'})");
    await delay(150);
    const layout=await evaluate(`(()=>{const card=document.querySelector('.export-result-card'),button=document.getElementById('close-export-result-btn'),r=card.getBoundingClientRect(),b=button.getBoundingClientRect();return {width:innerWidth,height:innerHeight,top:r.top,bottom:r.bottom,scrollWidth:card.scrollWidth,clientWidth:card.clientWidth,doneTop:b.top,doneBottom:b.bottom};})()`);
    assert.ok(layout.top>=0&&layout.bottom<=height+.5,JSON.stringify(layout));
    assert.ok(layout.scrollWidth<=layout.clientWidth+1,JSON.stringify(layout));
    assert.ok(layout.doneTop>=0&&layout.doneBottom<=height+.5,JSON.stringify(layout));layouts.push(layout);
    if(width===320&&height===700){
      assert.equal(await evaluate("document.getElementById('export-banner-slot').getBoundingClientRect().width"),300);
      await evaluate("document.getElementById('export-banner-slot').scrollIntoView({block:'nearest'})");
      await until('window.adLayouts.at(-1)?.export?.width===300');
    }
  }
  await evaluate("document.querySelector('[data-dismiss-banner=\"export\"]').click()");
  await until('window.adLayouts.at(-1)?.export===null');
  assert.equal(await evaluate("document.getElementById('export-success-view').style.display"),'flex');
  await evaluate("document.getElementById('close-export-result-btn').click()");
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  assert.deepEqual(await evaluate('window.adCalls.map(c=>c[0])'),['begin','show','cancel']);
  await evaluate('window.adCalls=[];window.adUnavailable=true');
  await exportOne();
  assert.equal(await evaluate("document.querySelector('.export-ad-panel').hidden"),false,'New export should reset only its own dismissal');
  await evaluate("document.getElementById('close-export-result-btn').click()");
  assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  assert.deepEqual(await evaluate('window.adCalls.map(c=>c[0])'),['begin','show','cancel']);
  await evaluate('window.adCalls=[];window.adUnavailable=false');
  await exportOne();await evaluate('window.structureWorldGame.handleBackPress()');
  assert.deepEqual(await evaluate('window.adCalls.map(c=>c[0])'),['begin','show','cancel']);
  await evaluate('window.adCalls=[]');
  await exportOne();await evaluate('window.structureWorldGame.exitGame()');
  assert.deepEqual(await evaluate('window.adCalls.map(c=>c[0])'),['begin','show','cancel']);
  await until("document.getElementById('game-container').style.display==='none'");
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await until("window.adLayouts.at(-1)?.menuKind==='footer' && !!window.adLayouts.at(-1)?.menu");
  const footerSizes=[];
  for(const height of [50,90,100,150]){
    await evaluate(`window.dispatchEvent(new CustomEvent('nativebannersize',{detail:{height:${height}}}))`);
    await until(`window.adLayouts.at(-1)?.menu?.height===${height}`);
    const size=await evaluate("(()=>{const box=document.querySelector('.ad-box'),slot=document.getElementById('menu-banner-slot');return {box:box.getBoundingClientRect().height,slot:slot.getBoundingClientRect().height};})()");
    assert.equal(size.box-size.slot,62,JSON.stringify(size));footerSizes.push(size);
  }
  await evaluate("window.dispatchEvent(new CustomEvent('nativebannersize',{detail:{height:50}}))");
  const drawerLayouts=[];
  for(const [width,height] of [[320,844],[360,844],[390,844]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate("document.getElementById('hamburger-btn').click()");
    await until("window.adLayouts.at(-1)?.menuKind==='drawer' && window.adLayouts.at(-1)?.menu?.height===250");
    const layout=await evaluate(`(()=>{const drawer=document.getElementById('side-menu'),nav=drawer.querySelector('nav'),slot=document.getElementById('drawer-banner-slot'),r=drawer.getBoundingClientRect(),s=slot.getBoundingClientRect(),buttons=[...nav.querySelectorAll('.menu-item')].map(item=>item.getBoundingClientRect());return {width:innerWidth,drawerRight:r.right,adWidth:s.width,adHeight:s.height,adTop:s.top,adBottom:s.bottom,lastButtonBottom:buttons.at(-1).bottom,firstButtonTop:buttons[0].top,navTop:nav.getBoundingClientRect().top,navOverflow:nav.scrollHeight-nav.clientHeight,footerVisibility:getComputedStyle(document.querySelector('.ad-box')).visibility};})()`);
    assert.equal(layout.adWidth,300);assert.equal(layout.adHeight,250);
    assert.ok(layout.drawerRight<=width && layout.adBottom<=height && layout.lastButtonBottom<layout.adTop,JSON.stringify(layout));
    assert.ok(layout.firstButtonTop>=layout.navTop && layout.navOverflow<=1,JSON.stringify(layout));
    assert.equal(layout.footerVisibility,'hidden');drawerLayouts.push(layout);
    if(width===390)drawerLayouts.at(-1).screenshot=await browser.screenshot('drawer-banner-layout');
    await evaluate('window.handleAndroidBackPress()');
    await until("window.adLayouts.at(-1)?.menuKind==='footer' && !!window.adLayouts.at(-1)?.menu");
  }
  await send('Emulation.setDeviceMetricsOverride',{width:820,height:360,deviceScaleFactor:1,mobile:true});
  await evaluate("document.getElementById('hamburger-btn').click()");
  await until("window.adLayouts.at(-1)?.menuKind==='drawer' && window.adLayouts.at(-1)?.menu===null");
  assert.equal(await evaluate("document.getElementById('drawer-ad-panel').hidden"),true);
  await evaluate("document.querySelector('.menu-item[data-view=tutorials]').scrollIntoView({block:'nearest'})");
  assert.ok(await evaluate("(()=>{const item=document.querySelector('.menu-item[data-view=tutorials]').getBoundingClientRect();return item.top>=0 && item.bottom<=innerHeight;})()"));
  await evaluate("document.getElementById('close-menu-btn').click()");
  await until("window.adLayouts.at(-1)?.menuKind==='footer' && !!window.adLayouts.at(-1)?.menu");
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  for(const view of ['home','exported-structures','tutorials','settings']) {
    await evaluate("document.getElementById('hamburger-btn').click()");
    await until("window.adLayouts.at(-1)?.menuKind==='drawer' && window.adLayouts.at(-1)?.menu?.width===300");
    await evaluate(`document.querySelector('.menu-item[data-view="${view}"]').click()`);
    await until("window.adLayouts.at(-1)?.menuKind==='footer' && !!window.adLayouts.at(-1)?.menu && !window.adLayouts.at(-1)?.export");
  }
  await evaluate("document.getElementById('import-btn').click()");
  await until('window.adLayouts.at(-1)?.menu===null');
  await evaluate("window.handleAndroidBackPress()");
  await until('!!window.adLayouts.at(-1)?.menu');
  for(const group of ['under13','off','unknown']){
    await evaluate(`window.adAgeGroup='${group}';window.dispatchEvent(new Event('adprivacystatuschanged'))`);
    await until("document.getElementById('age-access-gate').open && window.adLayouts.at(-1)?.menu===null");
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.ad-box')).display"),'none');
    assert.equal(await evaluate("document.documentElement.dataset.ageAccess"),'blocked');
  }
  await evaluate("window.adAgeGroup='teen';window.dispatchEvent(new Event('adprivacystatuschanged'))");
  await evaluate("document.querySelector('.menu-item[data-view=\"settings\"]').click()");
  await until("!document.getElementById('advertising-privacy-section').hidden");
  assert.equal(await evaluate("getComputedStyle(document.getElementById('ad-privacy-options-btn')).display"),'none');
  assert.match(await evaluate("document.getElementById('ad-age-group-status').textContent"),/13–17/);
  await evaluate("window.adPrivacyRequired=true;window.dispatchEvent(new Event('adprivacystatuschanged'))");
  await until("!document.getElementById('ad-privacy-options-btn').hidden");
  assert.ok(await evaluate("(()=>{const section=document.getElementById('advertising-privacy-section');return section.scrollWidth<=section.clientWidth;})()"),'Advertising settings overflow the phone width');
  await evaluate("document.getElementById('ad-privacy-options-btn').click();document.getElementById('choose-ad-age-group-btn').click()");
  await until('window.ageChoiceOpened && window.privacyChoiceOpened');
  const screenshot=await browser.screenshot('advertising-privacy-settings');
  await evaluate("document.querySelector('.menu-item[data-view=\"home\"]').click()");
  await until('!!window.adLayouts.at(-1)?.menu');
  const closeBounds=await evaluate("(()=>{const c=document.querySelector('.ad-box .ad-close-btn').getBoundingClientRect(),a=document.getElementById('menu-banner-slot').getBoundingClientRect();return {height:c.height,width:c.width,bottom:c.bottom,adTop:a.top};})()");
  assert.ok(closeBounds.width>=44&&closeBounds.height>=44&&closeBounds.bottom<=closeBounds.adTop);
  await evaluate("document.querySelector('.ad-box .ad-close-btn').click()");
  await until('window.adLayouts.at(-1)?.menu===null');
  for(const view of ['settings','tutorials','exported-structures','home']){
    await evaluate(`document.querySelector('.menu-item[data-view="${view}"]').click()`);
    await delay(100);assert.equal(await evaluate('window.adLayouts.at(-1).menu'),null);
  }
  await evaluate("document.getElementById('hamburger-btn').click()");await delay(400);
  assert.equal(await evaluate("document.getElementById('drawer-ad-panel').hidden"),true);
  assert.equal(await evaluate('window.adLayouts.at(-1).menu'),null);
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['13+ pause rectangle beside existing menu','13+ access required; child/skipped/unknown banners blocked','small/portrait pause ad omitted without menu overflow','Settings/Resume/Back hide pause ads','export preloads then shows in split result panel','Done never waits for optional ads','unavailable SDK leaves exports and Done working','Back and world exit cancel ads','Done reachable in reduced phone viewports','compact footer follows SDK height','300x250 drawer at 320/360/390 widths hides footer','short drawer preserves scrollable navigation without ads','four menu/footer transitions','overlapping modal and skipped/unknown choices hide banners','conditional privacy controls and age setting'],split,layouts,footerSizes,drawerLayouts,pauseLayouts,screenshot}));
}catch(error){if(browser)console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors}));throw error;}
finally{browser?.close();}
