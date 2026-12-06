import { deleteMultipleStructuresFromStorage } from './worldStorage.js';

// Native files and IndexedDB cannot share a transaction; keep failed records available to retry.
export async function deleteStructures(records, bridge, deleteLocal = deleteMultipleStructuresFromStorage) {
  const deleted = [], failed = [];
  let nativeNames = new Set();
  if (bridge?.deleteStructureFile) {
    try {
      if (!bridge.getExportedStructuresList) throw new Error('Android structure files could not be checked.');
      const files = JSON.parse(await bridge.getExportedStructuresList());
      if (!Array.isArray(files)) throw new Error('Android returned an invalid file list.');
      nativeNames = new Set(files.map(file => file.fileName));
    } catch (error) {
      return { deleted, failed: records.map(record => ({ id: record.id, error: error.message })) };
    }
  }
  for (const record of records) {
    try {
      if (nativeNames.has(record.fileName) && !await bridge.deleteStructureFile(record.fileName)) {
        throw new Error(`Could not delete ${record.fileName} from Android app storage.`);
      }
      if (!record.id.startsWith('native_')) await deleteLocal([record.id]);
      deleted.push(record.id);
    } catch (error) {
      failed.push({ id: record.id, error: error.message });
    }
  }
  return { deleted, failed };
}
