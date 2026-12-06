import {spawn} from 'node:child_process';
import {mkdtemp,writeFile} from 'node:fs/promises';

export const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function openBrowser(url,{width=1440,height=960,ageGroup='adult'}={}){
  if(url.startsWith('http')){const response=await fetch(url);if(!response.ok)throw Error('Preview server returned HTTP '+response.status);}
  const profile=await mkdtemp('/tmp/structureworld-art-browser-');
  const chrome=spawn('/usr/bin/chromium',['--headless','--no-sandbox','--allow-file-access-from-files','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let socket;
  try{
    const endpoint=await new Promise((resolve,reject)=>{
      let output='';const timeout=setTimeout(()=>reject(Error('Chromium startup timed out: '+output.slice(-500))),20000);
      chrome.stderr.on('data',chunk=>{output+=chunk;const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timeout);resolve(match[1]);}});
      chrome.on('exit',code=>{clearTimeout(timeout);reject(Error('Chromium exited '+code+': '+output.slice(-500)));});
    });
    const pages=await(await fetch(`http://127.0.0.1:${new URL(endpoint).port}/json/list`)).json();
    socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
    let seq=0;const pending=new Map(),exceptions=[],consoleErrors=[];
    socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id){const p=pending.get(message.id);if(!p)return;pending.delete(message.id);clearTimeout(p.timer);message.error?p.reject(Error(JSON.stringify(message.error))):p.resolve(message.result);}if(message.method==='Runtime.exceptionThrown')exceptions.push(message.params.exceptionDetails);if(message.method==='Runtime.consoleAPICalled'&&message.params.type==='error')consoleErrors.push(message.params.args.map(a=>a.value||a.description||'').join(' '));};
    const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('Chromium command timed out: '+method));},30000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
    const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
    await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    // Ordinary feature fixtures use an eligible profile; age-gate regressions pass null explicitly.
    if(ageGroup!==null)await send('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('structureworld_age_group',${JSON.stringify(ageGroup)});}catch{}`});
    await send('Page.navigate',{url});
    return {send,evaluate,exceptions,consoleErrors,profile,async screenshot(name){const result=await send('Page.captureScreenshot',{format:'png'});const path=profile+'/'+name+'.png';await writeFile(path,Buffer.from(result.data,'base64'));return path;},close(){socket.close();chrome.kill('SIGTERM');}};
  }catch(error){socket?.close();chrome.kill('SIGTERM');throw error;}
}
