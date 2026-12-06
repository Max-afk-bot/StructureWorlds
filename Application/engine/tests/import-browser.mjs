import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openBrowser,delay} from './browserSession.mjs';
import {worldArchive,uniformSection} from './importFixtures.js';

const browser=await openBrowser(pathToFileURL(resolve('dist/index.html')).href);
const {evaluate,send}=browser;
async function until(expression){for(let i=0;i<300;i++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
async function importArchive(name,bytes){
  const file=resolve(browser.profile,name);await writeFile(file,bytes);
  const hash=createHash('sha256').update(bytes).digest('hex');
  await evaluate("document.getElementById('import-btn').click()");
  const {root}=await send('DOM.getDocument');const{nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[file]});
  await until("document.getElementById('modal-view-result').style.display==='flex'");
  assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),hash);
  return evaluate("({title:document.getElementById('result-title').textContent,description:document.getElementById('result-desc').textContent})");
}
const cards=()=>evaluate("document.querySelectorAll('.world-card[data-world-id]').length");
try{
  await until("typeof window.handleAndroidBackPress==='function'");
  await evaluate("document.getElementById('first-launch-dismiss-btn')?.click()");
  for(const[name,sections]of [['metadata.mcworld',[]],['unreadable.mcworld',[{y:0,bytes:new Uint8Array([9,1,0,2])}]]]){
    const result=await importArchive(name,worldArchive(sections));assert.equal(result.title,'Wrong file or folder');assert.match(result.description,/No readable saved Overworld terrain/);assert.equal(await cards(),0);
  }
  const partial=await importArchive('partial.mcworld',worldArchive([{y:0,bytes:new Uint8Array([9,1,0,2])},{y:1,bytes:uniformSection(1)}]));
  assert.equal(partial.title,'World added successfully!');assert.match(partial.description,/Note:.*Other saved areas/);
  await until("document.querySelectorAll('.world-card[data-world-id]').length===1");
  const partialScreenshot=await browser.screenshot('partial-world-import');
  const empty=await importArchive('saved-empty.mcworld',worldArchive([{y:0,bytes:new Uint8Array([9,0,0])}]));
  assert.equal(empty.title,'World added successfully!');assert.ok(!empty.description.includes('Note:'));
  await until("document.querySelectorAll('.world-card[data-world-id]').length===2");
  await evaluate(`window.nativeFileReads=0;window.AndroidNative={getTempWorldFileList:()=>JSON.stringify({error:'World too large: the import limit is 100 MB.'}),getTempWorldFileBase64(){window.nativeFileReads++;return '';}};document.getElementById('import-btn').click();window.__onNativeWorldFolderReady('Oversized world')`);
  await until("document.getElementById('modal-view-result').style.display==='flex'");
  assert.equal(await evaluate('window.nativeFileReads'),0);
  assert.match(await evaluate("document.getElementById('result-desc').textContent"),/100 MB/);
  assert.equal(await evaluate("document.getElementById('result-card-preview').style.display"),'none');
  assert.equal(await cards(),2);
  const limitScreenshot=await browser.screenshot('native-folder-limit');
  assert.deepEqual(browser.exceptions,[]);
  // Expected import errors are reported to the UI and console, without uncaught exceptions.
  assert.ok(browser.consoleErrors.every(message=>/Import validation failed|Error importing native world folder/.test(message)),JSON.stringify(browser.consoleErrors));
  console.log(JSON.stringify({passed:true,checks:['unusable archives rejected before storage','partial import with a note','valid empty section accepted','native limit rejected before file reads','source archives unchanged'],screenshots:[partialScreenshot,limitScreenshot]}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('import-failure')}));throw error;}
finally{browser.close();}
