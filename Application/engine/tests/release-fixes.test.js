import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveUniqueStructureFileName } from '../src/exporter/mcstructureExporter.js';
import { deleteStructures } from '../src/storage/structureDeletion.js';
import { StructureWorldGame } from '../src/game/structureWorldGame.js';

test('filename collisions increment arbitrarily large numeric suffixes without freezing', () => {
  assert.equal(resolveUniqueStructureFileName('build_9007199254740992', ['build_9007199254740992.mcstructure']).fileName,
    'build_9007199254740993.mcstructure');
  assert.equal(resolveUniqueStructureFileName('build_99999999999999999999', ['build_99999999999999999999.mcstructure', 'build_100000000000000000000.mcstructure']).fileName,
    'build_100000000000000000001.mcstructure');
});

test('failed native deletion keeps the library copy and reports the failed item', async () => {
  const record = { id: 'one', fileName: 'one.mcstructure' }; let localCalls = 0;
  const result = await deleteStructures([record], {
    getExportedStructuresList: async () => JSON.stringify([record]), deleteStructureFile: async () => false
  }, async () => { localCalls++; });
  assert.equal(localCalls, 0); assert.deepEqual(result.deleted, []); assert.equal(result.failed[0].id, 'one');
});

test('deletion results count only completed records and preserve local failures for retry', async () => {
  const records = ['one', 'two'].map(id => ({ id, fileName: id + '.mcstructure' }));
  const result = await deleteStructures(records, null, async ([id]) => { if (id === 'two') throw Error('Storage full'); });
  assert.deepEqual(result.deleted, ['one']); assert.equal(result.failed[0].id, 'two');
});

test('a library-only export can be deleted without requiring a native file', async () => {
  const record = { id: 'one', fileName: 'one.mcstructure' }; let nativeCalls = 0, localCalls = 0;
  const result = await deleteStructures([record], {
    getExportedStructuresList: () => '[]', deleteStructureFile: () => { nativeCalls++; return false; }
  }, async () => { localCalls++; });
  assert.deepEqual(result.deleted, ['one']); assert.equal(nativeCalls, 0); assert.equal(localCalls, 1);
});

test('unreadable native file lists do not delete library records', async () => {
  let localCalls = 0;
  const result = await deleteStructures([{ id: 'one' }], {
    getExportedStructuresList: () => { throw Error('Native storage unavailable'); }, deleteStructureFile() {}
  }, async () => { localCalls++; });
  assert.equal(localCalls, 0); assert.equal(result.failed.length, 1);
});

test('native-only files can be deleted without opening unrelated browser storage',async()=>{
  const record={id:'native_one.mcstructure',fileName:'one.mcstructure'};
  const result=await deleteStructures([record],{
    getExportedStructuresList:async()=>JSON.stringify([record]),deleteStructureFile:async()=>true
  },async()=>{throw Error('Browser storage should not be needed');});
  assert.deepEqual(result.deleted,[record.id]);assert.deepEqual(result.failed,[]);
});

test('settings UI refresh replaces stale highlights and checkbox values', () => {
  const game = Object.create(StructureWorldGame.prototype);
  const buttons = [5, 20].map(value => ({ dataset: { dist: String(value) }, active: value === 5,
    classList: { toggle(name, enabled) { buttons.find(button => button.classList === this).active = enabled; } } }));
  game.renderDistanceSelector = { querySelectorAll: () => buttons };
  game.settings = { renderDistance: 20, fullbright: true, showCoords: false };
  game.toggleFullbrightCheckbox = { checked: false }; game.toggleCoordsCheckbox = { checked: true };
  game.syncGameSettingsUI();
  assert.deepEqual(buttons.map(button => button.active), [false, true]);
  assert.equal(game.toggleFullbrightCheckbox.checked, true); assert.equal(game.toggleCoordsCheckbox.checked, false);
});
