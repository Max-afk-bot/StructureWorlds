import { escapeHtml } from './html.js';
/**
 * =========================================================================================
 * StructureWorld - Detected & Imported Worlds UI System
 * 
 * Developer: Manish aka Max
 * Manages detected Minecraft worlds list, imported worlds list, selection mode,
 * batch deletions, and the World Detail ("Small Box" Game Launch) modal.
 * =========================================================================================
 */

import { getAllImportedWorlds, deleteMultipleWorldsFromStorage } from '../storage/worldStorage.js';
import { showMinecraftConfirm, showMinecraftToast } from './toastManager.js';

export const DEFAULT_MINECRAFT_WORLD_ICON = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiIgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBzaGFwZS1yZW5kZXJpbmc9ImNyaXNwRWRnZXMiPgogIDwhLS0gRGlydCBCYXNlIC0tPgogIDxyZWN0IHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgZmlsbD0iIzg2NjA0MyIvPgogIDxyZWN0IHg9IjIiIHk9IjciIHdpZHRoPSIyIiBoZWlnaHQ9IjIiIGZpbGw9IiM1NzNkMjYiLz4KICA8cmVjdCB4PSI4IiB5PSI4IiB3aWR0aD0iMiIgaGVpZ2h0PSIyIiBmaWxsPSIjNTczZDI2Ii8+CiAgPHJlY3QgeD0iMTMiIHk9IjExIiB3aWR0aD0iMiIgaGVpZ2h0PSIyIiBmaWxsPSIjNTczZDI2Ii8+CiAgPHJlY3QgeD0iNSIgeT0iMTIiIHdpZHRoPSIyIiBoZWlnaHQ9IjIiIGZpbGw9IiM1NzNkMjYiLz4KICA8cmVjdCB4PSIxMSIgeT0iNiIgd2lkdGg9IjIiIGhlaWdodD0iMiIgZmlsbD0iIzU3M2QyNiIvPgogIDxyZWN0IHg9IjEiIHk9IjE0IiB3aWR0aD0iMiIgaGVpZ2h0PSIxIiBmaWxsPSIjOWM3MjRmIi8+CiAgPHJlY3QgeD0iMTAiIHk9IjEzIiB3aWR0aD0iMiIgaGVpZ2h0PSIyIiBmaWxsPSIjOWM3MjRmIi8+CiAgPHJlY3QgeD0iNiIgeT0iOSIgd2lkdGg9IjEiIGhlaWdodD0iMiIgZmlsbD0iIzljNzI0ZiIvPgoKICA8IS0tIEdyYXNzIFRvcCBMYXllciAtLT4KICA8cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMTYiIGhlaWdodD0iNCIgZmlsbD0iIzVjOGUzMiIvPgogIDxyZWN0IHg9IjEiIHk9IjQiIHdpZHRoPSIyIiBoZWlnaHQ9IjIiIGZpbGw9IiM1YzhlMzIiLz4KICA8cmVjdCB4PSI0IiB5PSI0IiB3aWR0aD0iMyIgaGVpZ2h0PSIzIiBmaWxsPSIjNWM4ZTMyIi8+CiAgPHJlY3QgeD0iOSIgeT0iNCIgd2lkdGg9IjIiIGhlaWdodD0iMSIgZmlsbD0iIzVjOGUzMiIvPgogIDxyZWN0IHg9IjEyIiB5PSI0IiB3aWR0aD0iMyIgaGVpZ2h0PSIyIiBmaWxsPSIjNWM4ZTMyIi8+CiAgCiAgPCEtLSBHcmFzcyBIaWdobGlnaHRzICYgU2hhZG93cyAtLT4KICA8cmVjdCB4PSIwIiB5PSIwIiB3aWR0aD0iMTYiIGhlaWdodD0iMSIgZmlsbD0iIzdlYmQzZSIvPgogIDxyZWN0IHg9IjIiIHk9IjEiIHdpZHRoPSIzIiBoZWlnaHQ9IjEiIGZpbGw9IiM3ZWJkM2UiLz4KICA8cmVjdCB4PSI4IiB5PSIxIiB3aWR0aD0iNCIgaGVpZ2h0PSIxIiBmaWxsPSIjN2ViZDNlIi8+CiAgPHJlY3QgeD0iMSIgeT0iMyIgd2lkdGg9IjIiIGhlaWdodD0iMSIgZmlsbD0iIzQ2NmMyNiIvPgogIDxyZWN0IHg9IjUiIHk9IjQiIHdpZHRoPSIyIiBoZWlnaHQ9IjEiIGZpbGw9IiM0NjZjMjYiLz4KICA8cmVjdCB4PSIxMiIgeT0iMyIgd2lkdGg9IjIiIGhlaWdodD0iMSIgZmlsbD0iIzQ2NmMyNiIvPgo8L3N2Zz4K';

export function resolveWorldIcon(world) {
  if (world && typeof world.iconUrl === 'string' && world.iconUrl.trim().length > 10) {
    return world.iconUrl;
  }
  return DEFAULT_MINECRAFT_WORLD_ICON;
}

export function initDetectedWorldsUI({ onEnterWorld, onOpenGrantAccess }) {
  const importedWorldsContainer = document.getElementById('imported-worlds-container');
  const detectedWorldsContainer = document.getElementById('detected-worlds-container');
  const worldsList = document.getElementById('worlds-list');
  const detectedCountBadge = document.getElementById('detected-count-badge');

  // Selection Action Bar Elements
  const selectionActionBar = document.getElementById('selection-action-bar');
  const deleteSelectedBtn = document.getElementById('delete-selected-btn');
  const cancelSelectionBtn = document.getElementById('cancel-selection-btn');
  const selectedCountBadge = document.getElementById('selected-count-badge');

  // World Detail Modal Elements
  const worldDetailModal = document.getElementById('world-detail-modal');
  const worldDetailBackdrop = document.getElementById('world-detail-backdrop');
  const closeWorldDetailBtn = document.getElementById('close-world-detail-btn');
  const detailWorldThumb = document.getElementById('detail-world-thumb');
  const detailWorldName = document.getElementById('detail-world-name');
  const detailWorldFolder = document.getElementById('detail-world-folder');
  const enterWorldBtn = document.getElementById('enter-world-btn');

  const worldRegistry = new Map();
  let currentDetailWorld = null;

  let isSelectionMode = false;
  const selectedWorldIds = new Set();
  let longPressTimer = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let isScrolling = false;

  function openWorldDetailModal(world) {
    if (!worldDetailModal || !worldDetailBackdrop) return;
    currentDetailWorld = world;

    if (detailWorldName) detailWorldName.textContent = world.name || 'Unnamed World';
    if (detailWorldFolder) detailWorldFolder.textContent = world.folderName || world.fileName || 'com.mojang/...';
    if (detailWorldThumb) {
      detailWorldThumb.src = resolveWorldIcon(world);
      detailWorldThumb.onerror = () => {
        detailWorldThumb.src = DEFAULT_MINECRAFT_WORLD_ICON;
      };
    }

    worldDetailModal.classList.add('open');
    worldDetailBackdrop.classList.add('open');
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeWorldDetailModal() {
    if (worldDetailModal && worldDetailBackdrop) {
      worldDetailModal.classList.remove('open');
      worldDetailBackdrop.classList.remove('open');
    }
    currentDetailWorld = null;
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeWorldDetailBtn) closeWorldDetailBtn.addEventListener('click', closeWorldDetailModal);
  if (worldDetailBackdrop) worldDetailBackdrop.addEventListener('click', closeWorldDetailModal);

  if (enterWorldBtn) {
    enterWorldBtn.addEventListener('click', async () => {
      if (!currentDetailWorld) return;
      const worldToEnter = { ...currentDetailWorld };
      closeWorldDetailModal();
      if (typeof onEnterWorld === 'function') {
        await onEnterWorld(worldToEnter);
      }
    });
  }

  function enterSelectionMode(initialWorldId) {
    closeWorldDetailModal();
    isSelectionMode = true;
    selectedWorldIds.clear();
    if (initialWorldId) {
      selectedWorldIds.add(initialWorldId);
    }
    updateSelectionUI();
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function toggleWorldSelection(worldId) {
    if (selectedWorldIds.has(worldId)) {
      selectedWorldIds.delete(worldId);
    } else {
      selectedWorldIds.add(worldId);
    }
    updateSelectionUI();
  }

  function exitSelectionMode() {
    if (!isSelectionMode) return;
    isSelectionMode = false;
    selectedWorldIds.clear();
    updateSelectionUI();
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function updateSelectionUI() {
    if (!selectionActionBar) return;

    if (isSelectionMode) {
      selectionActionBar.style.display = 'flex';
      if (worldsList) worldsList.classList.add('selection-mode');
      if (selectedCountBadge) selectedCountBadge.textContent = selectedWorldIds.size;

      const cards = document.querySelectorAll('.world-card');
      cards.forEach((card) => {
        const id = card.getAttribute('data-world-id');
        const isSelected = selectedWorldIds.has(id);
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
      selectionActionBar.style.display = 'none';
      if (worldsList) worldsList.classList.remove('selection-mode');

      const cards = document.querySelectorAll('.world-card');
      cards.forEach((card) => {
        card.classList.remove('selected');
        const checkbox = card.querySelector('.select-checkbox');
        if (checkbox) checkbox.textContent = '';
      });
    }
  }

  if (cancelSelectionBtn) {
    cancelSelectionBtn.addEventListener('click', () => {
      exitSelectionMode();
    });
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener('click', async () => {
      if (selectedWorldIds.size === 0) return;
      const count = selectedWorldIds.size;
      showMinecraftConfirm(
        'Delete Worlds',
        `Delete ${count} selected world(s) from app storage?`,
        async () => {
          const idsToDelete = Array.from(selectedWorldIds);
          try {
            await deleteMultipleWorldsFromStorage(idsToDelete);
            exitSelectionMode();
            await loadAndRenderImportedWorlds();
            showMinecraftToast('Worlds Deleted', `Removed ${count} world(s) from storage.`, '🗑️');
          } catch (err) {
            console.error('Failed to delete selected worlds:', err);
          }
        },
        null,
        '🗑️'
      );
    });
  }

  function attachWorldCardEvents(cardElement, worldId) {
    cardElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (isSelectionMode) return;
      longPressTimer = setTimeout(() => {
        enterSelectionMode(worldId);
      }, 500);
    });

    cardElement.addEventListener('mouseup', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
    });

    cardElement.addEventListener('mouseleave', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
    });

    cardElement.addEventListener(
      'touchstart',
      (e) => {
        if (isSelectionMode) return;
        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        isScrolling = false;

        longPressTimer = setTimeout(() => {
          if (!isScrolling) {
            enterSelectionMode(worldId);
          }
        }, 500);
      },
      { passive: true }
    );

    cardElement.addEventListener(
      'touchmove',
      (e) => {
        const touch = e.touches[0];
        const dx = Math.abs(touch.clientX - touchStartX);
        const dy = Math.abs(touch.clientY - touchStartY);
        if (dx > 10 || dy > 10) {
          isScrolling = true;
          if (longPressTimer) clearTimeout(longPressTimer);
        }
      },
      { passive: true }
    );

    cardElement.addEventListener('touchend', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
    });

    cardElement.addEventListener('touchcancel', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
    });

    cardElement.addEventListener('click', (e) => {
      if (isSelectionMode) {
        e.preventDefault();
        e.stopPropagation();
        toggleWorldSelection(worldId);
      } else {
        let world = worldRegistry.get(worldId);
        if (!world) {
          const nameEl = cardElement.querySelector('.world-name');
          const folderEl = cardElement.querySelector('.world-folder');
          const thumbEl = cardElement.querySelector('.world-thumb');
          world = {
            id: worldId,
            name: nameEl ? nameEl.textContent : 'World',
            folderName: folderEl ? folderEl.textContent : 'Folder',
            iconUrl: thumbEl ? thumbEl.src : './assets/ui/grass_block.svg'
          };
        }
        openWorldDetailModal(world);
      }
    });
  }

  async function loadAndRenderImportedWorlds() {
    if (!importedWorldsContainer) return;

    try {
      const savedWorlds = await getAllImportedWorlds();
      if (!savedWorlds || savedWorlds.length === 0) {
        importedWorldsContainer.innerHTML = '<div class="empty-state-text">Empty</div>';
        return;
      }

      importedWorldsContainer.innerHTML = '';
      savedWorlds.forEach((world) => {
        worldRegistry.set(world.id, {
          ...world,
          folderName: world.folderName || world.fileName || 'imported_world'
        });
        const card = document.createElement('div');
        card.className = 'world-card';
        card.setAttribute('data-world-id', world.id);
        card.innerHTML = `
          <div class="select-checkbox">${selectedWorldIds.has(world.id) ? '✓' : ''}</div>
          <div class="world-thumb-wrapper">
            <img class="world-thumb" src="${escapeHtml(resolveWorldIcon(world))}" onerror="this.onerror=null; this.src='${DEFAULT_MINECRAFT_WORLD_ICON}';" alt="${escapeHtml(world.name)}" />
          </div>
          <div class="world-details">
            <span class="world-name">${escapeHtml(world.name)}</span>
            <span class="world-folder">${escapeHtml(world.folderName)}</span>
          </div>
        `;
        if (selectedWorldIds.has(world.id)) {
          card.classList.add('selected');
        }
        attachWorldCardEvents(card, world.id);
        importedWorldsContainer.appendChild(card);
      });
    } catch (e) {
      console.warn('Could not load saved worlds from storage:', e);
      importedWorldsContainer.innerHTML = '<div class="empty-state-text">Empty</div>';
    }
  }

  function setDetectedWorldsState(state = 'empty') {
    if (!detectedWorldsContainer) return;
    const isPermissionNeeded = state === 'need_permission';
    detectedWorldsContainer.innerHTML = `
      <div class="empty-state-wrapper">
        <div class="empty-state-text ${isPermissionNeeded ? 'permission-needed' : ''}">${isPermissionNeeded ? 'Need Permission' : 'Empty'}</div>
        <button id="grant-access-btn" class="grant-access-btn" type="button">
          <span class="grant-btn-text">Give access to folder</span>
        </button>
      </div>
    `;
    const emptyGrantBtn = detectedWorldsContainer.querySelector('#grant-access-btn');
    if (emptyGrantBtn && typeof onOpenGrantAccess === 'function') {
      emptyGrantBtn.addEventListener('click', onOpenGrantAccess);
    }
  }

  function renderDetectedMinecraftWorlds(worlds) {
    if (detectedCountBadge) {
      const count = worlds && Array.isArray(worlds) ? worlds.length : 0;
      detectedCountBadge.textContent = count;
      detectedCountBadge.style.display = count > 0 ? 'inline-block' : 'none';
    }
    if (!detectedWorldsContainer) return;
    if (!worlds || worlds.length === 0) {
      setDetectedWorldsState('empty');
      return;
    }

    detectedWorldsContainer.innerHTML = '';
    worlds.forEach((world) => {
      worldRegistry.set(world.id, world);
      const card = document.createElement('div');
      card.className = 'world-card';
      card.setAttribute('data-world-id', world.id);
      card.innerHTML = `
        <div class="select-checkbox">${selectedWorldIds.has(world.id) ? '✓' : ''}</div>
        <div class="world-thumb-wrapper">
          <img class="world-thumb" src="${escapeHtml(resolveWorldIcon(world))}" onerror="this.onerror=null; this.src='${DEFAULT_MINECRAFT_WORLD_ICON}';" alt="${escapeHtml(world.name)}" />
        </div>
        <div class="world-details">
          <span class="world-name">${escapeHtml(world.name)}</span>
          <span class="world-folder">${escapeHtml(world.folderName)}</span>
        </div>
      `;
      if (selectedWorldIds.has(world.id)) {
        card.classList.add('selected');
      }
      attachWorldCardEvents(card, world.id);
      detectedWorldsContainer.appendChild(card);
    });
  }

  return {
    openWorldDetailModal,
    closeWorldDetailModal,
    isDetailModalOpen: () => worldDetailModal ? worldDetailModal.classList.contains('open') : false,
    isSelectionModeActive: () => isSelectionMode,
    exitSelectionMode,
    loadAndRenderImportedWorlds,
    renderDetectedMinecraftWorlds,
    setDetectedWorldsState,
    getWorldById: (id) => worldRegistry.get(id)
  };
}
