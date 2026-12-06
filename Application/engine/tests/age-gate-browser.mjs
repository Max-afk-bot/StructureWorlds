import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';

const browser=await openBrowser(pathToFileURL(resolve('dist/index.html')).href,{width:390,height:844,ageGroup:null});
const {evaluate,send}=browser;
async function until(expression){for(let n=0;n<300;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try {
  await until("typeof window.handleAndroidBackPress==='function' && document.getElementById('age-access-gate').open");
  assert.equal(await evaluate("getComputedStyle(document.getElementById('app')).visibility"),'hidden');
  await evaluate("document.getElementById('age-access-input').value='12';document.getElementById('age-access-form').requestSubmit()");
  assert.equal(await evaluate("localStorage.getItem('structureworld_age_group')"),'under13');
  assert.ok(await evaluate("document.getElementById('age-access-gate').open && document.getElementById('age-access-status').textContent.includes('13 or older')"));
  assert.equal(await evaluate("document.getElementById('age-access-input').value"),'');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.ok(await evaluate("document.getElementById('age-access-gate').open"));
  const screenshot=await browser.screenshot('age-13-required');
  assert.equal(await evaluate("document.querySelectorAll('.tutorial-iframe[src]').length"),0);
  await evaluate("document.getElementById('age-access-input').value='121';document.getElementById('age-access-form').requestSubmit()");
  assert.equal(await evaluate("localStorage.getItem('structureworld_age_group')"),'under13');
  await evaluate("document.getElementById('age-access-input').value='13';document.getElementById('age-access-form').requestSubmit()");
  await until("!document.getElementById('age-access-gate').open && document.querySelector('[data-coin-count]').textContent==='10'");
  assert.equal(await evaluate("localStorage.getItem('structureworld_age_group')"),'teen');
  await send('Page.reload');
  await until("typeof window.handleAndroidBackPress==='function' && document.documentElement.dataset.ageAccess==='allowed'");
  assert.equal(await evaluate("document.getElementById('age-access-gate').open"),false);
  for(const group of ['off','unknown','under13']){
    await evaluate(`window.dispatchEvent(new CustomEvent('adprivacyupdated',{detail:{ageGroup:'${group}'}}))`);
    assert.ok(await evaluate("document.getElementById('age-access-gate').open"));
    assert.equal(await evaluate("getComputedStyle(document.getElementById('app')).visibility"),'hidden');
    await evaluate("window.dispatchEvent(new CustomEvent('adprivacyupdated',{detail:{ageGroup:'adult'}}))");
    assert.equal(await evaluate("document.getElementById('age-access-gate').open"),false);
  }
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['initial 13+ gate','under-13 denial','invalid age rejected','Escape cannot bypass','13 accepted as teen','only coarse group persists','eligible restart','skipped/unknown/access-change gate'],screenshot}));
} finally {browser.close();}
