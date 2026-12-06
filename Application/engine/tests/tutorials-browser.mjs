import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openBrowser,delay} from './browserSession.mjs';

// Serve only the current build, using in-memory fixtures rather than external video playback.
const files=new Map();
for(const entry of await readdir('dist',{recursive:true,withFileTypes:true})){
  if(entry.isFile()){
    const path=(entry.parentPath+'/'+entry.name).replaceAll('\\','/');
    files.set('/'+path.slice('dist/'.length),await readFile(path));
  }
}
const types={html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',ttf:'font/ttf'};
const fileOrigin=process.argv.includes('--file-origin');
const server=fileOrigin?null:createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const body=files.get(path==='/'?'/index.html':path);
  res.writeHead(body?200:404,{'Content-Type':types[path.split('.').pop()]||(path==='/'?'text/html':'application/octet-stream')});
  res.end(body);
});
if(server)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=fileOrigin?pathToFileURL(resolve('dist')).href:'http://127.0.0.1:'+server.address().port;
const browser=await openBrowser('about:blank',{width:390,height:844});
async function until(expression){
  for(let i=0;i<100;i++){if(await browser.evaluate(expression))return;await delay(100);}
  throw Error('Timed out: '+expression);
}
try {
  await browser.send('Network.enable');
  await browser.send('Network.setBlockedURLs',{urls:['*youtube.com/*','*youtube-nocookie.com/*']});
  await browser.send('Page.navigate',{url:base+(fileOrigin?'/index.html':'/')});
  await until("typeof window.handleAndroidBackPress==='function'");
  const expectedOrigin=fileOrigin?await browser.evaluate('location.origin'):base;
  await until("document.getElementById('first-launch-support-modal').classList.contains('open')");
  await browser.evaluate("document.getElementById('first-launch-dismiss-btn').click()");
  assert.equal(await browser.evaluate("document.querySelectorAll('.tutorial-iframe[src]').length"),0,'Hidden players must not load');
  const ids=['RToThQjY-20','NhPtZwMNM4s','BN47VDUGg1o','WGlXO_d8dsw','xaCJZVDtJlw'];
  assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('#view-tutorials iframe')].map(f=>f.dataset.videoId)"),ids);
  assert.equal(await browser.evaluate("document.querySelector('.tutorial-video-box').id"),'tutorial-full-guide');
  await browser.evaluate("document.querySelector('.menu-item[data-view=\"tutorials\"]').click()");
  await browser.evaluate('document.fonts.ready.then(()=>true)');
  for(let i=0;i<5;i++){
    await browser.evaluate(`document.querySelectorAll('#view-tutorials iframe')[${i}].scrollIntoView({block:'center'})`);
    await until(`!!document.querySelectorAll('#view-tutorials iframe')[${i}].contentDocument?.querySelector('iframe')`);
    const player=await browser.evaluate(`(()=>{const frame=document.querySelectorAll('#view-tutorials iframe')[${i}],p=frame.contentDocument.querySelector('iframe');return {wrapper:frame.src,src:p.src,policy:p.referrerPolicy,allow:p.allow,fullscreen:p.allowFullscreen};})()`);
    const url=new URL(player.src);
    assert.equal(url.origin,'https://www.youtube.com');assert.equal(url.pathname,'/embed/'+ids[i]);
    assert.equal(url.searchParams.get('origin'),expectedOrigin);
    assert.equal(player.policy,'strict-origin-when-cross-origin');assert.ok(player.fullscreen&&player.allow.includes('web-share'));
    if(i===1)assert.equal(url.searchParams.get('si'),'hLyRrN3feUIpeM_f');
  }
  const layouts=[];
  for(const[width,height]of [[390,844],[820,360],[320,568]]){
    await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await browser.evaluate("document.querySelector('.tutorials-scroll-container').scrollTop=0");await delay(200);
    const layout=await browser.evaluate(`(()=>{const r=document.getElementById('tutorial-full-guide').getBoundingClientRect();return {width:innerWidth,height:innerHeight,top:r.top,left:r.left,right:r.right,overflow:document.documentElement.scrollWidth>innerWidth,playersFit:[...document.querySelectorAll('#view-tutorials .tutorial-iframe')].every(e=>e.clientWidth>=200&&e.clientHeight>=200),titlesFit:[...document.querySelectorAll('.video-box-title')].every(e=>e.scrollWidth<=e.clientWidth)}})()`);
    assert.ok(layout.top>=0&&layout.top<height&&layout.left>=0&&layout.right<=width,JSON.stringify(layout));
    assert.ok(!layout.overflow&&layout.playersFit&&layout.titlesFit,JSON.stringify(layout));layouts.push(layout);
  }
  await browser.evaluate("document.querySelector('.menu-item[data-view=\"home\"]').click()");
  await until("document.querySelectorAll('#view-tutorials iframe[src]').length===0");
  await browser.evaluate("document.getElementById('grant-access-btn').click()");
  await until("document.getElementById('grant-access-modal').classList.contains('open')");
  await browser.evaluate("document.getElementById('back-to-video-btn').click()");
  await until("!!document.getElementById('tutorial-iframe').contentDocument?.querySelector('iframe')");await delay(350);
  const popup=await browser.evaluate("(()=>{const r=document.getElementById('grant-access-modal').getBoundingClientRect(),f=document.getElementById('tutorial-iframe');return {top:r.top,bottom:r.bottom,height:innerHeight,src:f.contentDocument.querySelector('iframe').src};})()");
  assert.ok(popup.top>=0&&popup.bottom<=popup.height,JSON.stringify(popup));
  assert.equal(new URL(popup.src).pathname,'/embed/'+ids[1]);assert.equal(new URL(popup.src).searchParams.get('si'),'hLyRrN3feUIpeM_f');
  await browser.evaluate("document.getElementById('close-grant-modal-btn').click()");
  await until("!document.getElementById('tutorial-iframe').hasAttribute('src')");
  assert.equal(await browser.evaluate("document.querySelectorAll('a[href=\"https://discord.gg/9Kr8Xqt2w\"]').length"),4);
  assert.equal(await browser.evaluate("document.querySelectorAll('a[href*=\"discord.gg/worldeditor\"]').length"),0);
  assert.ok(await browser.evaluate("document.body.textContent.trimStart().startsWith('98')"));
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,origin:expectedOrigin,checks:['five responsive embedded videos','full walkthrough first','provided share token and referrer policy','minimum player dimensions and wrapping titles','hidden players unloaded','access help reuses video one','four Discord invites updated','watermark retained'],layouts}));
} finally {browser.close();server?.closeAllConnections();server?.close();}
