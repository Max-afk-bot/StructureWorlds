import test from 'node:test';
import assert from 'node:assert/strict';
import {zlibSync,deflateSync,Zlib} from 'fflate';
import {decompressBlock,decompressSnappy,parseSSTable} from '../src/leveldb/bedrockLevelDbReader.js';
import {readVarint32,readVarint64,MAX_LEVELDB_BLOCK_BYTES} from '../src/leveldb/levelDbBinary.js';

const varint=n=>{const result=[];do{result.push((n&127)|(n>127?128:0));n=Math.floor(n/128);}while(n);return Uint8Array.from(result);};
const concat=(...parts)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;};

test('truncated and oversized Snappy literals, copies and lengths are rejected',()=>{
  for(const bytes of [[4,12,65],[1,1,0],[1,4,65,66],[5,0,65],[1,0,65,0],[128]]){
    assert.throws(()=>decompressSnappy(Uint8Array.from(bytes)),/Snappy|database integer/);
  }
  assert.throws(()=>decompressSnappy(varint(MAX_LEVELDB_BLOCK_BYTES+1)),/64 MB/);
});

test('valid Snappy literals and all three overlapping-copy encodings still decode',()=>{
  for(const bytes of [[6,0,97,5,1],[6,0,97,18,1,0],[6,0,97,19,1,0,0,0]]){
    assert.equal(new TextDecoder().decode(decompressSnappy(Uint8Array.from(bytes))),'aaaaaa');
  }
  const literal=new Uint8Array(61).fill(97);
  assert.deepEqual(decompressSnappy(concat(varint(61),Uint8Array.from([240,60]),literal)),literal);
});

test('supported zlib and raw deflate round-trip and corrupt streams fail',()=>{
  const input=new TextEncoder().encode('saved terrain '.repeat(1200));
  assert.deepEqual(decompressBlock(2,zlibSync(input)),input);
  assert.deepEqual(decompressBlock(4,deflateSync(input)),input);
  assert.throws(()=>decompressBlock(2,Uint8Array.of(0)),/compressed|zlib|data/);
  assert.throws(()=>decompressBlock(9,Uint8Array.of(0)),/Unsupported/);
});

test('compressed expansion is stopped at the decoded byte budget',()=>{
  const chunks=[],chunk=new Uint8Array(1024*1024);
  const compressor=new Zlib(data=>chunks.push(data));
  for(let i=0;i<65;i++)compressor.push(chunk,i===64);
  assert.throws(()=>decompressBlock(2,concat(...chunks)),/64 MB/);
});

test('malformed varints terminate without overflow or reading past the record',()=>{
  assert.throws(()=>readVarint32(Uint8Array.of(128),{offset:0}),/Truncated/);
  assert.throws(()=>readVarint32(new Uint8Array(6).fill(255),{offset:0}),/32 bits/);
  assert.throws(()=>readVarint64(new Uint8Array(11).fill(255),{offset:0}),/64 bits/);
  assert.throws(()=>readVarint32(Uint8Array.of(128,1),{offset:0,limit:1}),/Truncated/);
});

test('the tiny malicious SSTable is rejected before a large allocation',()=>{
  const tail=Uint8Array.from([0,0,0,0,1,0,0,0]);
  const data=concat(varint(0x7fffffff),varint(0),varint(0),tail),handle=concat(varint(0),varint(data.length));
  const index=concat(varint(0),varint(1),varint(handle.length),Uint8Array.of(1),handle,tail);
  const footer=new Uint8Array(48);footer.set(concat(varint(0),varint(0),varint(data.length+5),varint(index.length)));
  footer.set([0x57,0xfb,0x80,0x8b,0x24,0x75,0x47,0xdb],40);
  const table=concat(data,new Uint8Array(5),index,new Uint8Array(5),footer),Original=globalThis.Uint8Array;
  let largeAllocations=0;
  globalThis.Uint8Array=new Proxy(Original,{construct(Type,args){if(typeof args[0]==='number'&&args[0]>1024*1024){largeAllocations++;throw Error('Test blocked a large allocation');}return Reflect.construct(Type,args);}});
  try{assert.throws(()=>parseSSTable(table),/Invalid database record lengths/);assert.equal(largeAllocations,0);}
  finally{globalThis.Uint8Array=Original;}
});
