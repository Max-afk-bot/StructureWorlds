export const MAX_LEVELDB_BLOCK_BYTES = 64 * 1024 * 1024;

export function readVarint32(bytes, cursor) {
  const end = cursor.limit ?? bytes.length;
  let value = 0;
  for (let i = 0; i < 5; i++) {
    if (cursor.offset >= end) throw new Error('Truncated database integer.');
    const byte = bytes[cursor.offset++];
    if (i === 4 && byte > 15) throw new Error('Database integer exceeds 32 bits.');
    value += (byte & 127) * 2 ** (i * 7);
    if (!(byte & 128)) return value;
  }
  throw new Error('Invalid database integer.');
}

export function readVarint64(bytes, cursor) {
  const end = cursor.limit ?? bytes.length;
  let value = 0n;
  for (let i = 0; i < 10; i++) {
    if (cursor.offset >= end) throw new Error('Truncated database integer.');
    const byte = bytes[cursor.offset++];
    if (i === 9 && byte > 1) throw new Error('Database integer exceeds 64 bits.');
    value |= BigInt(byte & 127) << BigInt(i * 7);
    if (!(byte & 128)) return value;
  }
  throw new Error('Invalid database integer.');
}
