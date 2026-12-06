import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
import {zipSync,strToU8} from 'fflate';
import {TAG,LittleEndianNbtWriter} from '../src/nbt/littleEndianNbt.js';
import {openBrowser,delay} from './browserSession.mjs';

const browser=await openBrowser(pathToFileURL(resolve('dist/index.html')).href,{width:820,height:360});
const {evaluate,send}=browser;
async function until(expression){for(let i=0;i<300;i++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
async function viewport(width,height){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await evaluate("document.querySelector('#game-pause-menu').getAnimations({subtree:true}).forEach(animation=>animation.finish())");
  await delay(350);
}
const measure=()=>evaluate(`(()=>{
  const card=document.querySelector('#game-pause-menu .game-pause-card');
  const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  return {viewport:{width:innerWidth,height:innerHeight},card:rect(card),scrollWidth:card.scrollWidth,clientWidth:card.clientWidth,scrollHeight:card.scrollHeight,clientHeight:card.clientHeight,scrollTop:card.scrollTop,
    title:rect(document.querySelector('#game-pause-menu .pause-title')),columns:getComputedStyle(document.querySelector('.pause-menu-body')).display,
    buttons:[...document.querySelectorAll('#game-pause-menu .pause-action-btn')].map(el=>({id:el.id,minHeight:parseFloat(getComputedStyle(el).minHeight),...rect(el)}))};
})()`);
function fitsCard(m){
  assert.ok(m.card.top>=0&&m.card.bottom<=m.viewport.height+.5,JSON.stringify(m));
  assert.ok(m.card.left>=0&&m.card.right<=m.viewport.width+.5,JSON.stringify(m));
  assert.ok(m.scrollWidth<=m.clientWidth+1,'Unexpected horizontal overflow');
}

try{
  await until("typeof window.handleAndroidBackPress==='function'");
  await until("document.getElementById('first-launch-support-modal').classList.contains('open')");
  // A tiny saved world enters through the packaged app's normal import UI.
  const paletteWriter=new LittleEndianNbtWriter();paletteWriter.writeRootCompound('',{name:{type:TAG.STRING,value:'minecraft:stone'},states:{type:TAG.COMPOUND,value:{}}});
  const palette=paletteWriter.getBytes(),sub=new Uint8Array(4+palette.length);sub.set([9,1,0,0]);sub.set(palette,4);
  const key=new Uint8Array(10);key[8]=47;
  const batch=new Uint8Array(25+sub.length),view=new DataView(batch.buffer);view.setBigUint64(0,1n,true);view.setUint32(8,1,true);batch.set([1,10],12);batch.set(key,14);batch[24]=sub.length;batch.set(sub,25);
  const log=new Uint8Array(7+batch.length);new DataView(log.buffer).setUint16(4,batch.length,true);log[6]=1;log.set(batch,7);
  const datWriter=new LittleEndianNbtWriter();datWriter.writeRootCompound('',{LevelName:{type:TAG.STRING,value:'My World (3)'}});
  const data=datWriter.getBytes(),dat=new Uint8Array(data.length+8);new DataView(dat.buffer).setUint32(0,10,true);new DataView(dat.buffer).setUint32(4,data.length,true);dat.set(data,8);
  const fixture=resolve(browser.profile,'menu-layout.mcworld');await writeFile(fixture,zipSync({'level.dat':dat,'levelname.txt':strToU8('My World (3)'),'db/000001.log':log}));
  await evaluate("document.getElementById('first-launch-dismiss-btn')?.click();document.getElementById('import-btn').click()");
  const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#world-file-input'});await send('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  await until("document.getElementById('result-title').textContent==='World added successfully!'");
  await until("!!document.querySelector('.world-card[data-world-id]')");
  await evaluate("document.getElementById('modal-result-action-btn').click();document.querySelector('.world-card[data-world-id]').click();document.getElementById('enter-world-btn').click()");
  await until("!!window.structureWorldGame?.engine && document.getElementById('game-loading-screen').style.opacity==='0'");
  await evaluate(`(async()=>{await document.fonts.ready;
    window.structureWorldGame.openPauseMenu();
    document.getElementById('pause-cache-val').textContent='worker · 0 sections waiting · 20.0 MB tracked · 4 texture pages · 19 draws · 100% resolution';
  })()`);
  const layouts=[];
  for(const [width,height,columns]of [[820,360,'grid'],[640,320,'grid'],[1280,720,'grid'],[390,844,'block']]){
    await viewport(width,height);const m=await measure();fitsCard(m);assert.equal(m.columns,columns);
    assert.ok(m.title.top>=0&&m.title.bottom<=height);assert.equal(m.buttons.length,4);
    for(const button of m.buttons){assert.ok(button.top>=m.card.top&&button.bottom<=m.card.bottom,JSON.stringify({width,height,button}));assert.ok(button.minHeight>=44&&button.height>=43.5,JSON.stringify({width,height,button}));}
    layouts.push({width,height,cardHeight:m.card.height,columns});
  }
  const screenshot=await browser.screenshot('pause-menu-portrait');
  await viewport(320,240);
  await evaluate(`document.getElementById('pause-world-name').textContent='VeryLongWorldName'.repeat(25);document.getElementById('pause-cache-val').textContent='worker details '.repeat(40)`);
  let small=await measure();fitsCard(small);assert.ok(small.scrollHeight>small.clientHeight);
  const x=small.card.left+small.card.width/2,startY=small.card.bottom-25,endY=small.card.top+25;
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:startY}]});
  for(let i=1;i<=8;i++){await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:startY+(endY-startY)*i/8}]});await delay(20);}
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(300);
  small=await measure();assert.ok(small.scrollTop>0,'Native touch scrolling is blocked');
  await evaluate(`document.querySelector('#game-pause-menu .game-pause-card').scrollTop=1e6`);
  small=await measure();assert.ok(small.buttons.at(-1).bottom<=small.card.bottom);fitsCard(small);
  await evaluate(`const card=document.querySelector('#game-pause-menu .game-pause-card');card.scrollTop=0;document.getElementById('pause-world-name').textContent='My World (3)';document.getElementById('pause-cache-val').textContent='worker · 20 MB tracked';`);
  await viewport(820,360);const landscape=await browser.screenshot('pause-menu-landscape');
  await evaluate("document.getElementById('toggle-game-mode-btn').click()");assert.equal(await evaluate('window.structureWorldGame.currentMode'),'export');assert.equal(await evaluate('window.structureWorldGame.placedStructureBlocks.size'),0);
  await evaluate("window.structureWorldGame.openPauseMenu();document.getElementById('open-game-settings-btn').click()");assert.equal(await evaluate("document.getElementById('game-settings-menu').style.display"),'flex');
  await evaluate("document.getElementById('settings-close-btn').click()");assert.equal(await evaluate("document.getElementById('game-pause-menu').style.display"),'flex');
  await evaluate("document.getElementById('resume-game-btn').click()");assert.equal(await evaluate('window.structureWorldGame.engine.isPaused'),false);
  await evaluate("window.structureWorldGame.openPauseMenu();document.getElementById('exit-game-btn').click()");await until("document.getElementById('game-container').style.display==='none'");
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['four landscape actions visible','portrait layout','small-screen bounds','long names without horizontal overflow','native touch-scroll fallback','mode switch','settings and return','resume','exit'],layouts,screenshots:[landscape,screenshot]}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('menu-failure')}));throw error;}
finally{browser.close();}
