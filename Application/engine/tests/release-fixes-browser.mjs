import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openBrowser,delay} from './browserSession.mjs';
import {worldArchive} from './importFixtures.js';

const server=await createServer({server:{host:'127.0.0.1',port:4175,strictPort:true},logLevel:'error'});
let browser;
try{
  await server.listen();browser=await openBrowser('http://127.0.0.1:4175/',{width:360,height:820});
  const {evaluate,send}=browser;
  async function until(expression){for(let n=0;n<300;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
  await send('Network.enable');await send('Network.setBlockedURLs',{urls:['*youtube.com/*','*youtube-nocookie.com/*']});
  await until("typeof window.handleAndroidBackPress==='function'");
  await evaluate("document.getElementById('first-launch-dismiss-btn')?.click();document.getElementById('import-btn').click()");
  const fixture=resolve(browser.profile,'settings-state.mcworld');await writeFile(fixture,worldArchive());
  const{root}=await send('DOM.getDocument');const{nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});
  await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine && document.getElementById('game-loading-screen').style.opacity==='0'");
  await evaluate("window.settingsFixtureWorld=window.structureWorldGame.currentWorld;window.structureWorldGame.exitGame()");
  await until("document.getElementById('game-container').style.display==='none'");
  await evaluate("document.querySelector('.menu-item[data-view=\"settings\"]').click();document.querySelector('#app-render-distance-selector [data-dist=\"20\"]').click();document.querySelector('#app-fov-selector [data-fov=\"85\"]').click();document.getElementById('app-toggle-coords-checkbox').click()");
  const fits=await evaluate("(()=>{const s=document.querySelector('#view-settings .settings-scroll-body');return s.scrollWidth===s.clientWidth;})()");assert.ok(fits);
  await evaluate('window.structureWorldGame.enterGame(window.settingsFixtureWorld)');
  assert.deepEqual(await evaluate("({distance:window.structureWorldGame.engine.renderDistance,highlight:document.querySelector('#render-distance-selector .active').dataset.dist,fov:window.structureWorldGame.engine.camera.fov,fovHighlight:document.querySelector('#fov-selector .active').dataset.fov,coords:document.getElementById('toggle-coords-checkbox').checked})"),{distance:20,highlight:'20',fov:85,fovHighlight:'85',coords:false});
  await evaluate('window.structureWorldGame.exitGame()');

  // The same UI must handle real asynchronous native results, including failures.
  await evaluate(`window.nativeDeleteSucceeds=false;window.nativeListFails=false;window.nativeFiles=[{fileName:'retry.mcstructure',sizeBytes:20}];window.AndroidNative={
    getExportedStructuresList:async()=>{if(window.nativeListFails)throw Error('Native file list unavailable');return JSON.stringify(window.nativeFiles);},
    deleteStructureFile:async()=>{await new Promise(r=>setTimeout(r,25));if(!window.nativeDeleteSucceeds)return false;window.nativeFiles=[];return true;},
    reDownloadStructure:async()=>{throw Error('Android storage unavailable');}
  };document.querySelector('.menu-item[data-view="exported-structures"],.menu-item[data-view="structures"]').click()`);
  await until("!!document.querySelector('.structure-card')");
  await evaluate("document.querySelector('.struct-btn-download').click()");
  await until("document.getElementById('mc-toast-title').textContent==='Download failed'");
  await evaluate("document.querySelector('.structure-card').dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true}))");await delay(550);
  await evaluate("document.querySelector('.structure-card').dispatchEvent(new MouseEvent('mouseup',{button:0,bubbles:true}));document.getElementById('delete-selected-structures-btn').click();document.getElementById('mc-confirm-ok-btn').click()");
  await until("document.getElementById('mc-toast-title').textContent==='Delete failed'");
  assert.equal(await evaluate("document.querySelectorAll('.structure-card.selected').length"),1);
  await evaluate("window.nativeListFails=true;document.getElementById('delete-selected-structures-btn').click();document.getElementById('mc-confirm-ok-btn').click()");
  await until("document.getElementById('mc-toast-desc').textContent.includes('Native file list unavailable')");
  assert.equal(await evaluate("document.querySelectorAll('.structure-card.selected').length"),1);
  await evaluate("window.nativeListFails=false;window.nativeDeleteSucceeds=true;document.getElementById('delete-selected-structures-btn').click();document.getElementById('mc-confirm-ok-btn').click()");
  await until("document.getElementById('mc-toast-title').textContent==='Structures Deleted'");
  assert.equal(await evaluate("document.querySelectorAll('.structure-card').length"),0);

  // Simulate Android's main-frame handoff while a real opaque-origin child tries to steal it.
  const security=await evaluate(`(async()=>{
    const {createNativeChannel,TRUSTED_APP_URL}=await import('/src/bridge/nativeChannel.js');
    const host={location:{href:TRUSTED_APP_URL},addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window)};host.top=host;
    const client=createNativeChannel(host),ports=new MessageChannel(),token='browser-native-token-123456789';let calls=0;
    ports.port2.onmessage=({data})=>{calls++;const request=JSON.parse(data);ports.port2.postMessage(JSON.stringify({id:request.id,result:'native-connected'}));};
    try{
      host.__structureWorldNativeBootstrap(token);
      const report=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Hostile-frame probe timed out')),5000);const listener=event=>{if(event.data?.type==='hostile-result'){clearTimeout(timer);window.removeEventListener('message',listener);resolve(event.data);}};window.addEventListener('message',listener);});
      const frame=document.createElement('iframe');frame.sandbox='allow-scripts';frame.hidden=true;
      frame.srcdoc='<script>const ports=new MessageChannel();parent.postMessage('+JSON.stringify(token)+',"*",[ports.port1]);let blocked=false;try{parent.AndroidNative.getExportedStructuresList()}catch(e){blocked=true}parent.postMessage({type:"hostile-result",nativeType:typeof window.AndroidNative,parentBlocked:blocked},"*");<\\/script>';
      document.body.append(frame);const hostile=await report;const stolenCalls=calls;
      window.dispatchEvent(new MessageEvent('message',{data:token,source:null,ports:[ports.port1]}));
      const result=await client.invoke('getShizukuStatus');frame.remove();return {hostile,stolenCalls,result,calls};
    }finally{client.dispose();ports.port2.close();}
  })()`);
  assert.equal(security.hostile.nativeType,'undefined');assert.ok(security.hostile.parentBlocked);assert.equal(security.stolenCalls,0);assert.equal(security.result,'native-connected');assert.equal(security.calls,1);
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,checks:['settings highlights match saved and actual values after re-entry','settings stay within phone width','async native download failure feedback','failed deletion remains selected','successful retry removes the item','opaque child cannot access the facade or claim the channel','trusted main channel still works'],security}));
}catch(error){if(browser)console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors}));throw error;}
finally{browser?.close();await server.close();}
