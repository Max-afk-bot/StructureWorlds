import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';
const browser=await openBrowser((process.env.BLOCK_LAB_URL||'http://127.0.0.1:9999/block-lab.html')+'#redstone');
const {evaluate}=browser;
async function until(expression,timeout=60000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await until('!!window.blockLab?.world?.engine && document.querySelector("#world-loading").hidden');
  assert.equal(await evaluate('window.blockLab.world.viewpoint'),'redstone');
  const screenshot=await browser.screenshot('redstone-saved-states');
  const before=await evaluate('JSON.stringify([...window.blockLab.world.sceneData.cells.values()])');await delay(500);
  assert.equal(await evaluate('JSON.stringify([...window.blockLab.world.sceneData.cells.values()])'),before);
  assert.equal(await evaluate('window.blockLab.world.engine.renderer.getContext().getError()'),0);
  await evaluate('document.querySelector("#gallery-tab").click()');
  await until('!!document.querySelector("#block-grid").dataset.ready');
  const variants=[];
  for(const [id,state,next]of [['redstone_wire','redstone_signal','15'],['lever','lever_direction','5'],['unpowered_repeater','repeater_delay','3'],['powered_comparator','output_subtract_bit','1']]){
    await evaluate(`document.querySelector('#block-search').value=${JSON.stringify(id)};document.querySelector('#block-search').dispatchEvent(new Event('input'))`);
    await until(`!!document.querySelector('.block-card[data-id="minecraft:${id}"]')`);
    await evaluate(`document.querySelector('.block-card[data-id="minecraft:${id}"]').click()`);
    const first=await evaluate('document.querySelector("#inspector-canvas").toDataURL()');
    await evaluate(`(()=>{const select=document.querySelector('select[aria-label="${state}"]');select.value=${JSON.stringify(next)};select.dispatchEvent(new Event('change'));})()`);
    const second=await evaluate('document.querySelector("#inspector-canvas").toDataURL()');assert.ok(first!==second,id+' did not visibly change');variants.push(id);
    assert.equal(await evaluate('window.blockLab.gallery.inspector.renderer.renderer.getContext().getError()'),0);
    await browser.screenshot('redstone-'+id);await evaluate('document.querySelector("#close-inspector").click()');
  }
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['static redstone display','no simulation changes','saved-state inspector changes','no WebGL errors'],variants,screenshot}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('redstone-failure')}));throw error;}
finally{browser.close();}
