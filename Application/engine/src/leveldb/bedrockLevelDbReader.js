import {readBlockVisuals} from './blockVisuals.js';
// Pure JavaScript Minecraft Bedrock LevelDB & SubChunk Parser
// Reads .ldb (SSTable) and .log (WAL) database files directly in memory
import { LittleEndianNbtReader } from '../nbt/littleEndianNbt.js';
import { decompressBlock } from './levelDbCompression.js';
export { decompressBlock, decompressSnappy } from './levelDbCompression.js';
import { readVarint32, readVarint64, MAX_LEVELDB_BLOCK_BYTES } from './levelDbBinary.js';
import {decodeSection,sectionBlocks} from './subChunkDecoder.js';
export const TERRAIN_PARSER_VERSION = 8;

/**
 * Parse a LevelDB Block (decompressed) into key-value entries
 */
function parseLevelDbBlockEntries(blockBytes) {
  const entries = [];
  if (!blockBytes || blockBytes.length < 8 || blockBytes.length > MAX_LEVELDB_BLOCK_BYTES) throw new Error('Invalid database block size.');

  const view = new DataView(blockBytes.buffer, blockBytes.byteOffset, blockBytes.byteLength);
  // Last 4 bytes of block: number of restart points
  const numRestarts = view.getUint32(blockBytes.length - 4, true);
  const restartsOffset = blockBytes.length - 4 - (numRestarts * 4);
  if (numRestarts < 1 || restartsOffset < 0) throw new Error('Invalid database restart table.');
  let previousRestart = -1;
  for (let i = 0; i < numRestarts; i++) {
    const position = view.getUint32(restartsOffset + i * 4, true);
    if (position > restartsOffset || position < previousRestart || (i === 0 && position !== 0)) throw new Error('Invalid database restart position.');
    previousRestart = position;
  }

  const offsetObj = { offset: 0, limit: restartsOffset };
  let lastKey = new Uint8Array(0);

  while (offsetObj.offset < restartsOffset) {
    const sharedLen = readVarint32(blockBytes, offsetObj);
    const unsharedLen = readVarint32(blockBytes, offsetObj);
    const valLen = readVarint32(blockBytes, offsetObj);

    if (sharedLen > lastKey.length || sharedLen + unsharedLen > MAX_LEVELDB_BLOCK_BYTES ||
        offsetObj.offset + unsharedLen + valLen > restartsOffset) throw new Error('Invalid database record lengths.');

    const fullKey = new Uint8Array(sharedLen + unsharedLen);
    if (sharedLen > 0 && lastKey.length >= sharedLen) {
      fullKey.set(lastKey.subarray(0, sharedLen), 0);
    }
    fullKey.set(blockBytes.subarray(offsetObj.offset, offsetObj.offset + unsharedLen), sharedLen);
    offsetObj.offset += unsharedLen;

    const valBytes = blockBytes.subarray(offsetObj.offset, offsetObj.offset + valLen);
    offsetObj.offset += valLen;

    lastKey = fullKey;
    entries.push({ key: fullKey, value: valBytes });
  }

  return entries;
}

/**
 * Parse a single LevelDB .ldb (SSTable) file into key-value records
 */
export function parseSSTable(fileBytes) {
  const records = [];
  if (!fileBytes || fileBytes.length < 48) return records;

  const bytes = fileBytes instanceof Uint8Array ? fileBytes : new Uint8Array(fileBytes);
  const len = bytes.length;

  // LevelDB Magic Number (last 8 bytes): 0xdb4775248b80fb57
  const magic = [0x57, 0xfb, 0x80, 0x8b, 0x24, 0x75, 0x47, 0xdb];
  let isMagicMatch = true;
  for (let i = 0; i < 8; i++) {
    if (bytes[len - 8 + i] !== magic[i]) {
      isMagicMatch = false;
      break;
    }
  }

  if (!isMagicMatch) {
    return records;
  }

  // Footer: 48 bytes
  const footerOffset = len - 48;
  const offsetObj = { offset: footerOffset, limit: len - 8 };

  // Read metaindex handle
  readVarint64(bytes, offsetObj); // meta offset
  readVarint64(bytes, offsetObj); // meta size

  // Read index block handle
  const indexOffset = Number(readVarint64(bytes, offsetObj));
  const indexSize = Number(readVarint64(bytes, offsetObj));

  if (!Number.isSafeInteger(indexOffset) || !Number.isSafeInteger(indexSize) || indexOffset <= 0 || indexSize < 1 ||
      indexOffset + indexSize + 5 > footerOffset) throw new Error('Invalid database index handle.');

  // Read and decompress index block
  const indexBlockCompressed = bytes.subarray(indexOffset, indexOffset + indexSize);
  const indexCompType = bytes[indexOffset + indexSize]; // 0 = none, 1 = snappy, 2 = zlib, 4 = raw deflate
  const indexBlock = decompressBlock(indexCompType, indexBlockCompressed);
  if (!indexBlock || indexBlock.length === 0) return records;

  const indexEntries = parseLevelDbBlockEntries(indexBlock);

  // Each entry in the index block has a value = BlockHandle (offset, size varints)
  for (const entry of indexEntries) {
    const handleOffsetObj = { offset: 0 };
    const dataOffset = Number(readVarint64(entry.value, handleOffsetObj));
    const dataSize = Number(readVarint64(entry.value, handleOffsetObj));

    if (!Number.isSafeInteger(dataOffset) || !Number.isSafeInteger(dataSize) || dataOffset < 0 || dataSize < 1 ||
        dataOffset + dataSize + 5 > footerOffset) throw new Error('Invalid database data-block handle.');

    const dataBlockCompressed = bytes.subarray(dataOffset, dataOffset + dataSize);
    const dataCompType = bytes[dataOffset + dataSize]; // 0 = none, 1 = snappy, 2 = zlib, 4 = raw deflate

    const dataBlock = decompressBlock(dataCompType, dataBlockCompressed);
    if (!dataBlock || dataBlock.length === 0) continue;

    const dataEntries = parseLevelDbBlockEntries(dataBlock);
    for (const de of dataEntries) {
      if (de.key && de.key.length >= 8) {
        // In SSTable data blocks, keys are InternalKeys: user_key (N bytes) + 8-byte trailer
        // Lowest byte of 64-bit sequence/type trailer is ValueType: 0 = kTypeDeletion, 1 = kTypeValue
        const tagType = de.key[de.key.length - 8];
        if (tagType !== 0 && tagType !== 1) continue;
        const userKey = de.key.subarray(0, de.key.length - 8);
        const trailer = new DataView(de.key.buffer,de.key.byteOffset+de.key.length-8,8).getBigUint64(0,true);
        records.push({key:userKey,value:de.value,sequence:trailer >> 8n,deleted:tagType===0});
      } else {
        records.push(de);
      }
    }
  }

  return records;
}

function parseLogWriteBatch(batchData, records) {
  if (!batchData || batchData.length < 12) return;
  const batchView = new DataView(batchData.buffer, batchData.byteOffset, batchData.byteLength);
  const count = batchView.getUint32(8, true);
  const sequence = batchView.getBigUint64(0,true);

  let bOffset = 12;
  for (let i = 0; i < count && bOffset < batchData.length; i++) {
    const itemType = batchData[bOffset++];
    if (itemType === 1) { // Type 1: Put (Key, Value)
      const kLenObj = { offset: bOffset };
      const kLen = readVarint32(batchData, kLenObj);
      bOffset = kLenObj.offset;
      if (bOffset + kLen > batchData.length) break;
      const key = batchData.subarray(bOffset, bOffset + kLen);
      bOffset += kLen;

      const vLenObj = { offset: bOffset };
      const vLen = readVarint32(batchData, vLenObj);
      bOffset = vLenObj.offset;
      if (bOffset + vLen > batchData.length) break;
      const val = batchData.subarray(bOffset, bOffset + vLen);
      bOffset += vLen;

      records.push({ key, value: val, sequence:sequence+BigInt(i),deleted:false });
    } else if (itemType === 0) { // Type 0: Delete
      const kLenObj = { offset: bOffset };
      const kLen = readVarint32(batchData, kLenObj);
      bOffset = kLenObj.offset;
      if (bOffset+kLen > batchData.length) break;
      records.push({key:batchData.subarray(bOffset,bOffset+kLen),value:new Uint8Array(),sequence:sequence+BigInt(i),deleted:true});
      bOffset += kLen;
    } else {
      break;
    }
  }
}

/**
 * Parse LevelDB .log Write-Ahead Log records
 * Supports full batches (Type 1) as well as fragmented batches (Types 2, 3, 4)
 */
export function parseLogRecords(fileBytes, onRecord = null) {
  const records = [];
  const consume = data => onRecord ? onRecord(data) : parseLogWriteBatch(data,records);
  if (!fileBytes || fileBytes.length < 7) return records;

  const bytes = fileBytes instanceof Uint8Array ? fileBytes : new Uint8Array(fileBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;

  let pendingFragments = [];
  let pendingTotalLen = 0;

  while (offset + 7 <= bytes.length) {
    const remaining = 32768-(offset%32768);
    if (remaining < 7) { offset += remaining; continue; }
    // 4 bytes CRC, 2 bytes Length (LE), 1 byte Type
    const recLen = view.getUint16(offset + 4, true);
    const recType = bytes[offset + 6];
    offset += 7;

    if (recLen+7 > remaining) { pendingFragments=[];pendingTotalLen=0;offset += remaining-7;continue; }
    if (offset + recLen > bytes.length) break;

    if (recType === 1) { // FULL
      pendingFragments = [];
      pendingTotalLen = 0;
      consume(bytes.subarray(offset, offset + recLen));
    } else if (recType === 2) { // FIRST fragment
      pendingFragments = [bytes.subarray(offset, offset + recLen)];
      pendingTotalLen = recLen;
    } else if (recType === 3) { // MIDDLE fragment
      if (pendingFragments.length > 0) {
        pendingFragments.push(bytes.subarray(offset, offset + recLen));
        pendingTotalLen += recLen;
      }
    } else if (recType === 4) { // LAST fragment
      if (pendingFragments.length > 0) {
        pendingFragments.push(bytes.subarray(offset, offset + recLen));
        pendingTotalLen += recLen;

        const assembled = new Uint8Array(pendingTotalLen);
        let curPos = 0;
        for (let f = 0; f < pendingFragments.length; f++) {
          assembled.set(pendingFragments[f], curPos);
          curPos += pendingFragments[f].length;
        }
        pendingFragments = [];
        pendingTotalLen = 0;
        consume(assembled);
      }
    } else if (recType === 0) {
      pendingFragments = [];
      pendingTotalLen = 0;
    }

    offset += recLen;
  }

  return records;
}

// CURRENT points at a version-edit log defining the live SSTables, not every .ldb on disk.
export function readLiveFiles(files) {
  const byName=new Map(files.map(([path,bytes])=>[path.split('/').pop(),bytes]));
  const current=byName.get('CURRENT');
  if (!current) return null;
  const name=new TextDecoder().decode(current).trim();
  if (!/^MANIFEST-\d+$/.test(name) || !byName.has(name)) throw new Error('The world database manifest is missing. Close Minecraft and import a complete backup.');
  const tables=new Set();let logNumber=0n,previousLog=0n;
  parseLogRecords(byName.get(name),bytes=>{
    const cursor={offset:0};
    const skipString=()=>{const length=readVarint32(bytes,cursor);cursor.offset+=length;if(cursor.offset>bytes.length)throw new Error('Truncated database manifest.');};
    while(cursor.offset<bytes.length) {
      const tag=readVarint32(bytes,cursor);
      if(tag===1) skipString();
      else if(tag===2) logNumber=readVarint64(bytes,cursor);
      else if(tag===9) previousLog=readVarint64(bytes,cursor);
      else if(tag===3 || tag===4) readVarint64(bytes,cursor);
      else if(tag===5){readVarint32(bytes,cursor);skipString();}
      else if(tag===6){readVarint32(bytes,cursor);tables.delete(readVarint64(bytes,cursor).toString());}
      else if(tag===7){readVarint32(bytes,cursor);const number=readVarint64(bytes,cursor);readVarint64(bytes,cursor);skipString();skipString();tables.add(number.toString());}
      else throw new Error(`Unsupported database manifest tag ${tag}.`);
    }
  });
  return {tables,logNumber,previousLog};
}

// Public block-list adapter for export and callers that need explicit block objects.
export function parseSubChunkPayload(cx,cz,subChunkY,bytes) {
  return Array.from(sectionBlocks(decodeSection(bytes,subChunkY),cx,cz));
}

/**
 * Scan all LevelDB files and extract world chunks progressively
 * Non-blocking progressive subchunk extraction yielding to event loop
 * @param {Map<string, Uint8Array>|Object} dbFiles - Map of relative path => binary file content
 * @param {Function} [onProgress] - Optional progress callback receiving (ratio: 0.0 - 1.0)
 * @returns {Promise<Map<string, Array>>} Map of "cx,cz" => Array of blocks
 */
export async function extractChunksFromLevelDbFiles(dbFiles, onProgress = null, {compact = false, requireManifest = false} = {}) {
  const chunks = new Map();
  const entries = dbFiles instanceof Map ? Array.from(dbFiles.entries()) : Object.entries(dbFiles);
  const liveFiles=readLiveFiles(entries);
  if (requireManifest && !liveFiles && entries.some(([path])=>path.toLowerCase().endsWith('.ldb'))) throw new Error('The database CURRENT/manifest files are missing. Import a complete saved world folder.');

  let detectedPlayerPos = null;
  let detectedSpawnPos = null;

  // 1. Separate and order files: ldb files sorted by numeric index, then log files
  const ldbFiles = [];
  const logFiles = [];

  for (const [path, content] of entries) {
    if (!content || content.length === 0) continue;
    const lowerPath = path.toLowerCase();

    if (lowerPath.endsWith('level.dat')) {
      try {
        const nbtBytes = content.subarray(8);
        const reader = new LittleEndianNbtReader(nbtBytes);
        const { payload } = reader.readRootCompound();
        if (payload) {
          if (payload.SpawnX !== undefined && payload.SpawnZ !== undefined) {
            detectedSpawnPos = {
              x: payload.SpawnX,
              y: payload.SpawnY !== undefined ? payload.SpawnY : 68,
              z: payload.SpawnZ
            };
          }
          const player = payload.Player || payload.player;
          if (player && (player.Pos || player.pos)) {
            const pos = player.Pos || player.pos;
            if (Array.isArray(pos) && pos.length >= 3) {
              detectedPlayerPos = {
                x: Math.round(pos[0]),
                y: Math.round(pos[1]),
                z: Math.round(pos[2])
              };
            }
          }
        }
      } catch (e) {}
    } else if (lowerPath.endsWith('.ldb')) {
      const number=String(BigInt(path.split('/').pop().split('.')[0]));
      if (!liveFiles || liveFiles.tables.has(number)) ldbFiles.push({ path, content });
    } else if (lowerPath.endsWith('.log') || lowerPath.includes('/log')) {
      const basename=path.split('/').pop();
      const number=/^\d+\.log$/i.test(basename)?BigInt(basename.split('.')[0]):null;
      if (!liveFiles || number!==null && (number>=liveFiles.logNumber || number===liveFiles.previousLog)) logFiles.push({ path, content });
    }
  }

  // Sort LDB files by numeric file number
  ldbFiles.sort((a, b) => {
    const numA = parseInt(a.path.replace(/\D/g, ''), 10) || 0;
    const numB = parseInt(b.path.replace(/\D/g, ''), 10) || 0;
    return numA - numB;
  });

  async function* records(){
    for(const file of ldbFiles){await new Promise(resolve=>setTimeout(resolve,0));yield* parseSSTable(file.content);}
    for(const file of logFiles){await new Promise(resolve=>setTimeout(resolve,0));yield* parseLogRecords(file.content);}
  }

  // Deduplicate subchunks: Map<"cx,cz,subY", { cx, cz, subChunkY, value }>
  // Newer entries (e.g. from newer .ldb or active .log) overwrite older ones!
  const subChunkMap = new Map(),visualRecords=new Map();
  let latestPlayerRecord = null;

  let recordCount=0;
  for await(const {key,value,sequence=0n,deleted=false} of records()){
    if(++recordCount%4096===0)await new Promise(resolve=>setTimeout(resolve,0));
    if (!key || key.length < 9) continue;

    // Check for "~local_player" key (13 bytes)
    if (key.length === 13 && key[0] === 126) {
      const keyStr = String.fromCharCode(...key);
      if (keyStr === '~local_player' && (!latestPlayerRecord || sequence >= latestPlayerRecord.sequence)) {
        latestPlayerRecord = {value:value.slice(),sequence,deleted};
      }
      continue;
    }

    let keyBytes = key;
    if (keyBytes.length === 17 || keyBytes.length === 18 || keyBytes.length === 21 || keyBytes.length === 22) {
      keyBytes = keyBytes.subarray(0, keyBytes.length - 8);
    }

    const visualTag=keyBytes.length===9?8:keyBytes.length===13?12:-1;
    if(visualTag>=0&&keyBytes[visualTag]===49){
      const header=new DataView(keyBytes.buffer,keyBytes.byteOffset,keyBytes.byteLength);
      if(visualTag===12&&header.getInt32(8,true)!==0)continue;
      const cx=header.getInt32(0,true),cz=header.getInt32(4,true),columnKey=`${cx},${cz}`,old=visualRecords.get(columnKey);
      if(!old||sequence>=old.sequence)visualRecords.set(columnKey,{cx,cz,value:value.slice(),sequence,deleted});
      continue;
    }
    const view = new DataView(keyBytes.buffer, keyBytes.byteOffset, keyBytes.byteLength);
    let cx = 0;
    let cz = 0;
    let subChunkY = 0;
    let isSubChunk = false;

    if (keyBytes.length === 9 || keyBytes.length === 10) {
      if (keyBytes[8] === 47) { // 0x2F = '/'
        cx = view.getInt32(0, true);
        cz = view.getInt32(4, true);
        subChunkY = keyBytes.length === 10 ? view.getInt8(9) : 0;
        isSubChunk = true;
      }
    } else if (keyBytes.length === 13 || keyBytes.length === 14) {
      // Dimension format: [cx:4][cz:4][dim:4][0x2F][subChunkY:1]
      const dim = view.getInt32(8, true);
      if (dim === 0 && keyBytes[12] === 47) { // Overworld
        cx = view.getInt32(0, true);
        cz = view.getInt32(4, true);
        subChunkY = keyBytes.length === 14 ? view.getInt8(13) : 0;
        isSubChunk = true;
      }
    }

    if (isSubChunk) {
      const subKey = `${cx},${cz},${subChunkY}`;
      const previous = subChunkMap.get(subKey);
      if (!previous || sequence >= previous.sequence) subChunkMap.set(subKey, { cx, cz, subChunkY, value:value.slice(), sequence, deleted });
    }
  }

  if (latestPlayerRecord && !latestPlayerRecord.deleted) {
    try {
      const {payload} = new LittleEndianNbtReader(latestPlayerRecord.value).readRootCompound();
      const pos = payload?.Pos || payload?.pos;
      if (Array.isArray(pos) && pos.length >= 3 && pos.slice(0,3).every(Number.isFinite)) {
        detectedPlayerPos = {x:Math.round(pos[0]),y:Math.round(pos[1]),z:Math.round(pos[2])};
      }
    } catch (e) {}
  }

  // Parse deduplicated subchunks
  const subChunkEntries = Array.from(subChunkMap.values()).filter(record=>!record.deleted);
  const total = subChunkEntries.length;

  for (let i = 0; i < total; i++) {
    if (i > 0 && i % 80 === 0) {
      if (typeof onProgress === 'function') {
        try {
          onProgress(i / total);
        } catch (e) {}
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const { cx, cz, subChunkY, value } = subChunkEntries[i];
    if (compact) {
      const key = `${cx},${cz}`;
      if (!chunks.has(key)) chunks.set(key,{subChunks:[]});
      // Copy the small payload, so it does not retain a whole decompressed SSTable buffer.
      chunks.get(key).subChunks.push({y:subChunkY,bytes:value.slice()});
      continue;
    }
    const subBlocks = parseSubChunkPayload(cx, cz, subChunkY, value);
    if (subBlocks.length > 0) {
      const chunkKey = `${cx},${cz}`;
      if (!chunks.has(chunkKey)) {
        chunks.set(chunkKey, []);
      }
      const existing = chunks.get(chunkKey);
      for (let b = 0; b < subBlocks.length; b++) {
        existing.push(subBlocks[b]);
      }
    }
  }

  for(const [key,record] of visualRecords){
    const column=chunks.get(key);if(!column||record.deleted)continue;
    try{
      const visuals=readBlockVisuals(record.value,record.cx,record.cz);
      if(compact)column.visuals=visuals;
      else for(const block of column){const visual=visuals[`${block.x},${block.y},${block.z}`];if(visual&&!(block.layer>0))block.visual=visual;}
    }catch(error){column.visualWarning=`Saved block appearance details could not be read: ${error.message}`;}
  }

  if (typeof onProgress === 'function') {
    try {
      onProgress(1.0);
    } catch (e) {}
  }

  // Attach detected positions to chunks Map
  chunks.playerPos = detectedPlayerPos || detectedSpawnPos;
  chunks.spawnPos = detectedSpawnPos;

  return chunks;
}
