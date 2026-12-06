import { unzip } from 'fflate';
import {readSavedTerrain} from '../terrain/workerClient.js';
import { TERRAIN_PARSER_VERSION } from '../leveldb/bedrockLevelDbReader.js';
import { MAX_WORLD_BYTES, MAX_WORLD_FILES, checkImportSize } from './importLimits.js';
import { normalizeWorldPath, selectWorldRoot, relativeWorldPath, isWorldDatabasePath } from './worldFiles.js';

/**
 * Format bytes into human-readable string (KB, MB)
 */
export function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * Extract base64 image data URL from raw bytes
 */
export function bytesToDataUrl(bytes, mimeType = 'image/jpeg') {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:${mimeType};base64,` + btoa(binary);
}

/**
 * Extract world name from level.dat Little-Endian NBT if levelname.txt is missing
 */
export function parseLevelNameFromLevelDat(levelDatBytes) {
  try {
    const textDecoder = new TextDecoder('utf-8', { fatal: false });
    const fullText = textDecoder.decode(levelDatBytes);

    // Look for "LevelName" tag marker in NBT stream
    const nameIndex = fullText.indexOf('LevelName');
    if (nameIndex !== -1) {
      const slice = fullText.slice(nameIndex + 9, nameIndex + 65);
      const cleaned = slice.replace(/[^\x20-\x7E]/g, '').trim();
      if (cleaned.length > 0) {
        return cleaned.slice(0, 32);
      }
    }
  } catch (err) {
    console.warn('Could not parse LevelName from level.dat:', err);
  }
  return null;
}

export function detectIfFlatWorldFromLevelDat(levelDatBytes) {
  try {
    if (!levelDatBytes || levelDatBytes.length === 0) return false;
    const textDecoder = new TextDecoder('utf-8', { fatal: false });
    const fullText = textDecoder.decode(levelDatBytes);
    return fullText.includes('flatworldlayers') || 
           fullText.includes('Flat') || 
           fullText.includes('flat') || 
           fullText.includes('Generator\x02') || 
           fullText.includes('Generator\x00\x00\x00\x02');
  } catch (err) {
    return false;
  }
}

/**
 * Recursively read files from a FileSystemDirectoryHandle (window.showDirectoryPicker)
 */
export async function readDirectoryHandleRecursive(dirHandle, currentPath = '', budget = {bytes:0,files:0}) {
  const fileList = [];
  // Polyfill or standard for-await on entries() or values()
  const entriesIterable = dirHandle.values ? dirHandle.values() : dirHandle.entries();
  for await (const entry of entriesIterable) {
    const item = Array.isArray(entry) ? entry[1] : entry;
    const itemName = item.name;
    const entryPath = currentPath ? `${currentPath}/${itemName}` : itemName;

    if (item.kind === 'file') {
      let file;
      try {
        file = await item.getFile();
      } catch (err) {
        console.warn(`Could not read file ${entryPath}:`, err);
        continue;
      }
      budget.bytes += file.size;
      budget.files++;
      checkImportSize(budget.bytes, budget.files);
      Object.defineProperty(file, 'webkitRelativePath', {value:entryPath,writable:true,configurable:true});
      fileList.push(file);
    } else if (item.kind === 'directory') {
      const subFiles = await readDirectoryHandleRecursive(item, entryPath, budget);
      fileList.push(...subFiles);
    }
  }
  return fileList;
}

/**
 * Validate and process an imported world source:
 * 1. FileSystemDirectoryHandle (Direct folder picker)
 * 2. FileList / File[] (Folder input or multi-file selection from inside folder)
 * 3. Single File:
 *    - if level.dat: handles folder's core file
 *    - if .mcworld or .zip: unzips and validates archive
 *
 * @param {File|FileList|File[]|FileSystemDirectoryHandle} input - Uploaded entity
 * @param {Function} onProgress - Progress callback: (percent, message) => void
 * @returns {Promise<Object>} Validated world record ready for storage
 */
export async function validateAndExtractWorld(input, onProgress = () => {}) {
  // 1. Directory Handle (showDirectoryPicker)
  if (input && typeof input.values === 'function' && input.kind === 'directory') {
    onProgress(10, 'Level 1: Reading directory contents...');
    const files = await readDirectoryHandleRecursive(input, input.name);
    if (!files || files.length === 0) {
      throw new Error(`Wrong folder: Directory '${input.name}' is empty.`);
    }
    return await processFileList(files, onProgress, input.name);
  }

  // 2. FileList or Array of Files (from webkitdirectory or multi-file select)
  const isFileList = (typeof FileList !== 'undefined' && input instanceof FileList);
  const isFileArray = Array.isArray(input) && input.length > 0 && (
    (typeof File !== 'undefined' && input[0] instanceof File) ||
    (input[0] && typeof input[0].arrayBuffer === 'function')
  );

  if (isFileList || isFileArray) {
    const fileArray = Array.from(input);
    return await processFileList(fileArray, onProgress);
  }

  // 3. Single File (.mcworld, .zip, or level.dat)
  const isSingleFile = (typeof File !== 'undefined' && input instanceof File) || (
    input && typeof input.arrayBuffer === 'function' && typeof input.name === 'string'
  );
  if (isSingleFile) {
    const fileName = (input.name || '').toLowerCase();
    // If user navigated inside world folder and selected level.dat
    if (fileName === 'level.dat' || fileName === 'level.dat_old') {
      throw new Error('level.dat alone does not contain world blocks. Choose the complete world folder or a .mcworld/.zip backup.');
    }
    // Otherwise treat as .mcworld / .zip archive
    return await processArchiveFile(input, onProgress);
  }

  throw new Error('Please choose a complete world folder or a .mcworld/.zip backup.');
}

/**
 * Process a list of files from a folder or multi-file selection
 */
async function processFileList(fileArray, onProgress, rootNameOverride = '') {
  onProgress(15, 'Level 1: Inspecting folder files...');
  checkImportSize(0, fileArray.length);

  let totalSize = 0;
  let levelDatFile = null;
  let levelNameFile = null;
  let worldIconFile = null;
  let dbFiles = [];
  let rootFolderName = rootNameOverride || '';
  const paths = fileArray.map(file => normalizeWorldPath(file.webkitRelativePath || file.name));
  const selectedRoot = selectWorldRoot(paths);

  for (let i = 0; i < fileArray.length; i++) {
    const f = fileArray[i];
    totalSize += (f.size || 0);
    checkImportSize(totalSize, i + 1);

    const relPath = paths[i];
    const parts = relPath.split('/');
    const relative = relativeWorldPath(relPath, selectedRoot);
    if (relative === null) continue;
    const simpleName = relative.toLowerCase();

    if (parts.length > 1 && !rootFolderName) {
      rootFolderName = parts[0];
    }

    if (simpleName === 'level.dat') {
      levelDatFile = f;
    } else if (!levelDatFile && simpleName === 'level.dat_old') {
      levelDatFile = f;
    } else if (simpleName === 'levelname.txt') {
      levelNameFile = f;
    } else if (simpleName === 'world_icon.jpeg' || simpleName === 'world_icon.png') {
      worldIconFile = f;
    } else if (isWorldDatabasePath(relative)) {
      dbFiles.push(f);
    }
  }

  // Structure check: must contain level.dat
  if (!levelDatFile) {
    throw new Error("Missing 'level.dat'. Choose the complete Minecraft Bedrock world folder or a .mcworld/.zip backup.");
  }

  // Level 2: Medium - Bedrock Metadata & Verification
  onProgress(50, 'Level 2: Verifying level.dat and Bedrock records...');

  const levelDatBuffer = await levelDatFile.arrayBuffer();
  const levelDatBytes = new Uint8Array(levelDatBuffer);
  if (levelDatBytes.length < 8) {
    throw new Error("Wrong folder: 'level.dat' is empty or corrupted.");
  }

  // Determine World Name
  let worldName = '';
  if (levelNameFile) {
    try {
      const txt = await levelNameFile.text();
      worldName = txt.trim();
    } catch (e) {
      console.warn('Failed reading levelname.txt:', e);
    }
  }

  if (!worldName) {
    worldName = parseLevelNameFromLevelDat(levelDatBytes);
  }

  if (!worldName) {
    worldName = rootFolderName || 'Imported World';
  }

  // Level 3: Thumbnail Extraction & Assembly
  onProgress(80, 'Level 3: Extracting world thumbnail and metadata...');

  let iconUrl = null;
  if (worldIconFile) {
    try {
      const iconBuffer = await worldIconFile.arrayBuffer();
      const mime = worldIconFile.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      iconUrl = bytesToDataUrl(new Uint8Array(iconBuffer), mime);
    } catch (e) {
      console.warn('Failed reading world icon:', e);
    }
  }

  if (!iconUrl) {
    iconUrl = '/assets/ui/grass_block.svg';
  }

  // Extract chunks from LevelDB files if available
  let parsedChunks = null;
  let importWarnings = [];
  const storedDbFiles = {'level.dat':levelDatBytes};
  let detectedPlayer = null;
  if (dbFiles.length > 0) {
    onProgress(88, `Level 3: Parsing real Bedrock terrain (${dbFiles.length} database files)...`);
    try {
      const dbFileMap = new Map();
      if (levelDatBytes) {
        dbFileMap.set('level.dat', levelDatBytes);
      }
      for (const f of dbFiles) {
        const rawRel = (f.webkitRelativePath || f.name || '').replace(/\\/g, '/');
        const simpleName = rawRel.split('/').pop();
        const buf = await f.arrayBuffer();
        const u8 = new Uint8Array(buf);
        if (dbFileMap.has(simpleName)) throw new Error('The selected world contains duplicate database filenames. Choose a clean backup of one world.');
        dbFileMap.set(simpleName, u8);
        storedDbFiles[simpleName] = u8;
      }
      const rawChunks = await readSavedTerrain(dbFileMap, (ratio) => {
        onProgress(88 + Math.round(ratio * 7), `Level 3: Parsing real Bedrock terrain (${Math.round(ratio * 100)}%)...`);
      }, {compact:true,requireManifest:true});
      importWarnings = rawChunks.importWarnings || [];
      if (rawChunks && rawChunks.size > 0) {
        parsedChunks = {};
        for (const [k, v] of rawChunks.entries()) {
          parsedChunks[k] = v;
        }
      }
      if (rawChunks && rawChunks.playerPos) {
        detectedPlayer = rawChunks.playerPos;
      }
    } catch (err) {
      throw new Error(`Could not read this world's saved terrain. ${err.message}`);
    }
  }

  if (!parsedChunks) throw new Error('No saved terrain was found. Choose the complete world folder or a .mcworld/.zip backup.');

  onProgress(95, 'Saving world to local app storage...');

  const cleanBase = (worldName || rootFolderName || 'imported_world').replace(/[^a-zA-Z0-9_-]/g, '_');
  const folderIdentifier = `imported_${cleanBase}_${Math.random().toString(36).substr(2, 5)}`;

  const worldRecord = {
    id: 'world_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    name: worldName,
    folderName: 'imported/' + folderIdentifier,
    sizeBytes: totalSize,
    sizeFormatted: formatBytes(totalSize),
    iconUrl: iconUrl,
    type: 'imported',
    fileCount: fileArray.length,
    isFlat: detectIfFlatWorldFromLevelDat(levelDatBytes) || /flat/i.test(worldName),
    playerX: detectedPlayer ? detectedPlayer.x : undefined,
    playerY: detectedPlayer ? detectedPlayer.y : undefined,
    playerZ: detectedPlayer ? detectedPlayer.z : undefined,
    terrainParserVersion: TERRAIN_PARSER_VERSION,
    chunks: parsedChunks,
    importWarnings,
    dbFiles: storedDbFiles,
    dateAdded: Date.now()
  };

  onProgress(100, 'World added successfully!');
  return worldRecord;
}

/**
 * Process a .mcworld or .zip archive file
 */
async function processArchiveFile(file, onProgress) {
  const MAX_SIZE_BYTES = MAX_WORLD_BYTES;
  if (file.size > MAX_SIZE_BYTES) {
    throw new Error(`Wrong file: File size (${formatBytes(file.size)}) exceeds the 100MB limit.`);
  }

  onProgress(10, 'Level 1: Inspecting archive structure...');

  const arrayBuffer = await file.arrayBuffer();
  const fileBytes = new Uint8Array(arrayBuffer);

  onProgress(25, 'Level 1: Unpacking world archive...');

  let unzippedEntries = null;
  try {
    unzippedEntries = await new Promise((resolve, reject) => {
      let unpackedBytes=0,entryCount=0;
      unzip(fileBytes,{filter:entry=>{
        unpackedBytes+=entry.originalSize;entryCount++;
        return unpackedBytes<=MAX_SIZE_BYTES && entryCount<=MAX_WORLD_FILES;
      }}, (err, unzipped) => {
        if (unpackedBytes>MAX_SIZE_BYTES || entryCount>MAX_WORLD_FILES) return reject(new Error('Expanded world exceeds the 100 MB / 10,000-file import limit.'));
        if (err) return reject(new Error('Wrong file: Not a valid zip or .mcworld archive.'));
        resolve(unzipped);
      });
    });
  } catch (err) {
    throw new Error(err.message || 'Unable to read the world archive.');
  }

  // 1. Normalize all paths: convert backslashes to forward slashes, strip leading slashes/dots, and filter macOS metadata
  const normalizedEntries = Object.create(null);
  for (const rawKey of Object.keys(unzippedEntries)) {
    const cleanKey = normalizeWorldPath(rawKey);
    if (cleanKey.includes('__MACOSX/') || cleanKey.split('/').pop().startsWith('._')) {
      continue;
    }
    if (Object.hasOwn(normalizedEntries, cleanKey)) throw new Error('The world backup contains duplicate file paths. Choose a clean backup.');
    normalizedEntries[cleanKey] = unzippedEntries[rawKey];
  }

  const filePaths = Object.keys(normalizedEntries);
  if (filePaths.length === 0) {
    throw new Error('Wrong file: Archive is completely empty.');
  }

  // 2. Find level.dat case-insensitively anywhere in archive
  let levelDatPath = null;
  const rootPrefix = selectWorldRoot(filePaths);

  for (const p of filePaths) {
    const parts = p.split('/');
    const lastPart = parts[parts.length - 1].toLowerCase();
    if (lastPart === 'level.dat' && relativeWorldPath(p, rootPrefix)?.toLowerCase() === 'level.dat') {
      levelDatPath = p;
      break;
    }
  }

  // Fallback to level.dat_old if level.dat was not found
  if (!levelDatPath) {
    for (const p of filePaths) {
      const parts = p.split('/');
      const lastPart = parts[parts.length - 1].toLowerCase();
      if (lastPart === 'level.dat_old' && relativeWorldPath(p, rootPrefix)?.toLowerCase() === 'level.dat_old') {
        levelDatPath = p;
        break;
      }
    }
  }

  if (!levelDatPath || !normalizedEntries[levelDatPath]) {
    throw new Error("Wrong file: Missing essential 'level.dat' file.");
  }

  // Read only database files belonging to the selected world root.
  const dbEntries = filePaths.filter(path => isWorldDatabasePath(relativeWorldPath(path, rootPrefix)));

  if (dbEntries.length === 0) {
    throw new Error("Wrong file: Missing 'db/' LevelDB database folder.");
  }

  // Level 2: Medium - Bedrock Metadata & LevelDB Verification
  onProgress(55, 'Level 2: Verifying level.dat and LevelDB records...');

  const levelDatData = normalizedEntries[levelDatPath];
  if (!levelDatData || levelDatData.length < 8) {
    throw new Error("Wrong file: 'level.dat' is empty or corrupted.");
  }

  // Determine World Name
  let worldName = '';
  const levelNameCandidate = filePaths.find((p) => {
    return relativeWorldPath(p, rootPrefix)?.toLowerCase() === 'levelname.txt';
  });

  if (levelNameCandidate && normalizedEntries[levelNameCandidate]) {
    try {
      const decoder = new TextDecoder('utf-8');
      worldName = decoder.decode(normalizedEntries[levelNameCandidate]).trim();
    } catch (e) {
      console.warn('Failed reading levelname.txt:', e);
    }
  }

  if (!worldName) {
    worldName = parseLevelNameFromLevelDat(levelDatData);
  }

  if (!worldName) {
    worldName = file.name.replace(/\.(mcworld|zip)$/i, '');
  }

  // Verify LevelDB has core storage files
  const hasCurrentOrManifest = dbEntries.some((p) => {
    const filename = p.split('/').pop().toLowerCase();
    return filename === 'current' || filename.startsWith('manifest') || filename.endsWith('.ldb') || filename.endsWith('.log');
  });

  if (!hasCurrentOrManifest) {
    throw new Error("Wrong file: 'db/' folder contains no valid LevelDB storage files.");
  }

  // Level 3: Extra - Deep Bedrock Integrity & Thumbnail Extraction
  onProgress(80, 'Level 3: Extracting world thumbnail and metadata...');

  let iconUrl = null;
  const iconJpegPath = filePaths.find(p => relativeWorldPath(p, rootPrefix)?.toLowerCase() === 'world_icon.jpeg');
  const iconPngPath = filePaths.find(p => relativeWorldPath(p, rootPrefix)?.toLowerCase() === 'world_icon.png');

  if (iconJpegPath && normalizedEntries[iconJpegPath] && normalizedEntries[iconJpegPath].length > 0) {
    try {
      iconUrl = bytesToDataUrl(normalizedEntries[iconJpegPath], 'image/jpeg');
    } catch (e) {
      console.warn('Failed encoding world_icon.jpeg:', e);
    }
  } else if (iconPngPath && normalizedEntries[iconPngPath] && normalizedEntries[iconPngPath].length > 0) {
    try {
      iconUrl = bytesToDataUrl(normalizedEntries[iconPngPath], 'image/png');
    } catch (e) {
      console.warn('Failed encoding world_icon.png:', e);
    }
  }

  if (!iconUrl) {
    iconUrl = '/assets/ui/grass_block.svg';
  }

  // Extract real Bedrock LevelDB terrain and blocks from archive
  let parsedChunks = null;
  let importWarnings = [];
  let detectedPlayerArchive = null;
  const storedDbFiles = {'level.dat':levelDatData};
  const dbFileMap = new Map();
  if (levelDatData) {
    dbFileMap.set('level.dat', levelDatData);
  }

  for (const p of dbEntries) {
    const entryData = normalizedEntries[p];
    if (!entryData || entryData.length === 0) continue;

    const simple = p.split('/').pop();
    if (dbFileMap.has(simple)) throw new Error('The selected world contains duplicate database filenames. Choose a clean backup of one world.');
    dbFileMap.set(simple, entryData);
    storedDbFiles[simple] = entryData;
  }

  if (dbFileMap.size > 0) {
    try {
      onProgress(88, `Level 3: Parsing real Bedrock terrain (${dbFileMap.size} database files)...`);
      const rawChunks = await readSavedTerrain(dbFileMap, (ratio) => {
        onProgress(88 + Math.round(ratio * 7), `Level 3: Parsing real Bedrock terrain (${Math.round(ratio * 100)}%)...`);
      }, {compact:true,requireManifest:true});
      importWarnings = rawChunks.importWarnings || [];
      if (rawChunks && rawChunks.size > 0) {
        parsedChunks = {};
        for (const [k, v] of rawChunks.entries()) {
          parsedChunks[k] = v;
        }
      }
      if (rawChunks && rawChunks.playerPos) {
        detectedPlayerArchive = rawChunks.playerPos;
      }
    } catch (err) {
      throw new Error(`Could not read this world's saved terrain. ${err.message}`);
    }
  }

  if (!parsedChunks) throw new Error('No saved terrain was found. Choose a complete .mcworld/.zip backup.');

  onProgress(95, 'Saving world to local app storage...');

  const cleanBaseName = file.name.replace(/\.(mcworld|zip)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const folderIdentifier = `imported_${cleanBaseName}_${Math.random().toString(36).substr(2, 5)}`;

  const worldRecord = {
    id: 'world_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    name: worldName,
    folderName: 'imported/' + folderIdentifier,
    sizeBytes: file.size,
    sizeFormatted: formatBytes(file.size),
    iconUrl: iconUrl,
    type: 'imported',
    fileCount: filePaths.length,
    isFlat: detectIfFlatWorldFromLevelDat(levelDatData) || /flat/i.test(worldName) || /flat/i.test(file.name),
    playerX: detectedPlayerArchive ? detectedPlayerArchive.x : undefined,
    playerY: detectedPlayerArchive ? detectedPlayerArchive.y : undefined,
    playerZ: detectedPlayerArchive ? detectedPlayerArchive.z : undefined,
    terrainParserVersion: TERRAIN_PARSER_VERSION,
    chunks: parsedChunks,
    importWarnings,
    dbFiles: storedDbFiles,
    dateAdded: Date.now()
  };

  onProgress(100, 'World added successfully!');
  return worldRecord;
}
