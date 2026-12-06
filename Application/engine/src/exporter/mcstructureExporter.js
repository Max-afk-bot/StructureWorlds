import { TAG, LittleEndianNbtWriter, LittleEndianNbtReader } from '../nbt/littleEndianNbt.js';
import { normalizeBlockId, isFluid, isAir } from '../renderer/blockIdentity.js';

/**
 * Serialize a collection of blocks inside a bounding box into a Minecraft Bedrock .mcstructure file
 * @param {Array} blocks - Array of block objects { id, states, x, y, z }
 * @param {Object} bounds - { minX, minY, minZ, sizeX, sizeY, sizeZ }
 * @param {string} structureName - Name of the structure
 * @returns {Object} { fileName, bytes, sizeBytes, totalBlocks, dimensions }
 */
export function buildMcstructureBinary(blocks, bounds, structureName = 'structure', options = {}) {
  const { minX, minY, minZ, sizeX, sizeY, sizeZ } = bounds;
  if (![minX, minY, minZ, sizeX, sizeY, sizeZ].every(Number.isSafeInteger) ||
      [sizeX, sizeY, sizeZ].some((size) => size < 1 || size > 64)) {
    throw new Error('Structure coordinates must be integers and sizes must be between 1 and 64.');
  }

  // 1. Build Block Palette & Lookup Map
  // Key: name + JSON(states)
  const paletteList = [];
  const paletteIndexMap = new Map();

  // Helper to add to palette
  function getOrCreatePaletteIndex(blockId, states = {}, stateTypes = {}, version = 17959425) {
    const normId = normalizeBlockId(blockId);
    const key = `${normId}|${JSON.stringify(Object.entries(states).sort(([a], [b]) => a.localeCompare(b)))}|${JSON.stringify(stateTypes)}|${version}`;

    if (paletteIndexMap.has(key)) {
      return paletteIndexMap.get(key);
    }

    const index = paletteList.length;
    paletteIndexMap.set(key, index);

    // Build States NBT Compound
    const statesCompound = {};
    for (const [stKey, stVal] of Object.entries(states)) {
      if ([TAG.BYTE,TAG.SHORT,TAG.INT,TAG.STRING].includes(stateTypes[stKey])) {
        statesCompound[stKey] = {type:stateTypes[stKey],value:stVal};
      } else if (typeof stVal === 'boolean') {
        statesCompound[stKey] = { type: TAG.BYTE, value: stVal ? 1 : 0 };
      } else if (typeof stVal === 'number') {
        statesCompound[stKey] = { type: TAG.INT, value: stVal };
      } else {
        statesCompound[stKey] = { type: TAG.STRING, value: String(stVal) };
      }
    }

    paletteList.push({
      name: { type: TAG.STRING, value: normId },
      states: { type: TAG.COMPOUND, value: statesCompound },
      version: { type: TAG.INT, value: version }
    });

    return index;
  }

  // 2. Map blocks to 3D grid
  const totalVolume = sizeX * sizeY * sizeZ;
  const layer0Indices = new Int32Array(totalVolume).fill(-1);
  const layer1Indices = new Int32Array(totalVolume).fill(-1); // waterlogged/extra blocks layer

  let actualBlockCount = 0;

  blocks.forEach((block) => {
    if (options.includeLayer1 === false && block.layer === 1) return;
    if (isAir(block.id) && !options.includeAir) return;
    const dx = block.x - minX;
    const dy = block.y - minY;
    const dz = block.z - minZ;

    if (dx >= 0 && dx < sizeX && dy >= 0 && dy < sizeY && dz >= 0 && dz < sizeZ) {
      // Bedrock indexing: (x * sizeY + y) * sizeZ + z
      const gridIndex = (dx * sizeY + dy) * sizeZ + dz;
      const paletteIndex = getOrCreatePaletteIndex(block.id, block.states || {}, block.stateTypes || {}, block.version);
      if (block.layer === 1) { layer1Indices[gridIndex] = paletteIndex; return; }
      if (layer0Indices[gridIndex] === -1) {
        layer0Indices[gridIndex] = paletteIndex;
        actualBlockCount++;
      } else {
        // Position already occupied in Layer 0: handle waterlogging / secondary layer
        const fluid = isFluid(block.id);
        if (fluid) {
          layer1Indices[gridIndex] = paletteIndex;
          actualBlockCount++;
        } else {
          // If previous was water/fluid, swap so solid is in Layer 0 and fluid in Layer 1
          const prevIdx = layer0Indices[gridIndex];
          const prevEntry = paletteList[prevIdx];
          const prevIsFluid = prevEntry && prevEntry.name && isFluid(prevEntry.name.value);
          if (prevIsFluid) {
            layer1Indices[gridIndex] = prevIdx;
            layer0Indices[gridIndex] = paletteIndex;
          } else {
            layer1Indices[gridIndex] = paletteIndex;
          }
          actualBlockCount++;
        }
      }
    }
  });

  if (options.includeAir) {
    const airIndex = getOrCreatePaletteIndex('minecraft:air');
    for (let i = 0; i < totalVolume; i++) if (layer0Indices[i] === -1) layer0Indices[i] = airIndex;
  }
  if (options.includeLayer1 === false) layer1Indices.fill(-1);

  // Ensure palette is not empty (Bedrock format requirement)
  if (paletteList.length === 0) {
    paletteList.push({
      name: { type: TAG.STRING, value: 'minecraft:air' },
      states: { type: TAG.COMPOUND, value: {} },
      version: { type: TAG.INT, value: 17959425 }
    });
  }

  actualBlockCount = 0;
  for (const layer of [layer0Indices,layer1Indices]) for (const index of layer) if (index>=0 && paletteList[index]?.name.value !== 'minecraft:air') actualBlockCount++;

  // 3. Assemble Root TAG_Compound
  const rootCompound = {
    format_version: { type: TAG.INT, value: 2 },
    size: {
      type: TAG.LIST,
      value: {
        itemType: TAG.INT,
        items: [Math.max(1, Math.round(sizeX)), Math.max(1, Math.round(sizeY)), Math.max(1, Math.round(sizeZ))]
      }
    },
    structure_world_origin: {
      type: TAG.LIST,
      value: {
        itemType: TAG.INT,
        items: [Math.round(minX), Math.round(minY), Math.round(minZ)]
      }
    },
    structure: {
      type: TAG.COMPOUND,
      value: {
        block_indices: {
          type: TAG.LIST,
          value: {
            itemType: TAG.INT_ARRAY,
            items: [layer0Indices, layer1Indices]
          }
        },
        entities: {
          type: TAG.LIST,
          value: {
            itemType: TAG.COMPOUND,
            items: (options && options.includeEntities !== false && Array.isArray(options.entities)) ? options.entities : []
          }
        },
        palette: {
          type: TAG.COMPOUND,
          value: {
            default: {
              type: TAG.COMPOUND,
              value: {
                block_palette: {
                  type: TAG.LIST,
                  value: {
                    itemType: TAG.COMPOUND,
                    items: paletteList
                  }
                },
                block_position_data: {
                  type: TAG.COMPOUND,
                  value: {}
                }
              }
            }
          }
        }
      }
    }
  };

  // 4. Serialize to Little-Endian NBT
  const writer = new LittleEndianNbtWriter();
  writer.writeRootCompound('', rootCompound);
  const bytes = writer.getBytes();

  // If structureName already has an extension or was resolved by resolveUniqueStructureFileName
  let fileName = structureName;
  if (!fileName.includes('.')) {
    const cleanName = structureName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'exported_structure';
    fileName = `${cleanName}.mcstructure`;
  }

  return {
    fileName,
    bytes,
    sizeBytes: bytes.byteLength,
    totalBlocks: actualBlockCount,
    dimensions: [sizeX, sizeY, sizeZ],
    origin: [minX, minY, minZ],
    paletteSize: paletteList.length
  };
}

/**
 * Resolve unique structure file name:
 * - Always use the .mcstructure extension for the NBT binary
 * - If no extension, automatically append .mcstructure
 * - If file name already exists in existingNames, append / increment integer suffix (_1, _2, etc.)
 * @param {string} inputName - Raw name input by user
 * @param {Array<string>} existingNames - List of existing file names
 * @returns {{ fileName: string, baseName: string, extension: string }}
 */
export function resolveUniqueStructureFileName(inputName, existingNames = []) {
  let raw = (inputName || '').trim();
  if (!raw) {
    raw = 'mystructure';
  }

  const extension = '.mcstructure';
  const baseName = raw.replace(/\.mcstructure$/i,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,96) || 'mystructure';

  // 2. Build set of normalized existing names for case-insensitive lookup
  const existingSet = new Set(
    existingNames
      .filter((n) => typeof n === 'string' && n.length > 0)
      .map((n) => n.trim().toLowerCase())
  );

  let candidate = `${baseName}${extension}`;
  if (!existingSet.has(candidate.toLowerCase())) {
    return { fileName: candidate, baseName, extension };
  }

  // 3. Collision detected: increment with integer suffix
  let prefix = baseName;
  let startInt = 1n;
  const numMatch = baseName.match(/^(.*)_(\d+)$/);
  if (numMatch) {
    prefix = numMatch[1];
    startInt = BigInt(numMatch[2]) + 1n;
  }

  let counter = startInt;
  while (true) {
    candidate = `${prefix}_${counter}${extension}`;
    if (!existingSet.has(candidate.toLowerCase())) {
      return {
        fileName: candidate,
        baseName: `${prefix}_${counter}`,
        extension
      };
    }
    counter++;
  }
}

/**
 * Parse a Minecraft Bedrock .mcstructure binary into structured block list & metadata
 * @param {Uint8Array|ArrayBuffer} bytes - Raw binary bytes of .mcstructure file
 * @returns {Object} { sizeX, sizeY, sizeZ, origin, blocks, totalBlocks }
 */
export function parseMcstructureBinary(bytes) {
  const reader = new LittleEndianNbtReader(bytes, {strict:true});
  const { payload } = reader.readRootCompound();
  if (![1,2].includes(payload.format_version) || !payload.structure?.palette?.default?.block_palette || !payload.structure?.block_indices) {
    throw new Error('The file is not a supported Bedrock structure.');
  }

  const size = payload.size || [0, 0, 0];
  const sizeX = size[0] || 0;
  const sizeY = size[1] || 0;
  const sizeZ = size[2] || 0;
  if (![sizeX, sizeY, sizeZ].every((n) => Number.isInteger(n) && n > 0 && n <= 512) || sizeX * sizeY * sizeZ > 16777216) {
    throw new Error('Invalid or excessively large structure dimensions.');
  }

  const origin = payload.structure_world_origin || [0, 0, 0];
  const palette = payload.structure?.palette?.default?.block_palette || [];

  // Support both TAG_List of layers and direct TAG_Int_Array layers
  const layers = [];
  const rawIndices = payload.structure?.block_indices;
  if (Array.isArray(rawIndices)) {
    for (const l of rawIndices) {
      if (l && (Array.isArray(l) || l instanceof Int32Array)) {
        layers.push(l);
      }
    }
  } else if (rawIndices instanceof Int32Array) {
    layers.push(rawIndices);
  }

  const blocks = [];
  const totalVolume = sizeX * sizeY * sizeZ;

  for (const [layerIndex, layer] of layers.entries()) {
    for (let idx = 0; idx < layer.length && idx < totalVolume; idx++) {
      const paletteIdx = layer[idx];
      if (paletteIdx >= 0 && paletteIdx < palette.length) {
        const blockEntry = palette[paletteIdx];
        const blockId = blockEntry.name;
        if (blockId && !isAir(blockId)) {
          const dx = Math.floor(idx / (sizeY * sizeZ));
          const rem = idx % (sizeY * sizeZ);
          const dy = Math.floor(rem / sizeZ);
          const dz = rem % sizeZ;

          blocks.push({
            id: blockId,
            states: blockEntry.states || {},
            stateTypes: blockEntry.states?.__nbtTypes || {},
            version: blockEntry.version,
            layer: layerIndex,
            x: dx,
            y: dy,
            z: dz
          });
        }
      }
    }
  }

  return {
    sizeX,
    sizeY,
    sizeZ,
    origin,
    blocks,
    totalBlocks: blocks.length
  };
}

