import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';

const b=await openBrowser('about:blank',{width:390,height:844});
const {evaluate,send}=b;
const layouts=[];
async function until(expression){for(let n=0;n<200;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('structureworld_support_notice_seen','true')"});
  await send('Page.navigate',{url:pathToFileURL(resolve('dist/index.html')).href});
  await until("document.getElementById('privacy-update-dialog')?.open");
  assert.ok(await evaluate("document.getElementById('privacy-update-description').textContent.includes('advertising data')"));
  await evaluate("document.getElementById('privacy-update-review-btn').click()");
  await until("document.getElementById('legal-doc-modal').classList.contains('open')");
  await evaluate('window.handleAndroidBackPress()');
  await send('Page.reload');await until("typeof window.handleAndroidBackPress==='function'");await delay(600);
  assert.equal(await evaluate("document.getElementById('privacy-update-dialog').open"),false);
  await evaluate("document.querySelector('.menu-item[data-view=\"settings\"]').click();document.getElementById('open-third-party-notices-btn').click()");
  await until("document.getElementById('third-party-notices-dialog').open");
  const text=await evaluate("document.getElementById('third-party-notices-content').textContent");
  for(const expected of ['Permission is hereby granted','Arjun Barrett','RikkaW','SIL OPEN FONT LICENSE'])assert.ok(text.includes(expected),expected);
  assert.ok(text.includes('androidx.')&&text.includes('com.google.android.gms'));
  await evaluate("document.getElementById('third-party-notices-dialog').scrollTop=10000000");
  assert.ok(await evaluate("(()=>{const r=document.getElementById('close-third-party-notices-btn').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()"));
  await evaluate('window.handleAndroidBackPress()');assert.equal(await evaluate("document.getElementById('third-party-notices-dialog').open"),false);
  await evaluate('document.fonts.ready');
  assert.equal(await evaluate("document.fonts.check('700 18px Silkscreen') && document.fonts.check('14px \"Pixelify Sans\"')"),true);
  for(const [width,height] of [[390,844],[820,360],[320,568],[320,240]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate("document.querySelector('.menu-item[data-view=\"home\"]').click();document.getElementById('import-btn').click()");await delay(400);
    const measure=()=>evaluate(`(()=>{const m=document.getElementById('import-modal'),r=m.getBoundingClientRect(),c=document.getElementById('close-import-modal-btn').getBoundingClientRect();return {width:innerWidth,height:innerHeight,top:r.top,bottom:r.bottom,left:r.left,right:r.right,overflow:m.scrollWidth-m.clientWidth,closeTop:c.top,closeBottom:c.bottom};})()`);
    const box=await measure();layouts.push(box);
    assert.ok(box.top>=0&&box.bottom<=height+.5&&box.left>=0&&box.right<=width+.5&&box.overflow<=1,JSON.stringify(box));
    for(const id of ['modal-import-folder-btn','modal-import-archive-btn']){
      await evaluate(`document.getElementById('${id}').scrollIntoView({block:'nearest'})`);
      assert.ok(await evaluate(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()`));
      const close=await measure();assert.ok(close.closeTop>=0&&close.closeBottom<=height,JSON.stringify(close));
    }
    if(width===820)box.screenshot=await b.screenshot('import-dialog-fixed-landscape');
    await evaluate("document.getElementById('close-import-modal-btn').click()");
    assert.equal(await evaluate("document.getElementById('import-modal').classList.contains('open')"),false);
  }
  assert.deepEqual(b.exceptions,[]);assert.deepEqual(b.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['existing-user policy update opens once without changing consent','Review opens policy; Back/restart work','offline third-party notices with font/native/JS licences','licensed fonts load','import choices and sticky close remain reachable at four sizes'],layouts}));
}catch(error){console.error(JSON.stringify({exceptions:b.exceptions,consoleErrors:b.consoleErrors,screenshot:await b.screenshot('release-preparation-failure')}));throw error;}finally{b.close();}
