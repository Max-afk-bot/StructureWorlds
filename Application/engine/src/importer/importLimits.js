export const MAX_WORLD_BYTES = 100 * 1024 * 1024;
export const MAX_WORLD_FILES = 10000;

export function checkImportSize(bytes, files) {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > MAX_WORLD_BYTES) {
    throw new Error('World too large: the import limit is 100 MB. Choose a smaller world backup.');
  }
  if (!Number.isSafeInteger(files) || files < 0 || files > MAX_WORLD_FILES) {
    throw new Error('World has too many files: the import limit is 10,000 files.');
  }
}
