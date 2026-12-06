import { Inflate, Unzlib } from 'fflate';
import { MAX_LEVELDB_BLOCK_BYTES, readVarint32 } from './levelDbBinary.js';

export function decompressSnappy(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const cursor = { offset: 0 }, length = readVarint32(bytes, cursor);
  if (length > MAX_LEVELDB_BLOCK_BYTES) throw new Error('Saved database block exceeds the 64 MB decoded limit.');
  const output = new Uint8Array(length);
  let at = 0;
  while (cursor.offset < bytes.length && at < length) {
    const tag = bytes[cursor.offset++], type = tag & 3;
    if (type === 0) {
      let count = (tag >> 2) + 1;
      if (count > 60) {
        const extra = count - 60;
        if (cursor.offset + extra > bytes.length) throw new Error('Truncated Snappy literal length.');
        count = 1;
        for (let i = 0; i < extra; i++) count += bytes[cursor.offset++] * 2 ** (i * 8);
      }
      if (cursor.offset + count > bytes.length || at + count > length) throw new Error('Truncated or oversized Snappy literal.');
      output.set(bytes.subarray(cursor.offset, cursor.offset + count), at);
      cursor.offset += count; at += count;
    } else {
      const extra = type === 1 ? 1 : type === 2 ? 2 : 4;
      if (cursor.offset + extra > bytes.length) throw new Error('Truncated Snappy copy offset.');
      const count = type === 1 ? ((tag >> 2) & 7) + 4 : (tag >> 2) + 1;
      let offset = type === 1 ? (tag >> 5) * 256 : 0;
      for (let i = 0; i < extra; i++) offset += bytes[cursor.offset++] * 2 ** (i * 8);
      if (offset < 1 || offset > at || at + count > length) throw new Error('Invalid Snappy copy range.');
      for (let i = 0; i < count; i++) { output[at] = output[at - offset]; at++; }
    }
  }
  if (at !== length || cursor.offset !== bytes.length) throw new Error('Snappy block length does not match its saved size.');
  return output;
}

function inflateBounded(Type, bytes) {
  const chunks = []; let length = 0, finished = false;
  const inflater = new Type((chunk, final) => {
    length += chunk.length;
    if (length > MAX_LEVELDB_BLOCK_BYTES) throw new Error('Saved database block exceeds the 64 MB decoded limit.');
    chunks.push(chunk);
    finished = final;
  });
  // Limit each inflate step too; highly compressed input cannot grow one giant intermediate buffer.
  for (let at = 0; at < bytes.length; at += 8192) inflater.push(bytes.subarray(at, at + 8192), at + 8192 >= bytes.length);
  if (!finished) throw new Error('Truncated compressed database block.');
  const result = new Uint8Array(length); let at = 0;
  for (const chunk of chunks) { result.set(chunk, at); at += chunk.length; }
  return result;
}

export function decompressBlock(type, bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw new Error('Empty or invalid saved database block.');
  if (type === 0) {
    if (bytes.length > MAX_LEVELDB_BLOCK_BYTES) throw new Error('Saved database block exceeds the 64 MB decoded limit.');
    return bytes;
  }
  if (type === 1) return decompressSnappy(bytes);
  if (type === 2) return inflateBounded(Unzlib, bytes);
  if (type === 4) return inflateBounded(Inflate, bytes);
  throw new Error(`Unsupported database compression type ${type}.`);
}
