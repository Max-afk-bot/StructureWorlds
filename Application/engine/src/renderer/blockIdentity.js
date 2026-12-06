export function normalizeBlockId(id) {
  if (typeof id !== 'string' || !id.trim()) throw new Error('A block identifier is required.');
  return id.includes(':') ? id : `minecraft:${id}`;
}

export function isAir(id) {
  return ['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air'].includes(normalizeBlockId(id));
}

export function isFluid(id) {
  return ['minecraft:water', 'minecraft:flowing_water', 'minecraft:lava', 'minecraft:flowing_lava'].includes(normalizeBlockId(id));
}
