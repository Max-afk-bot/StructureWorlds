import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeChannel,createNativeFacade,TRUSTED_APP_URL} from '../src/bridge/nativeChannel.js';

class Host extends EventTarget {
  constructor(){super();this.top=this;this.location={href:TRUSTED_APP_URL};}
  message(data,source,port){const event=new Event('message');Object.defineProperties(event,{data:{value:data},source:{value:source},ports:{value:[port]}});this.dispatchEvent(event);}
}
const delay=()=>new Promise(resolve=>setTimeout(resolve,10));

test('only the trusted main document can create a native channel',()=>{
  const host=new Host();host.top={};assert.throws(()=>createNativeChannel(host),/main page/);
  host.top=host;host.location.href='https://www.youtube.com';assert.throws(()=>createNativeChannel(host),/main page/);
});

test('child-frame messages and guessed tokens cannot claim the native connection',async()=>{
  const host=new Host(),channel=createNativeChannel(host),ports=new MessageChannel(),token='native-session-token-123456789';let calls=0;
  ports.port2.onmessage=({data})=>{calls++;const request=JSON.parse(data);ports.port2.postMessage(JSON.stringify({id:request.id,result:'connected'}));};
  try{
    assert.equal(host.__structureWorldNativeBootstrap(token),true);
    const result=channel.invoke('getShizukuStatus');
    host.message(token,{},ports.port1);host.message('wrong-token',null,ports.port1);await delay();assert.equal(calls,0);
    host.message(token,null,ports.port1);assert.equal(await result,'connected');assert.equal(calls,1);
    assert.equal(host.__structureWorldNativeBootstrap,undefined);
    await assert.rejects(channel.invoke('arbitraryJavaMethod'),/Unsupported/);
    await assert.rejects(channel.invoke('creditReward',[20]),/Unsupported/);
    await assert.rejects(channel.invoke('addCoins',[20]),/Unsupported/);
  }finally{channel.dispose();ports.port2.close();}
});

test('chunked responses are assembled and native errors are propagated',async()=>{
  const host=new Host(),channel=createNativeChannel(host),ports=new MessageChannel(),token='native-session-token-123456789';
  ports.port2.onmessage=({data})=>{const request=JSON.parse(data);if(request.method==='getShizukuStatus'){
    ports.port2.postMessage(JSON.stringify({id:request.id,chunk:'first ',done:false}));
    ports.port2.postMessage(JSON.stringify({id:request.id,chunk:'second',done:true}));
  }else ports.port2.postMessage(JSON.stringify({id:request.id,error:'Storage unavailable'}));};
  try{
    host.__structureWorldNativeBootstrap(token);host.message(token,null,ports.port1);
    assert.equal(await channel.invoke('getShizukuStatus'),'first second');
    await assert.rejects(channel.invoke('deleteStructureFile',['one.mcstructure']),/Storage unavailable/);
  }finally{channel.dispose();ports.port2.close();}
});

test('closing a page rejects unfinished native requests',async()=>{
  const host=new Host(),channel=createNativeChannel(host),ports=new MessageChannel(),token='native-session-token-123456789';
  try{
    host.__structureWorldNativeBootstrap(token);host.message(token,null,ports.port1);
    const request=channel.invoke('getShizukuStatus');const rejected=assert.rejects(request,/connection closed/);
    await delay();channel.dispose();await rejected;
  }finally{channel.dispose();ports.port2.close();}
});

test('temporary file reads combine bounded Base64 chunks without corrupt padding',async()=>{
  const input=Uint8Array.from({length:110003},(_,i)=>i%251);let reads=0;
  const facade=createNativeFacade({async invoke(method,[path,offset]){
    assert.equal(method,'readTempWorldFileChunk');assert.equal(path,'db/000001.ldb');reads++;
    const nextOffset=Math.min(offset+49152,input.length);
    return JSON.stringify({size:input.length,nextOffset,end:nextOffset===input.length,data:Buffer.from(input.subarray(offset,nextOffset)).toString('base64')});
  }});
  const result=await facade.getTempWorldFileBase64('db/000001.ldb');
  assert.deepEqual(new Uint8Array(Buffer.from(result,'base64')),input);assert.equal(reads,3);
});

test('file-size changes and stalled reads fail instead of returning partial worlds',async()=>{
  for(const reply of [
    {size:1,nextOffset:0,end:false,data:''},
    {size:105000000,nextOffset:0,end:true,data:''},
    {size:1,nextOffset:1,end:true,data:'bad'}
  ]){
    const facade=createNativeFacade({invoke:async()=>JSON.stringify(reply)});
    await assert.rejects(facade.getTempWorldFileBase64('level.dat'),/changed|invalid/);
  }
  let reads=0;
  const changed=createNativeFacade({invoke:async()=>JSON.stringify(++reads===1?
    {size:49153,nextOffset:49152,end:false,data:Buffer.alloc(49152).toString('base64')}:
    {size:49154,nextOffset:49154,end:true,data:'AAA='})});
  await assert.rejects(changed.getTempWorldFileBase64('level.dat'),/changed|invalid/);
});
