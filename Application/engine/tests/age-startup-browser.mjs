import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';

const url=pathToFileURL(resolve('dist/index.html')).href;
const passed=[];
const previews=[];
async function run(options, check) {
  const browser=await openBrowser('about:blank',{width:390,height:844,ageGroup:null});
  const {evaluate,send}=browser;
  async function until(expression) {
    for(let n=0;n<150;n++){if(await evaluate(expression))return;await delay(100);}
    throw Error('Timed out: '+expression);
  }
  try {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`(${function(config){
      localStorage.setItem('structureworld_age_group','adult'); // Native status must win over a browser cache.
      window.ageReads=0;window.ageGateOpens=0;window.ageInputCalls=0;
      // Hold the mock response until the loading screen has been inspected, even on a busy machine.
      const startupReady=new Promise(resolve=>{window.releaseAgeStatus=resolve;});
      const show=HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal=function(){if(this.id==='age-access-gate')window.ageGateOpens++;return show.call(this);};
      window.AndroidNative={
        async getAdPrivacyStatus(){
          const call=++window.ageReads;
          const group=localStorage.getItem('fixture_native_age')||config.group;
          const ageEntryOpen=!!window.fixtureAgeEntryOpen||!!config.nativePrompt;
          await startupReady;
          await new Promise(resolve=>setTimeout(resolve,config.stale&&call===1?900:350));
          if(window.ageFailAll||(config.failOnce&&call===1))throw Error('Injected native status failure');
          return JSON.stringify({ageGroup:config.stale&&call===1?'unknown':group,ageEntryOpen,privacyOptionsRequired:false});
        },
        async chooseAdAgeGroup(){window.ageInputCalls++;localStorage.setItem('fixture_native_age','teen');window.dispatchEvent(new Event('adprivacystatuschanged'));},
        async setOrientation(){},async setBackPressIntercepted(){},async setBannerPlacements(){},
        async getShizukuStatus(){return JSON.stringify({installed:false,running:false,authorized:false});},
        async getExportedStructuresList(){return '[]';}
      };
    }.toString()})(${JSON.stringify(options)})`});
    await send('Page.navigate',{url});
    await until("window.ageReads>=1 && document.documentElement.dataset.ageAccess==='checking'");
    assert.equal(await evaluate("document.getElementById('age-access-gate').open"),false);
    assert.equal(await evaluate("getComputedStyle(document.getElementById('app')).visibility"),'hidden');
    assert.equal(await evaluate("document.getElementById('age-startup-status').hidden"),false);
    await evaluate('window.releaseAgeStatus()');
    await check({browser,evaluate,send,until});
    assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  } catch(error) {
    console.error(JSON.stringify({options,exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('age-startup-failure')}));throw error;
  } finally {browser.close();}
}
for(const group of ['teen','adult']) {
  await run({group},async({evaluate,until})=>{
    await until("document.documentElement.dataset.ageAccess==='allowed'");
    assert.equal(await evaluate('window.ageGateOpens'),0);
    assert.equal(await evaluate('window.ageInputCalls'),0);
    assert.equal(await evaluate("document.getElementById('age-startup-status').hidden"),true);
  });passed.push('saved '+group+' starts without any age dialog flash');
}
await run({group:'unknown'},async({evaluate,send,until})=>{
  await until("document.getElementById('age-access-gate').open");
  assert.equal(await evaluate('window.ageGateOpens'),1);
  await evaluate("document.getElementById('age-access-native-btn').click()");
  await until("document.documentElement.dataset.ageAccess==='allowed'");
  assert.equal(await evaluate('window.ageInputCalls'),1);
  await send('Page.reload');
  await until("window.ageReads>=1 && document.documentElement.dataset.ageAccess==='checking'");
  await evaluate('window.releaseAgeStatus()');
  await until("document.documentElement.dataset.ageAccess==='allowed'");
  assert.equal(await evaluate('window.ageGateOpens'),0);assert.equal(await evaluate('window.ageInputCalls'),0);
});passed.push('first entry asks once; saved coarse group survives restart');
await run({group:'unknown',nativePrompt:true},async({evaluate,until})=>{
  await until('window.ageReads>=1');await delay(500);
  assert.equal(await evaluate('window.ageGateOpens'),0);
  assert.equal(await evaluate("document.getElementById('age-startup-status').hidden"),false);
  await evaluate("window.dispatchEvent(new CustomEvent('adprivacyupdated',{detail:{ageGroup:'teen',ageEntryOpen:true}}))");
  assert.equal(await evaluate('window.ageGateOpens'),0);
  assert.equal(await evaluate("document.documentElement.dataset.ageAccess"),'checking');
  await evaluate("window.dispatchEvent(new CustomEvent('adprivacyupdated',{detail:{ageGroup:'teen',ageEntryOpen:false}}))");
  await until("document.documentElement.dataset.ageAccess==='allowed'");
  assert.equal(await evaluate('window.ageGateOpens'),0);
});passed.push('native entry and confirmation stay behind a neutral screen without opening a duplicate age panel');
await run({group:'adult',failOnce:true},async({browser,evaluate,until})=>{
  await until("document.documentElement.dataset.ageAccess==='error' && !document.getElementById('age-startup-retry').hidden");
  assert.equal(await evaluate('window.ageGateOpens'),0);
  assert.equal(await evaluate("getComputedStyle(document.getElementById('app')).visibility"),'hidden');
  previews.push(await browser.screenshot('age-startup-retry'));
  await evaluate("document.getElementById('age-startup-retry').click()");
  await until("document.documentElement.dataset.ageAccess==='allowed'");
  assert.equal(await evaluate('window.ageGateOpens'),0);
  await evaluate("window.ageFailAll=true;window.dispatchEvent(new Event('adprivacystatuschanged'))");await delay(500);
  assert.equal(await evaluate("document.documentElement.dataset.ageAccess"),'allowed');
});passed.push('failed startup stays blocked with Retry; later refresh failure never re-asks');
await run({group:'adult',stale:true},async({evaluate,until})=>{
  await evaluate("window.dispatchEvent(new Event('requestadprivacystatus'))");
  await until("document.documentElement.dataset.ageAccess==='allowed'");await delay(1000);
  assert.equal(await evaluate('window.ageGateOpens'),0);
  assert.equal(await evaluate("document.documentElement.dataset.ageAccess"),'allowed');
});passed.push('older unknown response cannot override newer saved age');
for(const group of ['off','under13']) {
  await run({group},async({evaluate,until})=>{
    await until("document.getElementById('age-access-gate').open");
    assert.equal(await evaluate("getComputedStyle(document.getElementById('app')).visibility"),'hidden');
    assert.equal(await evaluate('window.ageInputCalls'),0);
  });passed.push('saved '+group+' remains blocked, without a new automatic native entry');
}
console.log(JSON.stringify({passed:true,checks:passed,previews}));
