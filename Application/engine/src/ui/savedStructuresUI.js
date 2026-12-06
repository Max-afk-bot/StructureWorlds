import { escapeHtml } from './html.js';
/**
 * =========================================================================================
 * StructureWorld - Saved Structures Modal & Manager
 * 
 * Developer: Manish aka Max
 * Manages saved .mcstructure exports, list rendering, batch selection & deletion,
 * 3D structure previews, and re-downloading to device storage.
 * =========================================================================================
 */

import { getAllExportedStructures } from '../storage/worldStorage.js';
import { showMinecraftToast, showMinecraftConfirm } from './toastManager.js';
import { deleteStructures } from '../storage/structureDeletion.js';

export function initSavedStructuresUI({ onPreviewStructure }) {
  const exportedStructuresModal = document.getElementById('exported-structures-modal');
  const exportedStructuresBackdrop = document.getElementById('exported-structures-backdrop');
  const closeStructuresModalBtn = document.getElementById('close-structures-modal-btn');
  const closeStructuresBtn = document.getElementById('close-structures-btn');
  const structuresListContainer = document.getElementById('structures-list-container');
  const structureSelectionActionBar = document.getElementById('structure-selection-action-bar');
  const deleteSelectedStructuresBtn = document.getElementById('delete-selected-structures-btn');
  const cancelStructureSelectionBtn = document.getElementById('cancel-structure-selection-btn');
  const selectedStructuresCountBadge = document.getElementById('selected-structures-count-badge');

  let isStructureSelectionMode = false;
  let selectedStructureIds = new Set();
  let structureLongPressTimer = null;
  let structTouchStartX = 0;
  let structTouchStartY = 0;
  let structIsScrolling = false;
  let currentStructuresCache = [];

  function enterStructureSelectionMode(initialStructureId) {
    isStructureSelectionMode = true;
    selectedStructureIds.clear();
    if (initialStructureId) {
      selectedStructureIds.add(initialStructureId);
    }
    updateStructureSelectionUI();
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function toggleStructureSelection(structureId) {
    if (selectedStructureIds.has(structureId)) {
      selectedStructureIds.delete(structureId);
    } else {
      selectedStructureIds.add(structureId);
    }
    updateStructureSelectionUI();
  }

  function exitStructureSelectionMode() {
    if (!isStructureSelectionMode) return;
    isStructureSelectionMode = false;
    selectedStructureIds.clear();
    updateStructureSelectionUI();
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function updateStructureSelectionUI() {
    if (!structureSelectionActionBar) return;

    if (isStructureSelectionMode) {
      structureSelectionActionBar.style.display = 'flex';
      if (structuresListContainer) structuresListContainer.classList.add('selection-mode');
      if (selectedStructuresCountBadge) selectedStructuresCountBadge.textContent = selectedStructureIds.size;

      const cards = document.querySelectorAll('.structure-card');
      cards.forEach((card) => {
        const id = card.getAttribute('data-structure-id');
        const isSelected = selectedStructureIds.has(id);
        const checkbox = card.querySelector('.select-checkbox');

        if (isSelected) {
          card.classList.add('selected');
          if (checkbox) checkbox.textContent = '✓';
        } else {
          card.classList.remove('selected');
          if (checkbox) checkbox.textContent = '';
        }
      });
    } else {
      structureSelectionActionBar.style.display = 'none';
      if (structuresListContainer) structuresListContainer.classList.remove('selection-mode');

      const cards = document.querySelectorAll('.structure-card');
      cards.forEach((card) => {
        card.classList.remove('selected');
        const checkbox = card.querySelector('.select-checkbox');
        if (checkbox) checkbox.textContent = '';
      });
    }
  }

  if (cancelStructureSelectionBtn) {
    cancelStructureSelectionBtn.addEventListener('click', () => {
      exitStructureSelectionMode();
    });
  }

  if (deleteSelectedStructuresBtn) {
    deleteSelectedStructuresBtn.addEventListener('click', async () => {
      if (selectedStructureIds.size === 0) return;
      const count = selectedStructureIds.size;
      showMinecraftConfirm(
        'Delete Structures',
        `Delete ${count} selected structure(s) from app data?`,
        async () => {
          const idsToDelete = Array.from(selectedStructureIds);
          const bridge = window.AndroidNative || window.AndroidBridge;
          const records = idsToDelete.map(id => currentStructuresCache.find(record => record.id === id) ||
            { id, fileName: id.startsWith('native_') ? id.slice(7) : null });
          const result = await deleteStructures(records, bridge);
          selectedStructureIds = new Set(result.failed.map(record => record.id));
          if (!result.failed.length) exitStructureSelectionMode();
          if (result.deleted.length) await renderExportedStructuresList();
          updateStructureSelectionUI();
          if (result.failed.length) {
            showMinecraftToast(result.deleted.length ? 'Some deletions failed' : 'Delete failed',
              `Removed ${result.deleted.length} of ${count}. Failed items remain selected. ${result.failed[0].error}`, '⚠️');
          } else {
            showMinecraftToast('Structures Deleted', `Removed ${result.deleted.length} structure(s) from app data.`, '🗑️');
          }
        },
        null,
        '🗑️'
      );
    });
  }

  function attachStructureCardEvents(cardElement, structId) {
    cardElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (isStructureSelectionMode) return;
      structureLongPressTimer = setTimeout(() => {
        enterStructureSelectionMode(structId);
      }, 500);
    });

    cardElement.addEventListener('mouseup', () => {
      if (structureLongPressTimer) clearTimeout(structureLongPressTimer);
    });

    cardElement.addEventListener('mouseleave', () => {
      if (structureLongPressTimer) clearTimeout(structureLongPressTimer);
    });

    cardElement.addEventListener(
      'touchstart',
      (e) => {
        if (isStructureSelectionMode) return;
        const touch = e.touches[0];
        structTouchStartX = touch.clientX;
        structTouchStartY = touch.clientY;
        structIsScrolling = false;

        structureLongPressTimer = setTimeout(() => {
          if (!structIsScrolling) {
            enterStructureSelectionMode(structId);
          }
        }, 500);
      },
      { passive: true }
    );

    cardElement.addEventListener(
      'touchmove',
      (e) => {
        const touch = e.touches[0];
        const deltaX = Math.abs(touch.clientX - structTouchStartX);
        const deltaY = Math.abs(touch.clientY - structTouchStartY);
        if (deltaX > 10 || deltaY > 10) {
          structIsScrolling = true;
          if (structureLongPressTimer) clearTimeout(structureLongPressTimer);
        }
      },
      { passive: true }
    );

    cardElement.addEventListener('touchend', () => {
      if (structureLongPressTimer) clearTimeout(structureLongPressTimer);
    });

    cardElement.addEventListener('touchcancel', () => {
      if (structureLongPressTimer) clearTimeout(structureLongPressTimer);
    });

    cardElement.addEventListener('click', (e) => {
      if (isStructureSelectionMode) {
        e.stopPropagation();
        e.preventDefault();
        toggleStructureSelection(structId);
      }
    });
  }

  async function renderExportedStructuresList() {
    if (!structuresListContainer) return;
    structuresListContainer.innerHTML = '<div style="color: #8c8273; font-family: monospace; text-align: center; padding: 20px;">Loading structures...</div>';

    try {
      let structures = await getAllExportedStructures();
      if (!structures) structures = [];

      const nativeBridge = window.AndroidNative || window.AndroidBridge;
      if (nativeBridge && nativeBridge.getExportedStructuresList) {
        try {
          const jsonStr = await nativeBridge.getExportedStructuresList();
          const nativeList = JSON.parse(jsonStr || '[]');
          for (const n of nativeList) {
            const exists = structures.some((s) => s.fileName === n.fileName);
            if (!exists) {
              const cleanName = n.fileName.replace(/\.mcstructure$/i, '');
              structures.push({
                id: 'native_' + n.fileName,
                name: cleanName,
                fileName: n.fileName,
                sizeBytes: n.sizeBytes,
                sizeFormatted: (n.sizeBytes / 1024).toFixed(1) + ' KB',
                dateExported: n.lastModified || Date.now(),
                totalBlocks: null,
                dimensions: null
              });
            }
          }
        } catch (e) {
          console.warn('Error reading native structures list:', e);
        }
      }

      currentStructuresCache = structures;

      if (!structures || structures.length === 0) {
        structuresListContainer.innerHTML = `
          <div class="empty-structures-box">
            <span class="empty-structures-icon">🏛</span>
            <div class="empty-structures-title">No Exported Structures Yet</div>
            <div class="empty-structures-desc">
              Enter any Minecraft world in StructureWorld, click <strong>Menu &rarr; Switch to Export Mode</strong>, select an area, and click <strong>Export</strong> to save .mcstructure files here.
            </div>
          </div>
        `;
        return;
      }

      structuresListContainer.innerHTML = '';
      structures.forEach((struct) => {
        const card = document.createElement('div');
        card.className = 'structure-card';
        card.setAttribute('data-structure-id', struct.id);

        const dateStr = struct.dateExported ? new Date(struct.dateExported).toLocaleDateString() : '';
        const dimsStr = struct.dimensions ? `${struct.dimensions.sizeX || struct.dimensions[0] || 16}×${struct.dimensions.sizeY || struct.dimensions[1] || 16}×${struct.dimensions.sizeZ || struct.dimensions[2] || 16}` : 'Unknown size';

        card.innerHTML = `
          <div class="select-checkbox"></div>
          <div class="structure-card-body">
            <div class="structure-card-header">
              <span class="structure-card-name">${escapeHtml(struct.name || 'Unnamed Structure')}</span>
              <span class="structure-card-date">${dateStr}</span>
            </div>
            <div class="structure-card-filename">${escapeHtml(struct.fileName || 'structure.mcstructure')}</div>
            <div class="structure-card-meta">
              <span>📦 ${dimsStr}</span>
              <span>🧱 ${struct.totalBlocks == null ? 'Unknown' : struct.totalBlocks.toLocaleString()} blocks</span>
              <span>💾 ${struct.sizeFormatted || '0 KB'}</span>
            </div>
            <div class="structure-card-actions">
              <button class="struct-btn-preview" type="button" data-id="${escapeHtml(struct.id)}">
                <span>👁️</span> Preview
              </button>
              <button class="struct-btn-download" type="button" data-id="${escapeHtml(struct.id)}">
                <span>📥</span> Download
              </button>
            </div>
          </div>
        `;

        attachStructureCardEvents(card, struct.id);

        const previewBtn = card.querySelector('.struct-btn-preview');
        if (previewBtn) {
          previewBtn.addEventListener('click', async (e) => {
            if (isStructureSelectionMode) return;
            e.stopPropagation();
            closeExportedStructuresModal();
            if (typeof onPreviewStructure === 'function') {
              await onPreviewStructure(struct, () => {
                openExportedStructuresModal();
              });
            }
          });
        }

        const downloadBtn = card.querySelector('.struct-btn-download');
        if (downloadBtn) {
          downloadBtn.addEventListener('click', async (e) => {
            if (isStructureSelectionMode) return;
            e.stopPropagation();
            const bridge = window.AndroidNative || window.AndroidBridge;
            if (bridge && bridge.reDownloadStructure && struct.fileName) {
              try {
                if (await bridge.reDownloadStructure(struct.fileName)) return;
                showMinecraftToast('Download failed', 'Android could not save the file. Your library copy is still available.', '⚠️');
              } catch (error) {
                showMinecraftToast('Download failed', error.message, '⚠️');
              }
              return;
            }
            if (struct.blob) {
              const url = URL.createObjectURL(struct.blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = struct.fileName || 'exported_structure.mcstructure';
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 5000);
            } else {
              showMinecraftToast('Download failed', 'The saved structure file is unavailable.', '⚠️');
            }
          });
        }

        structuresListContainer.appendChild(card);
      });
    } catch (err) {
      console.error('Error fetching exported structures:', err);
      structuresListContainer.innerHTML = '<div style="color: #ff8888; font-family: monospace; text-align: center; padding: 20px;">Failed to load structures from storage.</div>';
    }
  }

  function openExportedStructuresModal() {
    exitStructureSelectionMode();
    renderExportedStructuresList();
    if (exportedStructuresModal && exportedStructuresBackdrop) {
      exportedStructuresModal.classList.add('open');
      exportedStructuresBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeExportedStructuresModal() {
    exitStructureSelectionMode();
    if (exportedStructuresModal && exportedStructuresBackdrop) {
      exportedStructuresModal.classList.remove('open');
      exportedStructuresBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeStructuresModalBtn) closeStructuresModalBtn.addEventListener('click', closeExportedStructuresModal);
  if (closeStructuresBtn) closeStructuresBtn.addEventListener('click', closeExportedStructuresModal);
  if (exportedStructuresBackdrop) exportedStructuresBackdrop.addEventListener('click', closeExportedStructuresModal);

  return {
    openExportedStructuresModal,
    closeExportedStructuresModal,
    renderExportedStructuresList,
    exitStructureSelectionMode,
    isSelectionModeActive: () => isStructureSelectionMode,
    isOpen: () => exportedStructuresModal ? exportedStructuresModal.classList.contains('open') : false
  };
}
