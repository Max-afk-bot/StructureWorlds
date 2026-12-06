export const MAX_STRUCTURE_SIZE = 64;

export function selectionFromBlock(block) {
  return {
    minX: block.x + (block.offsetX || 0),
    minY: block.y + (block.offsetY || 0),
    minZ: block.z + (block.offsetZ || 0),
    sizeX: clampSize(block.sizeX),
    sizeY: clampSize(block.sizeY),
    sizeZ: clampSize(block.sizeZ)
  };
}

export function clampSize(value) {
  return Math.max(1, Math.min(MAX_STRUCTURE_SIZE, Math.trunc(Number(value)) || 16));
}

export function blockKey(block) {
  return `${block.x},${block.y},${block.z}`;
}
