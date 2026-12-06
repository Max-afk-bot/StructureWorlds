import { escapeHtml } from './html.js';
/**
 * =========================================================================================
 * StructureWorld - World Import Modal Pipeline
 * 
 * Developer: Manish aka Max
 * Manages manual world import (Folder, Archive), 3-level validation progress,
 * and Android native SAF / direct file bridge handshakes.
 * =========================================================================================
 */

import { validateAndExtractWorld } from '../importer/worldValidator.js';
import { saveWorldToStorage } from '../storage/worldStorage.js';
import { openNativeFolderPicker, getNativeTempFileList, getNativeTempFileBase64, isNativeAvailable } from '../bridge/androidBridge.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function initImportModal({ onWorldImported }) {
  const importBtn = document.getElementById('import-btn');
  const importModal = document.getElementById('import-modal');
  const importModalBackdrop = document.getElementById('import-modal-backdrop');
  const closeImportModalBtn = document.getElementById('close-import-modal-btn');
  const modalImportFolderBtn = document.getElementById('modal-import-folder-btn');
  const modalImportArchiveBtn = document.getElementById('modal-import-archive-btn');
  const modalImportDropzone = document.getElementById('modal-import-dropzone');
  const worldFolderInput = document.getElementById('world-folder-input');
  const worldFileInput = document.getElementById('world-file-input');

  const modalViewInitial = document.getElementById('modal-view-initial');
  const modalViewLoading = document.getElementById('modal-view-loading');
  const modalViewResult = document.getElementById('modal-view-result');

  const importProgressFill = document.getElementById('import-progress-fill');
  const importProgressMsg = document.getElementById('import-progress-msg');
  const importProgressPercent = document.getElementById('import-progress-percent');
  const badgeLevel1 = document.getElementById('badge-level-1');
  const badgeLevel2 = document.getElementById('badge-level-2');
  const badgeLevel3 = document.getElementById('badge-level-3');

  const resultTitle = document.getElementById('result-title');
  const resultDesc = document.getElementById('result-desc');
  const resultCardPreview = document.getElementById('result-card-preview');
  const modalResultActionBtn = document.getElementById('modal-result-action-btn');

  function showModalState(state) {
    if (modalViewInitial) modalViewInitial.style.display = state === 'initial' ? 'flex' : 'none';
    if (modalViewLoading) modalViewLoading.style.display = state === 'loading' ? 'flex' : 'none';
    if (modalViewResult) modalViewResult.style.display = state === 'result' ? 'flex' : 'none';
  }

  function resetModalToInitial() {
    showModalState('initial');
    if (worldFolderInput) worldFolderInput.value = '';
    if (worldFileInput) worldFileInput.value = '';
    if (importProgressFill) importProgressFill.style.width = '0%';
    if (importProgressPercent) importProgressPercent.textContent = '0%';
    if (badgeLevel1) badgeLevel1.className = 'level-badge active';
    if (badgeLevel2) badgeLevel2.className = 'level-badge';
    if (badgeLevel3) badgeLevel3.className = 'level-badge';
  }

  function openImportModal() {
    resetModalToInitial();
    if (importModal && importModalBackdrop) {
      importModal.classList.add('open');
      importModalBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeImportModal() {
    if (importModal && importModalBackdrop) {
      importModal.classList.remove('open');
      importModalBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (importBtn) importBtn.addEventListener('click', openImportModal);
  if (closeImportModalBtn) closeImportModalBtn.addEventListener('click', closeImportModal);
  if (importModalBackdrop) importModalBackdrop.addEventListener('click', closeImportModal);

  // 1. Folder Picker Button (Native Android Directory Tree Picker, Desktop File System Access API, or fallback)
  if (modalImportFolderBtn) {
    modalImportFolderBtn.addEventListener('click', async () => {
      try {
        if (await openNativeFolderPicker()) {
          return;
        }

        if (typeof window.showDirectoryPicker === 'function' && window.isSecureContext && !navigator.userAgent.includes('Android')) {
          window.showDirectoryPicker({ mode: 'read' })
            .then((dirHandle) => {
              if (dirHandle) executeWorldImport(dirHandle);
            })
            .catch((err) => {
              if (err.name === 'AbortError') return;
              console.warn('showDirectoryPicker cancelled or failed, falling back to input:', err);
              if (worldFolderInput) worldFolderInput.click();
            });
          return;
        }

        if (worldFolderInput) worldFolderInput.click();
      } catch (error) { window.__onNativeFolderError(error.message); }
    });
  }

  // Global Android Native Bridge Callbacks for Folder Tree Picker
  window.__onNativeFolderLoading = (status) => {
    showModalState('loading');
    if (importProgressFill) importProgressFill.style.width = '15%';
    if (importProgressPercent) importProgressPercent.textContent = '15%';
    if (importProgressMsg) importProgressMsg.textContent = status || 'Scanning world directory...';
  };

  window.__onNativeFolderCancelled = () => {
    console.log('Native folder picker was cancelled by user');
  };

  window.__onNativeFolderError = (errorMsg) => {
    console.error('Native folder picker error:', errorMsg);
    showModalState('result');
    if (resultTitle) {
      resultTitle.textContent = 'Folder Read Error';
      resultTitle.className = 'modal-result-title error';
    }
    if (resultDesc) {
      resultDesc.textContent = errorMsg || 'Could not access or copy the selected folder.';
    }
    if (modalResultActionBtn) {
      modalResultActionBtn.className = 'modal-action-btn retry-btn';
      modalResultActionBtn.innerHTML = '<span class="btn-text">Try Again</span>';
      modalResultActionBtn.onclick = () => resetModalToInitial();
    }
  };

  window.__onNativeWorldFolderReady = async (folderName) => {
    try {
      showModalState('loading');
      if (importProgressFill) importProgressFill.style.width = '25%';
      if (importProgressPercent) importProgressPercent.textContent = '25%';
      if (importProgressMsg) importProgressMsg.textContent = 'Loading world files...';

      const filePaths = await getNativeTempFileList();
      if (!filePaths || filePaths.length === 0) {
        throw new Error(`Directory '${folderName}' is empty or contains no readable files.`);
      }

      console.log(`Native folder ready: ${folderName} (${filePaths.length} files)`);
      if (importProgressFill) importProgressFill.style.width = '35%';
      if (importProgressPercent) importProgressPercent.textContent = '35%';
      if (importProgressMsg) importProgressMsg.textContent = `Reading ${filePaths.length} files...`;

      const virtualFiles = [];
      for (let i = 0; i < filePaths.length; i++) {
        const relPath = filePaths[i];
        const base64Data = await getNativeTempFileBase64(relPath);

        const binaryStr = atob(base64Data || '');
        const bytes = new Uint8Array(binaryStr.length);
        for (let j = 0; j < binaryStr.length; j++) {
          bytes[j] = binaryStr.charCodeAt(j);
        }

        const fileName = relPath.includes('/') ? relPath.substring(relPath.lastIndexOf('/') + 1) : relPath;
        const fileBlob = new File([bytes], fileName);
        Object.defineProperty(fileBlob, 'webkitRelativePath', {
          value: relPath,
          writable: true,
          configurable: true
        });
        virtualFiles.push(fileBlob);
      }

      await executeWorldImport(virtualFiles);

    } catch (err) {
      console.error('Error importing native world folder:', err);
      showModalState('result');
      if (resultCardPreview) { resultCardPreview.style.display = 'none'; resultCardPreview.replaceChildren(); }
      if (resultTitle) {
        resultTitle.textContent = 'Wrong file or folder';
        resultTitle.className = 'modal-result-title error';
      }
      if (resultDesc) {
        resultDesc.textContent = err.message || 'The selected folder is not a valid Minecraft Bedrock world.';
      }
      if (modalResultActionBtn) {
        modalResultActionBtn.className = 'modal-action-btn retry-btn';
        modalResultActionBtn.innerHTML = '<span class="btn-text">Try Again</span>';
        modalResultActionBtn.onclick = () => resetModalToInitial();
      }
    } finally {
      if (isNativeAvailable() && window.AndroidNative.cleanupTempWorld) {
        try { await window.AndroidNative.cleanupTempWorld(); } catch (error) { console.warn('Temporary world cleanup failed:', error); }
      }
    }
  };

  // 2. Archive Button
  if (modalImportArchiveBtn && worldFileInput) {
    modalImportArchiveBtn.addEventListener('click', () => {
      worldFileInput.click();
    });
  }

  async function executeWorldImport(source) {
    if (!source) return;

    showModalState('loading');

    const updateProgress = (percent, msg) => {
      if (importProgressFill) importProgressFill.style.width = `${percent}%`;
      if (importProgressPercent) importProgressPercent.textContent = `${percent}%`;
      if (importProgressMsg) importProgressMsg.textContent = msg;

      if (percent < 50) {
        if (badgeLevel1) badgeLevel1.className = 'level-badge active';
        if (badgeLevel2) badgeLevel2.className = 'level-badge';
        if (badgeLevel3) badgeLevel3.className = 'level-badge';
      } else if (percent < 80) {
        if (badgeLevel1) badgeLevel1.className = 'level-badge done';
        if (badgeLevel2) badgeLevel2.className = 'level-badge active';
        if (badgeLevel3) badgeLevel3.className = 'level-badge';
      } else {
        if (badgeLevel1) badgeLevel1.className = 'level-badge done';
        if (badgeLevel2) badgeLevel2.className = 'level-badge done';
        if (badgeLevel3) badgeLevel3.className = 'level-badge active';
      }
    };

    try {
      updateProgress(15, 'Level 1: Inspecting world files...');
      await sleep(250);

      const worldRecord = await validateAndExtractWorld(source, (percent, msg) => {
        updateProgress(percent, msg);
      });

      if (badgeLevel1) badgeLevel1.className = 'level-badge done';
      if (badgeLevel2) badgeLevel2.className = 'level-badge done';
      if (badgeLevel3) badgeLevel3.className = 'level-badge done';
      updateProgress(100, 'Saving to app storage...');
      await sleep(300);

      await saveWorldToStorage(worldRecord);

      showModalState('result');
      if (resultTitle) {
        resultTitle.textContent = 'World added successfully!';
        resultTitle.className = 'modal-result-title success';
      }

      if (resultDesc) {
        const note = worldRecord.importWarnings?.length ? ` Note: ${worldRecord.importWarnings.join(' ')}` : '';
        resultDesc.textContent = `Added to app storage (${worldRecord.sizeFormatted}).${note}`;
      }

      if (resultCardPreview) {
        resultCardPreview.style.display = 'block';
        resultCardPreview.innerHTML = `
          <div class="world-card" style="cursor: default;">
            <div class="world-thumb-wrapper">
              <img class="world-thumb" src="${escapeHtml(worldRecord.iconUrl)}" alt="${escapeHtml(worldRecord.name)}" />
            </div>
            <div class="world-details">
              <span class="world-name">${escapeHtml(worldRecord.name)}</span>
              <span class="world-folder">${escapeHtml(worldRecord.folderName)}</span>
            </div>
          </div>
        `;
      }

      if (modalResultActionBtn) {
        modalResultActionBtn.className = 'modal-action-btn';
        modalResultActionBtn.innerHTML = '<span class="btn-text">Done</span>';
        modalResultActionBtn.onclick = () => {
          closeImportModal();
        };
      }

      if (typeof onWorldImported === 'function') {
        await onWorldImported();
      }

    } catch (err) {
      console.error('Import validation failed:', err);

      showModalState('result');
      if (resultTitle) {
        resultTitle.textContent = 'Wrong file or folder';
        resultTitle.className = 'modal-result-title error';
      }

      if (resultDesc) {
        resultDesc.textContent = err.message || 'The selected folder or file is not a valid Minecraft Bedrock world.';
      }

      if (resultCardPreview) {
        resultCardPreview.style.display = 'none';
        resultCardPreview.innerHTML = '';
      }

      if (modalResultActionBtn) {
        modalResultActionBtn.className = 'modal-action-btn retry-btn';
        modalResultActionBtn.innerHTML = '<span class="btn-text">Try Again</span>';
        modalResultActionBtn.onclick = () => {
          resetModalToInitial();
        };
      }
    }
  }

  if (worldFolderInput) {
    worldFolderInput.addEventListener('change', (event) => {
      if (event.target.files && event.target.files.length > 0) {
        executeWorldImport(event.target.files);
      }
    });
  }

  if (worldFileInput) {
    worldFileInput.addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      if (file) {
        executeWorldImport(file);
      }
    });
  }

  async function getFilesFromDataTransfer(dataTransfer) {
    const files = [];
    if (dataTransfer.items && dataTransfer.items.length > 0) {
      const queue = [];
      for (let i = 0; i < dataTransfer.items.length; i++) {
        const item = dataTransfer.items[i];
        if (typeof item.webkitGetAsEntry === 'function') {
          const entry = item.webkitGetAsEntry();
          if (entry) queue.push(entry);
        } else {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }

      async function traverseEntry(entry, currentPath = '') {
        const fullPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;
        if (entry.isFile) {
          await new Promise((resolve) => {
            entry.file((file) => {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: fullPath,
                writable: true,
                configurable: true
              });
              files.push(file);
              resolve();
            }, () => resolve());
          });
        } else if (entry.isDirectory) {
          const dirReader = entry.createReader();
          const readAllEntries = async () => {
            return new Promise((resolve) => {
              dirReader.readEntries(async (entries) => {
                if (!entries || entries.length === 0) {
                  resolve();
                } else {
                  for (let j = 0; j < entries.length; j++) {
                    await traverseEntry(entries[j], fullPath);
                  }
                  await readAllEntries();
                  resolve();
                }
              }, () => resolve());
            });
          };
          await readAllEntries();
        }
      }

      for (let k = 0; k < queue.length; k++) {
        await traverseEntry(queue[k]);
      }
    } else if (dataTransfer.files && dataTransfer.files.length > 0) {
      files.push(...Array.from(dataTransfer.files));
    }
    return files;
  }

  if (modalImportDropzone) {
    modalImportDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      modalImportDropzone.classList.add('drag-over');
    });

    modalImportDropzone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      modalImportDropzone.classList.remove('drag-over');
    });

    modalImportDropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      modalImportDropzone.classList.remove('drag-over');

      const files = await getFilesFromDataTransfer(e.dataTransfer);
      if (files && files.length > 0) {
        if (files.length === 1 && /\.(mcworld|zip)$/i.test(files[0].name)) {
          executeWorldImport(files[0]);
        } else {
          executeWorldImport(files);
        }
      }
    });

    modalImportDropzone.addEventListener('click', () => {
      if (modalImportFolderBtn) modalImportFolderBtn.click();
    });
  }

  return {
    openImportModal,
    closeImportModal,
    isOpen: () => importModal ? importModal.classList.contains('open') : false
  };
}
