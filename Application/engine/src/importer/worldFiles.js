export function normalizeWorldPath(path) {
  const parts = String(path || '').replace(/\\/g, '/').split('/').filter(part => part && part !== '.');
  if (parts.includes('..')) throw new Error('The world backup contains an unsafe folder path.');
  return parts.join('/');
}

export function selectWorldRoot(paths) {
  const roots = new Set();
  for (const path of paths) {
    if (/^(level\.dat|level\.dat_old)$/i.test(path.split('/').pop())) {
      roots.add(path.slice(0, path.lastIndexOf('/') + 1));
    }
  }
  if (roots.size > 1) throw new Error('This selection contains more than one Minecraft world. Choose one world folder or backup.');
  return roots.size ? roots.values().next().value : null;
}

export function relativeWorldPath(path, root) {
  return root !== null && path.startsWith(root) ? path.slice(root.length) : null;
}

export function isWorldDatabasePath(relative) {
  if (!relative) return false;
  const lower = relative.toLowerCase();
  if (lower.startsWith('db/')) return !lower.endsWith('/');
  // Retain support for backups with the database files directly beside level.dat.
  return !lower.includes('/') && (/\.(ldb|log)$/.test(lower) || lower === 'current' || lower.startsWith('manifest-'));
}
