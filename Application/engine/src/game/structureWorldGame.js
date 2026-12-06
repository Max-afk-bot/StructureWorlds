// StructureWorld Game Manager - Orchestrates Landscape View, Loading Screen, 3D Engine, Settings & Export Mode
import { GameEngine } from '../renderer/gameEngine.js';
import { PlayerControls } from '../controls/playerControls.js';
import { buildMcstructureBinary, parseMcstructureBinary, resolveUniqueStructureFileName } from '../exporter/mcstructureExporter.js';
import { saveStructureToStorage, saveWorldToStorage, getAllExportedStructures, getWorldSourceFiles, getImportedWorld } from '../storage/worldStorage.js';
import { loadSettings, saveSettings } from '../storage/settingsManager.js';
import { getNativeTempFileList, getNativeTempFileBase64 } from '../bridge/androidBridge.js';
import { TERRAIN_PARSER_VERSION, extractChunksFromLevelDbFiles } from '../leveldb/bedrockLevelDbReader.js';
import { StructureBlockPreview } from '../ui/structureBlockPreview.js';
import { deliverStructure } from '../storage/structureDelivery.js';
import { selectionFromBlock, clampSize, blockKey } from './selectionBounds.js';
import { beginExportBanner } from '../bridge/exportAds.js';
import { beginCoinExport } from '../coins/coinWallet.js';
import { initExportCoinMenu } from '../ui/exportCoinMenu.js';

export class StructureWorldGame {
  constructor() {
    this.engine = null;
    this.controls = null;
    this.currentWorld = null;
    this.loadGeneration = 0;
    this.exportAdSession = null;

    // Mode: 'preview' (default) or 'export' (editor)
    this.currentMode = 'preview';

    // Structure Selection Box State
    this.selectionBounds = {
      minX: 0,
      minY: 60,
      minZ: 0,
      sizeX: 16,
      sizeY: 16,
      sizeZ: 16
    };

    // Current Chunking & Offset Coordinates
    this.currentChunk = { cx: 0, cz: 0, spanX: 1, spanZ: 1 };
    this.currentOffset = { x: 0, y: 0, z: 0 };

    // DOM Bindings - Viewport & Screen
    this.gameContainer = document.getElementById('game-container');
    this.gameCanvas = document.getElementById('game-canvas');
    this.gameLoadingScreen = document.getElementById('game-loading-screen');
    this.gameLoadingProgressFill = document.getElementById('game-loading-progress-fill');
    this.gameLoadingStatusText = document.getElementById('game-loading-status-text');
    this.gameHudOverlay = document.getElementById('game-hud-overlay');

    // Telemetry Elements
    this.playerCoordX = document.getElementById('player-coord-x');
    this.playerCoordY = document.getElementById('player-coord-y');
    this.playerCoordZ = document.getElementById('player-coord-z');
    this.playerChunkId = document.getElementById('player-chunk-id');
    this.gameFpsVal = document.getElementById('game-fps-val');
    this.gameCoordsBadge = document.getElementById('game-coords-badge');
    this.gameFpsBadge = document.getElementById('game-fps-badge');
    this.gameModeBadge = document.getElementById('game-mode-badge');

    // Controls Elements
    this.gameMenuBtn = document.getElementById('game-menu-btn');
    this.gamePauseMenu = document.getElementById('game-pause-menu');
    this.pauseCloseBtn = document.getElementById('pause-close-btn');
    this.resumeGameBtn = document.getElementById('resume-game-btn');
    this.exitGameBtn = document.getElementById('exit-game-btn');
    this.pauseWorldName = document.getElementById('pause-world-name');
    this.pauseCoordsVal = document.getElementById('pause-coords-val');
    this.pauseModeVal = document.getElementById('pause-mode-val');
    this.pauseRenderDistVal = document.getElementById('pause-render-dist-val');
    this.toggleGameModeBtn = document.getElementById('toggle-game-mode-btn');
    this.toggleModeBtnText = document.getElementById('toggle-mode-btn-text');

    // Settings Modal Elements
    this.openGameSettingsBtn = document.getElementById('open-game-settings-btn');
    this.gameSettingsMenu = document.getElementById('game-settings-menu');
    this.settingsCloseBtn = document.getElementById('settings-close-btn');
    this.backFromSettingsBtn = document.getElementById('back-from-settings-btn');
    this.renderDistanceSelector = document.getElementById('render-distance-selector');
    this.speedSelector = document.getElementById('speed-selector');
    this.fovSelector = document.getElementById('fov-selector');
    this.toggleCoordsCheckbox = document.getElementById('toggle-coords-checkbox');
    this.toggleFpsCheckbox = document.getElementById('toggle-fps-checkbox');
    this.toggleInvertYCheckbox = document.getElementById('toggle-invert-y-checkbox');
    this.toggleFogCheckbox = document.getElementById('toggle-fog-checkbox');
    this.toggleFullbrightCheckbox = document.getElementById('toggle-fullbright-checkbox');

    // Editor Mode 2-Slot Hotbar HUD Elements (Centered at bottom in Editor Mode)
    this.editorHotbar = document.getElementById('editor-hotbar');
    this.hotbarSlotHand = document.getElementById('hotbar-slot-hand');
    this.hotbarSlotStructure = document.getElementById('hotbar-slot-structure');
    this.selectedSlot = 'hand'; // 'hand' (explore mode) or 'structure_block' (place mode)
    this.structureBlockPlaced = false;
    this.structureBlockPos = null; // { x, y, z }
    this.placedStructureBlocks = new Map(); // key: "x,y,z" => { x, y, z, offsetX, offsetY, offsetZ, sizeX, sizeY, sizeZ, name }
    this.activeStructureBlockKey = null;

    // Authentic Minecraft Bedrock Structure Block Modal Elements
    this.structureBlockModal = document.getElementById('structure-block-modal');
    this.closeStructureBlockBtn = document.getElementById('close-structure-block-btn');
    this.sbCloseDialogBtn = document.getElementById('sb-close-dialog-btn');
    this.structureBlockPreviewCanvas = document.getElementById('structure-block-preview-canvas');
    this.structureBlockPreview = new StructureBlockPreview(this.structureBlockPreviewCanvas);
    this.sbPreviewChunkTag = document.getElementById('sb-preview-chunk-tag');
    this.sbPreviewBlocksTag = document.getElementById('sb-preview-blocks-tag');
    this.sbPreviewResetCamBtn = document.getElementById('sb-preview-reset-cam-btn');
    this.sbStatDimVal = document.getElementById('sb-stat-dim-val');
    this.sbStatPaletteVal = document.getElementById('sb-stat-palette-val');

    // Structure Block Inputs & Controls
    this.exportNameInput = document.getElementById('export-name-input');
    this.exportNameError = document.getElementById('export-name-error');
    this.sbSnapPlayerChunkBtn = document.getElementById('sb-snap-player-chunk-btn');
    this.sbAutoDetectHeightBtn = document.getElementById('sb-auto-detect-height-btn');
    this.sbChunkXSub = document.getElementById('sb-chunk-x-sub');
    this.sbChunkXInput = document.getElementById('sb-chunk-x-input');
    this.sbChunkXAdd = document.getElementById('sb-chunk-x-add');
    this.sbChunkZSub = document.getElementById('sb-chunk-z-sub');
    this.sbChunkZInput = document.getElementById('sb-chunk-z-input');
    this.sbChunkZAdd = document.getElementById('sb-chunk-z-add');
    this.sbOffsetX = document.getElementById('sb-offset-x');
    this.sbOffsetY = document.getElementById('sb-offset-y');
    this.sbOffsetZ = document.getElementById('sb-offset-z');
    this.stepperXVal = document.getElementById('stepper-x-val');
    this.stepperYVal = document.getElementById('stepper-y-val');
    this.stepperZVal = document.getElementById('stepper-z-val');
    this.sbToggleEntities = document.getElementById('sb-toggle-entities');
    this.sbToggleBoundingBox = document.getElementById('sb-toggle-bounding-box');
    this.toggleIncludeAirCheckbox = document.getElementById('toggle-include-air-checkbox');
    this.toggleLayer1Checkbox = document.getElementById('toggle-layer1-checkbox');
    this.doExportStructureBtn = document.getElementById('do-export-structure-btn');
    this.exportCoinMenu = initExportCoinMenu({
      canOpen: () => !!this.engine && !this.exportInProgress && this.isInGame,
      onExport: () => this.executeStructureExport()
    });

    // Export Result Modal Elements
    this.exportResultModal = document.getElementById('export-result-modal');
    this.exportLoadingView = document.getElementById('export-loading-view');
    this.exportSuccessView = document.getElementById('export-success-view');
    this.exportProgressFill = document.getElementById('export-progress-fill');
    this.exportProgressStatus = document.getElementById('export-progress-status');
    this.destFileName1 = document.getElementById('dest-file-name-1');
    this.destFileName2 = document.getElementById('dest-file-name-2');
    this.exportStatBlocks = document.getElementById('export-stat-blocks');
    this.exportStatSize = document.getElementById('export-stat-size');
    this.exportStatBox = document.getElementById('export-stat-box');
    this.exportStatPalette = document.getElementById('export-stat-palette');
    this.gameCacheVal = document.getElementById('game-cache-val');
    this.pauseCacheVal = document.getElementById('pause-cache-val');
    this.closeExportResultBtn = document.getElementById('close-export-result-btn');

    // Structure Preview Toolbar Elements
    this.structurePreviewToolbar = document.getElementById('structure-preview-toolbar');
    this.recenterPreviewBtn = document.getElementById('recenter-preview-btn');

    if (this.recenterPreviewBtn) {
      this.recenterPreviewBtn.addEventListener('click', () => {
        if (this.engine && typeof this.engine.recenterStructureView === 'function') {
          this.engine.recenterStructureView();
        }
      });
    }

    this.settings = loadSettings();
    if (this.sbToggleEntities) { this.sbToggleEntities.checked = false; this.sbToggleEntities.disabled = true; }

    // Touch D-Pad and Action Buttons
    this.dpadUp = document.getElementById('dpad-up');
    this.dpadDown = document.getElementById('dpad-down');
    this.dpadLeft = document.getElementById('dpad-left');
    this.dpadRight = document.getElementById('dpad-right');
    this.actionUp = document.getElementById('action-up');
    this.actionDown = document.getElementById('action-down');

    this.onExitCallback = null;

    this.setupMenuHandlers();
    this.setupSettingsHandlers();
    this.setupExportModeHandlers();
    this.setupHotbarHandlers();
    this.setupCrosshairInteraction();
  }

  setupMenuHandlers() {
    const handleMenuClick = (e) => {
      if (e) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }
      this.openPauseMenu();
    };

    if (this.gameMenuBtn) {
      this.gameMenuBtn.addEventListener('click', handleMenuClick);
      this.gameMenuBtn.addEventListener('touchend', (e) => {
        if (e && e.cancelable) e.preventDefault();
        handleMenuClick(e);
      }, { passive: false });
    }

    if (this.pauseCloseBtn) {
      this.pauseCloseBtn.addEventListener('click', () => {
        this.closePauseMenu();
      });
    }

    if (this.resumeGameBtn) {
      this.resumeGameBtn.addEventListener('click', () => {
        this.closePauseMenu();
      });
    }

    if (this.exitGameBtn) {
      this.exitGameBtn.addEventListener('click', () => {
        this.exitGame();
      });
    }

    // Top Middle Mode Badge is now also a clickable quick toggle button!
    if (this.gameModeBadge) {
      const handleBadgeClick = (e) => {
        if (e) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
        }
        if (this.currentMode === 'structure-preview') return;
        if (this.currentMode === 'preview') {
          this.enterExportMode();
        } else {
          this.enterPreviewMode();
        }
      };
      this.gameModeBadge.addEventListener('click', handleBadgeClick);
      this.gameModeBadge.addEventListener('touchend', (e) => {
        if (e && e.cancelable) e.preventDefault();
        handleBadgeClick(e);
      }, { passive: false });
    }

    // Mode Switching Button (Toggle Preview Mode / Export Mode)
    if (this.toggleGameModeBtn) {
      this.toggleGameModeBtn.addEventListener('click', () => {
        this.closePauseMenu();
        if (this.currentMode === 'preview') {
          this.enterExportMode();
        } else {
          this.enterPreviewMode();
        }
      });
    }
  }

  setupSettingsHandlers() {
    if (this.openGameSettingsBtn) {
      this.openGameSettingsBtn.addEventListener('click', () => {
        this.openSettingsMenu();
      });
    }

    if (this.settingsCloseBtn) {
      this.settingsCloseBtn.addEventListener('click', () => {
        this.closeSettingsMenu();
      });
    }

    if (this.backFromSettingsBtn) {
      this.backFromSettingsBtn.addEventListener('click', () => {
        this.closeSettingsMenu();
      });
    }

    // Render Distance selector
    if (this.renderDistanceSelector) {
      const distBtns = this.renderDistanceSelector.querySelectorAll('.setting-choice-btn');
      distBtns.forEach((btn) => {
        const dist = parseInt(btn.getAttribute('data-dist'), 10) || 5;
        if (dist === this.settings.renderDistance) {
          distBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        }
        btn.addEventListener('click', () => {
          distBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.settings.renderDistance = dist;
          saveSettings(this.settings);
          if (this.engine) {
            this.engine.setRenderDistance(dist);
          }
          if (this.pauseRenderDistVal) {
            const labels = {3:'3 chunks',4:'4 chunks',5:'5 chunks (Default)',7:'7 chunks',10:'10 chunks',20:'20 chunks'};
            this.pauseRenderDistVal.textContent = labels[dist] || `${dist * 2 + 1}x${dist * 2 + 1} Chunks`;
          }
        });
      });
    }

    // Speed selector
    if (this.speedSelector) {
      const speedBtns = this.speedSelector.querySelectorAll('.setting-choice-btn');
      speedBtns.forEach((btn) => {
        const speed = parseFloat(btn.getAttribute('data-speed')) || 14;
        if (speed === this.settings.speed) {
          speedBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        }
        btn.addEventListener('click', () => {
          speedBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.settings.speed = speed;
          saveSettings(this.settings);
          if (this.engine) {
            this.engine.player.speed = speed;
          }
        });
      });
    }

    // FOV selector
    if (this.fovSelector) {
      const fovBtns = this.fovSelector.querySelectorAll('.setting-choice-btn');
      fovBtns.forEach((btn) => {
        const fov = parseInt(btn.getAttribute('data-fov'), 10) || 70;
        if (fov === this.settings.fov) {
          fovBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        }
        btn.addEventListener('click', () => {
          fovBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.settings.fov = fov;
          saveSettings(this.settings);
          if (this.engine) {
            this.engine.setFov(fov);
          }
        });
      });
    }

    // Toggles for Coordinates and FPS HUD
    if (this.toggleCoordsCheckbox) {
      this.toggleCoordsCheckbox.checked = this.settings.showCoords !== false;
      this.toggleCoordsCheckbox.addEventListener('change', (e) => {
        this.settings.showCoords = e.target.checked;
        saveSettings(this.settings);
        if (this.gameCoordsBadge) {
          this.gameCoordsBadge.style.display = e.target.checked ? 'flex' : 'none';
        }
      });
    }

    if (this.toggleFpsCheckbox) {
      this.toggleFpsCheckbox.checked = this.settings.showFps !== false;
      this.toggleFpsCheckbox.addEventListener('change', (e) => {
        this.settings.showFps = e.target.checked;
        saveSettings(this.settings);
        if (this.gameFpsBadge) {
          this.gameFpsBadge.style.display = e.target.checked ? 'block' : 'none';
        }
      });
    }

    if (this.toggleInvertYCheckbox) {
      this.toggleInvertYCheckbox.checked = Boolean(this.settings.invertY === true);
      this.toggleInvertYCheckbox.addEventListener('change', (e) => {
        this.settings.invertY = e.target.checked;
        saveSettings(this.settings);
        if (this.engine) {
          this.engine.settings = this.settings;
        }
      });
    }

    if (this.toggleFogCheckbox) {
      this.toggleFogCheckbox.checked = this.settings.fogEnabled !== false;
      this.toggleFogCheckbox.addEventListener('change', (e) => {
        this.settings.fogEnabled = e.target.checked;
        saveSettings(this.settings);
        if (this.engine) {
          this.engine.setFogEnabled(e.target.checked);
        }
      });
    }

    if (this.toggleFullbrightCheckbox) {
      this.toggleFullbrightCheckbox.checked = Boolean(this.settings.fullbright === true);
      this.toggleFullbrightCheckbox.addEventListener('change', (e) => {
        this.settings.fullbright = e.target.checked;
        saveSettings(this.settings);
        if (this.engine) {
          this.engine.setFullbright(e.target.checked);
        }
      });
    }
  }

  syncGameSettingsUI() {
    for (const [group, key, attribute] of [
      [this.renderDistanceSelector, 'renderDistance', 'dist'],
      [this.speedSelector, 'speed', 'speed'],
      [this.fovSelector, 'fov', 'fov']
    ]) {
      for (const button of group?.querySelectorAll('.setting-choice-btn') || []) {
        button.classList.toggle('active', Number(button.dataset[attribute]) === this.settings[key]);
      }
    }
    for (const [input, key, fallback] of [
      [this.toggleCoordsCheckbox, 'showCoords', true],
      [this.toggleFpsCheckbox, 'showFps', true],
      [this.toggleInvertYCheckbox, 'invertY', false],
      [this.toggleFogCheckbox, 'fogEnabled', true],
      [this.toggleFullbrightCheckbox, 'fullbright', false]
    ]) {
      if (input) input.checked = this.settings[key] ?? fallback;
    }
  }

  setupExportModeHandlers() {
    // 1. Structure Block Dialog Close Buttons
    if (this.closeStructureBlockBtn) {
      this.closeStructureBlockBtn.addEventListener('click', () => {
        this.closeStructureBlockDialog();
      });
    }
    if (this.sbCloseDialogBtn) {
      this.sbCloseDialogBtn.addEventListener('click', () => {
        this.closeStructureBlockDialog();
      });
    }

    // 2. Reset 3D Miniature Camera
    if (this.sbPreviewResetCamBtn && this.structureBlockPreview) {
      this.sbPreviewResetCamBtn.addEventListener('click', () => {
        this.structureBlockPreview.resetCamera();
      });
    }

    // 5. Chunking & Extraction Tools
    if (this.sbSnapPlayerChunkBtn) {
      this.sbSnapPlayerChunkBtn.addEventListener('click', () => {
        this.snapToPlayerChunk();
      });
    }

    if (this.sbAutoDetectHeightBtn) {
      this.sbAutoDetectHeightBtn.addEventListener('click', async () => {
        await this.autoDetectChunkHeight();
        if (this.structureBlockPos) this.currentOffset.y = this.selectionBounds.minY-this.structureBlockPos.y;
        this.syncDialogInputs();
        this.updateSelectionBoxMesh();
      });
    }

    // Chunk X Stepper
    if (this.sbChunkXSub) {
      this.sbChunkXSub.addEventListener('click', () => {
        this.currentChunk.cx -= 1;
        this.recalculateSelectionFromChunk();
      });
    }
    if (this.sbChunkXAdd) {
      this.sbChunkXAdd.addEventListener('click', () => {
        this.currentChunk.cx += 1;
        this.recalculateSelectionFromChunk();
      });
    }
    if (this.sbChunkXInput) {
      const onChunkXChange = (e) => {
        this.currentChunk.cx = parseInt(e.target.value, 10) || 0;
        this.recalculateSelectionFromChunk();
      };
      this.sbChunkXInput.addEventListener('input', onChunkXChange);
      this.sbChunkXInput.addEventListener('change', onChunkXChange);
    }

    // Chunk Z Stepper
    if (this.sbChunkZSub) {
      this.sbChunkZSub.addEventListener('click', () => {
        this.currentChunk.cz -= 1;
        this.recalculateSelectionFromChunk();
      });
    }
    if (this.sbChunkZAdd) {
      this.sbChunkZAdd.addEventListener('click', () => {
        this.currentChunk.cz += 1;
        this.recalculateSelectionFromChunk();
      });
    }
    if (this.sbChunkZInput) {
      const onChunkZChange = (e) => {
        this.currentChunk.cz = parseInt(e.target.value, 10) || 0;
        this.recalculateSelectionFromChunk();
      };
      this.sbChunkZInput.addEventListener('input', onChunkZChange);
      this.sbChunkZInput.addEventListener('change', onChunkZChange);
    }

    // Chunk Span Presets (1x1, 2x2, 3x3)
    const spanBtns = document.querySelectorAll('.sb-chunk-span-btn');
    spanBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        spanBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const span = parseInt(btn.getAttribute('data-span'), 10) || 1;
        this.currentChunk.spanX = span;
        this.currentChunk.spanZ = span;
        this.recalculateSelectionFromChunk(false,true,true);
      });
    });

    // Vertical Stepper Buttons (+ / -) for Offset and Size
    const miniStepBtns = document.querySelectorAll('.sb-mini-step-btn');
    miniStepBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = btn.getAttribute('data-target');
        const dir = parseInt(btn.getAttribute('data-dir'), 10) || 1;
        const targetInput = document.getElementById(targetId);
        if (targetInput) {
          const currentVal = parseInt(targetInput.value, 10) || 0;
          let newVal = currentVal + dir;
          const min = targetInput.hasAttribute('min') ? parseInt(targetInput.getAttribute('min'), 10) : null;
          const max = targetInput.hasAttribute('max') ? parseInt(targetInput.getAttribute('max'), 10) : null;
          if (min !== null && newVal < min) newVal = min;
          if (max !== null && newVal > max) newVal = max;
          targetInput.value = newVal;
          targetInput.dispatchEvent(new Event('input', { bubbles: true }));
          targetInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });

    // Structure Name Live Validation
    if (this.exportNameInput) {
      const validateStructureName = () => {
        const val = this.exportNameInput.value.trim();
        const stripped = val.replace(/\.mcstructure$/i, '');
        const errorEl = document.getElementById('export-name-error');
        const hasInvalid = /[^a-zA-Z0-9_-]/.test(stripped);
        if (hasInvalid) {
          if (errorEl) {
            errorEl.style.display = 'block';
            if (/\s/.test(val)) {
              errorEl.textContent = '⚠️ Spaces are not allowed in structure names. Use underscores (_) instead.';
            } else {
              errorEl.textContent = '⚠️ Only letters (a-z, A-Z), numbers (0-9), and _ - are allowed.';
            }
          }
          this.exportNameInput.classList.add('input-invalid');
        } else {
          if (errorEl) errorEl.style.display = 'none';
          this.exportNameInput.classList.remove('input-invalid');
        }

        // Update active structure block name if placed
        if (this.activeStructureBlockKey && this.placedStructureBlocks.has(this.activeStructureBlockKey)) {
          this.placedStructureBlocks.get(this.activeStructureBlockKey).name = val;
        }
      };
      this.exportNameInput.addEventListener('input', validateStructureName);
      this.exportNameInput.addEventListener('change', validateStructureName);
    }

    // Relative Position (Offset X, Y, Z)
    const onOffsetChange = () => {
      this.currentOffset.x = parseInt(this.sbOffsetX ? this.sbOffsetX.value : 0, 10) || 0;
      this.currentOffset.y = parseInt(this.sbOffsetY ? this.sbOffsetY.value : 0, 10) || 0;
      this.currentOffset.z = parseInt(this.sbOffsetZ ? this.sbOffsetZ.value : 0, 10) || 0;
      this.recalculateSelectionFromChunk(false, false);

      if (this.activeStructureBlockKey && this.placedStructureBlocks.has(this.activeStructureBlockKey)) {
        const blk = this.placedStructureBlocks.get(this.activeStructureBlockKey);
        blk.offsetX = this.currentOffset.x;
        blk.offsetY = this.currentOffset.y;
        blk.offsetZ = this.currentOffset.z;
      }
    };
    if (this.sbOffsetX) {
      this.sbOffsetX.addEventListener('input', onOffsetChange);
      this.sbOffsetX.addEventListener('change', onOffsetChange);
    }
    if (this.sbOffsetY) {
      this.sbOffsetY.addEventListener('input', onOffsetChange);
      this.sbOffsetY.addEventListener('change', onOffsetChange);
    }
    if (this.sbOffsetZ) {
      this.sbOffsetZ.addEventListener('input', onOffsetChange);
      this.sbOffsetZ.addEventListener('change', onOffsetChange);
    }

    // Structure Size (X, Y, Z)
    const onSizeChange = () => {
      this.selectionBounds.sizeX = Math.max(1, Math.min(64, parseInt(this.stepperXVal ? this.stepperXVal.value : 16, 10) || 16));
      this.selectionBounds.sizeY = Math.max(1, Math.min(64, parseInt(this.stepperYVal ? this.stepperYVal.value : 16, 10) || 16));
      this.selectionBounds.sizeZ = Math.max(1, Math.min(64, parseInt(this.stepperZVal ? this.stepperZVal.value : 16, 10) || 16));
      this.syncDialogInputs();
      this.updateSelectionBoxMesh();

      if (this.activeStructureBlockKey && this.placedStructureBlocks.has(this.activeStructureBlockKey)) {
        const blk = this.placedStructureBlocks.get(this.activeStructureBlockKey);
        blk.sizeX = this.selectionBounds.sizeX;
        blk.sizeY = this.selectionBounds.sizeY;
        blk.sizeZ = this.selectionBounds.sizeZ;
      }
    };
    if (this.stepperXVal) {
      this.stepperXVal.addEventListener('input', onSizeChange);
      this.stepperXVal.addEventListener('change', onSizeChange);
    }
    if (this.stepperYVal) {
      this.stepperYVal.addEventListener('input', onSizeChange);
      this.stepperYVal.addEventListener('change', onSizeChange);
    }
    if (this.stepperZVal) {
      this.stepperZVal.addEventListener('input', onSizeChange);
      this.stepperZVal.addEventListener('change', onSizeChange);
    }

    // Show Bounding Box Toggle
    if (this.sbToggleBoundingBox) {
      this.sbToggleBoundingBox.addEventListener('change', () => {
        this.updateSelectionBoxMesh();
      });
    }

    // Export Button Click
    if (this.doExportStructureBtn) {
      this.doExportStructureBtn.addEventListener('click', () => {
        this.exportCoinMenu.open();
      });
    }

    // Close Export Result Modal
    if (this.closeExportResultBtn) {
      this.closeExportResultBtn.addEventListener('click', () => {
        this.closeExportResult();
        this.engine?.resume();
      });
    }
  }

  setupHotbarHandlers() {
    if (this.hotbarSlotHand) {
      this.hotbarSlotHand.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectHotbarSlot('hand');
      });
    }

    if (this.hotbarSlotStructure) {
      this.hotbarSlotStructure.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectHotbarSlot('structure_block');
      });
    }

    // Keyboard slot switching (1 = Hand, 2 = Structure Block)
    window.addEventListener('keydown', (e) => {
      if (this.currentMode !== 'export') return;
      if (e.target && e.target.tagName === 'INPUT') return;
      if (e.code === 'Digit1' || e.code === 'Numpad1') {
        this.selectHotbarSlot('hand');
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        this.selectHotbarSlot('structure_block');
      }
    });
  }

  selectHotbarSlot(slotName, showToast = true) {
    this.selectedSlot = slotName;

    if (this.hotbarSlotHand) {
      if (slotName === 'hand') {
        this.hotbarSlotHand.classList.add('active');
      } else {
        this.hotbarSlotHand.classList.remove('active');
      }
    }

    if (this.hotbarSlotStructure) {
      if (slotName === 'structure_block') {
        this.hotbarSlotStructure.classList.add('active');
      } else {
        this.hotbarSlotStructure.classList.remove('active');
      }
    }

    if (showToast && typeof window.showMinecraftToast === 'function') {
      if (slotName === 'hand') {
        window.showMinecraftToast('Hand Selected', 'Explore mode active without placing', '✋');
      } else if (slotName === 'structure_block') {
        window.showMinecraftToast('Structure Block Selected', 'Aim with crosshair and tap to place', '📦');
      }
    }
  }

  setupCrosshairInteraction() {
    if (!this.gameCanvas) return;

    let pointerDown = false;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let pointerStartTime = 0;
    let isDragLook = false;
    let holdTimer = null;
    let holdTriggered = false;

    const crosshairEl = document.querySelector('.game-crosshair');

    const startInteraction = (x, y) => {
      if (this.currentMode !== 'export' || this.engine?.isPaused) return;
      pointerDown = true;
      pointerStartX = x;
      pointerStartY = y;
      pointerStartTime = performance.now();
      isDragLook = false;
      holdTriggered = false;

      // Check if crosshair is directly aimed at placed structure block
      const hit = this.engine ? this.engine.raycastCrosshair() : null;
      if (hit && hit.type === 'structure_block') {
        if (crosshairEl) crosshairEl.classList.add('breaking');
      }

      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (!pointerDown || isDragLook) return;

        const currentHit = this.engine ? this.engine.raycastCrosshair() : null;
        if (currentHit && currentHit.type === 'structure_block') {
          holdTriggered = true;
          if (crosshairEl) crosshairEl.classList.remove('breaking');
          this.breakStructureBlock(currentHit.position || currentHit.blockData);
          if (navigator.vibrate) {
            try { navigator.vibrate([60, 40, 60]); } catch (_) {}
          }
        }
      }, 500);
    };

    const moveInteraction = (x, y) => {
      if (!pointerDown) return;
      const dist = Math.hypot(x - pointerStartX, y - pointerStartY);
      if (dist > 8) {
        isDragLook = true;
        clearTimeout(holdTimer);
        holdTimer = null;
        if (crosshairEl) crosshairEl.classList.remove('breaking');
      }
    };

    const endInteraction = () => {
      if (!pointerDown) return;
      pointerDown = false;
      clearTimeout(holdTimer);
      holdTimer = null;
      if (crosshairEl) crosshairEl.classList.remove('breaking');

      if (this.currentMode !== 'export') return;
      if (holdTriggered) {
        holdTriggered = false;
        return;
      }

      const elapsed = performance.now() - pointerStartTime;
      if (!isDragLook && elapsed < 500) {
        this.handleCrosshairTap();
      }
    };

    // Touch listeners on canvas
    this.gameCanvas.addEventListener('touchstart', (e) => {
      if (e.target.closest('button') || e.target.closest('.hotbar-slot')) return;
      if (e.touches.length === 1) {
        startInteraction(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    this.gameCanvas.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) {
        moveInteraction(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    this.gameCanvas.addEventListener('touchend', endInteraction, { passive: true });
    this.gameCanvas.addEventListener('touchcancel', () => { pointerDown = false; clearTimeout(holdTimer); crosshairEl?.classList.remove('breaking'); }, { passive: true });

    // Mouse listeners for desktop
    this.gameCanvas.addEventListener('mousedown', (e) => {
      if (e.target.closest('button') || e.target.closest('.hotbar-slot')) return;
      startInteraction(e.clientX, e.clientY);
    });

    window.addEventListener('mousemove', (e) => {
      moveInteraction(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', endInteraction);
  }

  handleCrosshairTap() {
    if (!this.engine) return;
    const hit = this.engine.raycastCrosshair();

    // 1. If aimed at any placed Structure Block: select it and open dialog
    if (hit && hit.type === 'structure_block') {
      if (hit.position || hit.blockData) {
        const p = hit.position || hit.blockData;
        const key = `${p.x},${p.y},${p.z}`;
        if (this.placedStructureBlocks.has(key)) {
          this.selectPlacedStructureBlock(this.placedStructureBlocks.get(key));
        } else {
          this.structureBlockPos = { x: p.x, y: p.y, z: p.z };
          this.updateSelectionBoxMesh();
        }
      }
      this.openStructureBlockDialog();
      return;
    }

    // 2. If Structure Block slot is active: tap places block in world
    if (this.selectedSlot === 'structure_block') {
      if (hit && hit.type === 'terrain') {
        const placePos = hit.placePos;
        this.placeStructureBlock(placePos.x, placePos.y, placePos.z);
      } else {
        if (typeof window.showMinecraftToast === 'function') {
          window.showMinecraftToast('Place Block', 'Aim crosshair at a block to place', '🎯');
        }
      }
      return;
    }

    // 3. If Hand slot is active: do nothing (exploring)
  }

  selectPlacedStructureBlock(blockData) {
    if (!blockData) return;
    const { x, y, z } = blockData;
    const key = `${x},${y},${z}`;
    this.activeStructureBlockKey = key;
    this.structureBlockPos = { x, y, z };
    this.structureBlockPlaced = true;
    this.currentChunk.cx = Math.floor(x/16);
    this.currentChunk.cz = Math.floor(z/16);
    this.currentOffset = {
      x: blockData.offsetX !== undefined ? blockData.offsetX : 0,
      y: blockData.offsetY !== undefined ? blockData.offsetY : 0,
      z: blockData.offsetZ !== undefined ? blockData.offsetZ : 0
    };
    this.selectionBounds = {
      minX: x + this.currentOffset.x,
      minY: y + this.currentOffset.y,
      minZ: z + this.currentOffset.z,
      sizeX: blockData.sizeX || 16,
      sizeY: blockData.sizeY || 16,
      sizeZ: blockData.sizeZ || 16
    };
    if (blockData.name && this.exportNameInput) {
      this.exportNameInput.value = blockData.name;
    }
    this.syncDialogInputs();
    this.updateSelectionBoxMesh();
  }

  placeStructureBlock(x, y, z) {
    const key = `${x},${y},${z}`;
    const offsetX = parseInt(this.sbOffsetX ? this.sbOffsetX.value : 0, 10) || 0;
    const offsetY = parseInt(this.sbOffsetY ? this.sbOffsetY.value : 0, 10) || 0;
    const offsetZ = parseInt(this.sbOffsetZ ? this.sbOffsetZ.value : 0, 10) || 0;

    const sizeX = clampSize(this.stepperXVal?.value);
    const sizeY = clampSize(this.stepperYVal?.value);
    const sizeZ = clampSize(this.stepperZVal?.value);

    const currentName = (this.exportNameInput && this.exportNameInput.value.trim()) || `structure_${this.placedStructureBlocks.size + 1}`;

    const blockData = {
      x,
      y,
      z,
      offsetX,
      offsetY,
      offsetZ,
      sizeX,
      sizeY,
      sizeZ,
      name: currentName
    };

    this.placedStructureBlocks.set(key, blockData);
    this.activeStructureBlockKey = key;
    this.structureBlockPlaced = true;
    this.structureBlockPos = { x, y, z };
    this.currentOffset = { x: offsetX, y: offsetY, z: offsetZ };
    this.currentChunk.cx = Math.floor(x/16);
    this.currentChunk.cz = Math.floor(z/16);

    this.selectionBounds = {
      minX: x + offsetX,
      minY: y + offsetY,
      minZ: z + offsetZ,
      sizeX,
      sizeY,
      sizeZ
    };

    if (this.engine) {
      this.engine.syncPlacedStructureBlocks(this.placedStructureBlocks);
    }
    this.syncDialogInputs();
    this.updateSelectionBoxMesh();

    if (typeof window.showMinecraftToast === 'function') {
      window.showMinecraftToast('Block Placed', `Structure Block at (${x}, ${y}, ${z})`, '📦');
    }
  }

  breakStructureBlock(target) {
    if (target) { this.activeStructureBlockKey = blockKey(target); this.structureBlockPos = target; }
    if (this.activeStructureBlockKey && this.placedStructureBlocks.has(this.activeStructureBlockKey)) {
      this.placedStructureBlocks.delete(this.activeStructureBlockKey);
    } else if (this.structureBlockPos) {
      const key = `${this.structureBlockPos.x},${this.structureBlockPos.y},${this.structureBlockPos.z}`;
      this.placedStructureBlocks.delete(key);
    }

    if (this.engine) {
      this.engine.syncPlacedStructureBlocks(this.placedStructureBlocks);
    }

    if (this.placedStructureBlocks.size > 0) {
      const remaining = Array.from(this.placedStructureBlocks.values());
      this.selectPlacedStructureBlock(remaining[remaining.length - 1]);
    } else {
      this.structureBlockPlaced = false;
      this.structureBlockPos = null;
      this.activeStructureBlockKey = null;
      if (this.engine) {
        this.engine.hideSelectionBox();
      }
    }

    if (typeof window.showMinecraftToast === 'function') {
      window.showMinecraftToast('Block Broken', 'Structure Block removed from world', '💥');
    }
  }

  snapToPlayerChunk(spanX = 1, spanZ = 1) {
    if (!this.engine || !this.engine.player) return;
    const px = this.engine.player.x;
    const pz = this.engine.player.z;
    const cx = Math.floor(px / 16);
    const cz = Math.floor(pz / 16);
    this.snapToChunk(cx, cz, spanX, spanZ);
  }

  snapToChunk(cx, cz, spanX = 1, spanZ = 1) {
    this.currentChunk.cx = cx;
    this.currentChunk.cz = cz;
    this.currentChunk.spanX = spanX;
    this.currentChunk.spanZ = spanZ;
    this.currentOffset = { x: 0, y: 0, z: 0 };
    this.structureBlockPos = {x:cx*16,y:this.selectionBounds.minY,z:cz*16};
    this.recalculateSelectionFromChunk(true,true,true);
    this.structureBlockPos = { x: this.selectionBounds.minX, y: this.selectionBounds.minY, z: this.selectionBounds.minZ };
    this.structureBlockPlaced = true;
    const key = `${this.structureBlockPos.x},${this.structureBlockPos.y},${this.structureBlockPos.z}`;
    this.placedStructureBlocks.set(key, {
      x: this.structureBlockPos.x,
      y: this.structureBlockPos.y,
      z: this.structureBlockPos.z,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      sizeX: this.selectionBounds.sizeX,
      sizeY: this.selectionBounds.sizeY,
      sizeZ: this.selectionBounds.sizeZ,
      name: (this.exportNameInput && this.exportNameInput.value.trim()) || 'mystructure'
    });
    this.activeStructureBlockKey = key;
    if (this.engine) {
      this.engine.syncPlacedStructureBlocks(this.placedStructureBlocks);
    }
    this.updateSelectionBoxMesh();
  }

  recalculateSelectionFromChunk(autoHeight = false, fromChunk = true, resizeToSpan = false) {
    if (!this.structureBlockPos) return;
    if (fromChunk) {
      const oldKey = this.activeStructureBlockKey;
      this.structureBlockPos = {x:this.currentChunk.cx*16,y:this.structureBlockPos.y,z:this.currentChunk.cz*16};
      if (resizeToSpan) {
        this.selectionBounds.sizeX = clampSize(this.currentChunk.spanX*16);
        this.selectionBounds.sizeZ = clampSize(this.currentChunk.spanZ*16);
      }
      if (oldKey) this.placedStructureBlocks.delete(oldKey);
      this.activeStructureBlockKey = blockKey(this.structureBlockPos);
    }
    this.selectionBounds = selectionFromBlock({
      ...this.structureBlockPos, ...this.selectionBounds,
      offsetX:this.currentOffset.x,offsetY:this.currentOffset.y,offsetZ:this.currentOffset.z
    });
    if(autoHeight)this.autoDetectChunkHeight();
    this.persistActiveSelection();
    this.syncDialogInputs();
    this.updateSelectionBoxMesh();
  }

  persistActiveSelection() {
    if (!this.structureBlockPos || !this.activeStructureBlockKey) return;
    const old = this.placedStructureBlocks.get(this.activeStructureBlockKey) || {};
    this.placedStructureBlocks.set(this.activeStructureBlockKey,{
      ...old,...this.structureBlockPos,
      offsetX:this.currentOffset.x,offsetY:this.currentOffset.y,offsetZ:this.currentOffset.z,
      sizeX:this.selectionBounds.sizeX,sizeY:this.selectionBounds.sizeY,sizeZ:this.selectionBounds.sizeZ,
      name:this.exportNameInput?.value.trim() || old.name || 'mystructure'
    });
    this.engine?.syncPlacedStructureBlocks(this.placedStructureBlocks);
  }

  async autoDetectChunkHeight() {
    if (!this.engine) return;
    const { minX, minZ, sizeX, sizeZ } = this.selectionBounds;
    // Scan all blocks in the chunk range from bedrock (-64) to build limit (320)
    const selectionKey=JSON.stringify(this.selectionBounds),engine=this.engine;
    let minY=Infinity,maxY=-Infinity;
    try{await engine.readBlocksInBox({minX,minY:-64,minZ,sizeX,sizeY:384,sizeZ},{isCancelled:()=>this.engine!==engine||selectionKey!==JSON.stringify(this.selectionBounds),onBlock:block=>{minY=Math.min(minY,block.y);maxY=Math.max(maxY,block.y);}});}
    catch(error){if(this.engine===engine&&selectionKey===JSON.stringify(this.selectionBounds))window.showMinecraftToast?.('Cannot read height',error.message,'⚠️');return;}
    if(this.engine!==engine||selectionKey!==JSON.stringify(this.selectionBounds))return;
    if(minY!==Infinity){
      this.selectionBounds.minY=minY;this.selectionBounds.sizeY=Math.max(1,Math.min(64,maxY-minY+1));
      if(maxY-minY+1>64)window.showMinecraftToast?.('Height limited','The saved terrain is taller than 64 blocks. Adjust the Y offset to choose the section to export.','⚠️');
      if(this.structureBlockPos)this.currentOffset.y=minY-this.structureBlockPos.y;
      this.persistActiveSelection();this.syncDialogInputs();this.updateSelectionBoxMesh();return;
    }
    // Fallback: player height
    const py = Math.floor(this.engine.player.y);
    this.selectionBounds.minY = Math.max(-64, py - 2);
    this.selectionBounds.sizeY = 16;
    if(this.structureBlockPos)this.currentOffset.y=this.selectionBounds.minY-this.structureBlockPos.y;
    this.persistActiveSelection();this.syncDialogInputs();this.updateSelectionBoxMesh();
  }

  openStructureBlockDialog() {
    this.engine?.pause();
    this.controls?.resetMovement();
    if (this.structureBlockModal) {
      this.structureBlockModal.style.display = 'flex';
    }
    this.syncDialogInputs();
    if (this.structureBlockPreview) {
      this.structureBlockPreview.start();
    }
    this.updateSelectionBoxMesh();
  }

  closeStructureBlockDialog() {
    this.selectionPreviewToken=(this.selectionPreviewToken||0)+1;
    if(this.selectionPreviewFrame){cancelAnimationFrame(this.selectionPreviewFrame);this.selectionPreviewFrame=null;}
    if (this.structureBlockModal) {
      this.structureBlockModal.style.display = 'none';
    }
    if (this.structureBlockPreview) {
      this.structureBlockPreview.stop();
    }
    if (this.isInGame && this.gamePauseMenu?.style.display === 'none') this.engine?.resume();
  }

  syncDialogInputs() {
    if (this.sbChunkXInput) this.sbChunkXInput.value = this.currentChunk.cx;
    if (this.sbChunkZInput) this.sbChunkZInput.value = this.currentChunk.cz;
    if (this.sbOffsetX) this.sbOffsetX.value = this.currentOffset.x || 0;
    if (this.sbOffsetY) this.sbOffsetY.value = this.currentOffset.y || 0;
    if (this.sbOffsetZ) this.sbOffsetZ.value = this.currentOffset.z || 0;
    if (this.stepperXVal) this.stepperXVal.value = this.selectionBounds.sizeX;
    if (this.stepperYVal) this.stepperYVal.value = this.selectionBounds.sizeY;
    if (this.stepperZVal) this.stepperZVal.value = this.selectionBounds.sizeZ;
    if (this.sbStatDimVal) {
      this.sbStatDimVal.textContent = `${this.selectionBounds.sizeX} × ${this.selectionBounds.sizeY} × ${this.selectionBounds.sizeZ}`;
    }
    if (this.sbPreviewChunkTag) {
      this.sbPreviewChunkTag.textContent = `Chunk [${this.currentChunk.cx}, ${this.currentChunk.cz}]`;
    }
  }

  async enterGame(worldData, onExit = () => {}) {
    const generation = ++this.loadGeneration;
    this.loadingWorker?.close();this.loadingWorker=null;
    this.currentWorld = worldData;
    this.currentStructure = null;
    if (this.gamePauseMenu) this.gamePauseMenu.style.display = 'none';
    if (this.gameSettingsMenu) this.gameSettingsMenu.style.display = 'none';
    this.onExitCallback = onExit;

    // Default to Preview Mode on entry
    this.enterPreviewMode(false);
    this.placedStructureBlocks.clear();
    this.activeStructureBlockKey = null;
    this.structureBlockPlaced = false;
    this.structureBlockPos = null;

    // Default name for structure export
    if (this.exportNameInput && worldData && worldData.name) {
      const cleanWorldName = worldData.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      this.exportNameInput.value = `${cleanWorldName}_struct`;
    }

    // 1. Enter Landscape Mode
    await this.requestLandscapeOrientation();
    if (generation !== this.loadGeneration) return;

    // 2. Reveal Game Container and show Loading Screen
    if (this.gameContainer) {
      this.gameContainer.style.display = 'block';
    }
    if (this.gameLoadingScreen) {
      this.gameLoadingScreen.style.display = 'flex';
      this.gameLoadingScreen.style.opacity = '1';
    }
    if (this.gameHudOverlay) {
      this.gameHudOverlay.style.display = 'none';
    }

    // 3. Initialize Three.js Game Engine if not already created
    if (!this.engine) {
      this.engine = new GameEngine(this.gameCanvas);
      this.engine.onChunkWarning=(key,message)=>window.showMinecraftToast?.('Saved block detail unavailable',`Chunk ${key}: ${message}`,'⚠️');
      this.engine.onChunkError = (key,error) => window.showMinecraftToast?.('Chunk unavailable',`Chunk ${key}: ${error.message}`,'⚠️');
      this.engine.onTelemetryUpdate = (telemetry) => {
        this.updateTelemetry(telemetry);
      };
    } else {
      this.engine.handleResize();
      this.engine.resume();
    }
    this.engine.settings = this.settings;

    // Trigger multi-stage resize to cleanly fill screen during orientation transition
    const triggerResize = () => {
      if (this.engine) this.engine.handleResize();
    };
    setTimeout(triggerResize, 60);
    setTimeout(triggerResize, 150);
    setTimeout(triggerResize, 350);
    setTimeout(triggerResize, 600);

    // Initialize Player Controls
    if (!this.controls) {
      this.controls = new PlayerControls(this.engine, {
        viewport: this.gameCanvas,
        dpadUp: this.dpadUp,
        dpadDown: this.dpadDown,
        dpadLeft: this.dpadLeft,
        dpadRight: this.dpadRight,
        actionUp: this.actionUp,
        actionDown: this.actionDown
      });
    }

    // Apply saved user settings before loading terrain
    this.settings = loadSettings();
    this.syncGameSettingsUI();
    if (this.engine) {
      this.engine.settings = this.settings;
      if (this.settings.renderDistance) {
        this.engine.setRenderDistance(this.settings.renderDistance);
      }
      if (this.settings.speed && this.engine.player) {
        this.engine.player.speed = this.settings.speed;
      }
      if (this.settings.fov) {
        this.engine.setFov(this.settings.fov);
      }
      if (this.settings.fogEnabled !== undefined) {
        this.engine.setFogEnabled(this.settings.fogEnabled);
      }
      if (this.settings.fullbright !== undefined) {
        this.engine.setFullbright(this.settings.fullbright);
      }
    }
    if (this.gameCoordsBadge) {
      this.gameCoordsBadge.style.display = this.settings.showCoords !== false ? 'flex' : 'none';
    }
    if (this.gameFpsBadge) {
      this.gameFpsBadge.style.display = this.settings.showFps !== false ? 'block' : 'none';
    }
    if (this.pauseRenderDistVal) {
      const labels = {3:'3 chunks',4:'4 chunks',5:'5 chunks (Default)',7:'7 chunks',10:'10 chunks',20:'20 chunks'};
      this.pauseRenderDistVal.textContent = labels[this.settings.renderDistance] || `${this.settings.renderDistance * 2 + 1}x${this.settings.renderDistance * 2 + 1} Chunks`;
    }

    // 4. Run Loading Progression with Real Minecraft Pre-Meshing
    try {
      await this.runLoadingSequence(worldData,generation);
      if (generation !== this.loadGeneration) return;
    } catch (seqErr) {
      if(generation!==this.loadGeneration)return;
      console.error('World loading failed:', seqErr);
      window.showMinecraftToast?.('World unavailable',seqErr.message,'⚠️');
      await this.exitGame();
      return;
    }

    // 5. Summon Player & Fade Out Loading Screen
    if (this.gameLoadingScreen) {
      this.gameLoadingScreen.style.opacity = '0';
      setTimeout(() => {
        if (this.gameLoadingScreen) this.gameLoadingScreen.style.display = 'none';
      }, 350);
    }

    if (this.gameHudOverlay) {
      this.gameHudOverlay.style.display = 'block';
    }
  }

  async enterStructurePreview(struct, onExit = () => {}) {
    const generation = ++this.loadGeneration;
    this.loadingWorker?.close();this.loadingWorker=null;
    this.currentWorld = { name: struct.name || struct.fileName || 'Structure' };
    this.currentStructure = struct;
    this.onExitCallback = onExit;
    this.currentMode = 'structure-preview';
    this.controls?.resetMovement();
    this.closeStructureBlockDialog();
    if (this.gamePauseMenu) this.gamePauseMenu.style.display = 'none';
    if (this.gameSettingsMenu) this.gameSettingsMenu.style.display = 'none';
    if (this.editorHotbar) this.editorHotbar.style.display = 'none';

    // Update HUD & Pause elements
    if (this.gameModeBadge) {
      this.gameModeBadge.textContent = 'STRUCTURE PREVIEW';
      this.gameModeBadge.className = 'game-mode-badge preview';
    }
    if (this.pauseModeVal) {
      this.pauseModeVal.textContent = 'Structure Preview';
    }
    if (this.pauseWorldName) {
      this.pauseWorldName.textContent = struct.name || struct.fileName || 'Structure Preview';
    }
    if (this.toggleGameModeBtn) {
      this.toggleGameModeBtn.style.display = 'none';
    }
    if (this.exportModeToolbar) {
      this.exportModeToolbar.style.display = 'none';
    }
    if (this.structurePreviewToolbar) {
      this.structurePreviewToolbar.style.display = 'flex';
    }

    // 1. Enter Landscape Mode
    await this.requestLandscapeOrientation();
    if (generation !== this.loadGeneration) return;

    // 2. Reveal Game Container & Show Loading Screen
    if (this.gameContainer) {
      this.gameContainer.style.display = 'block';
    }
    if (this.gameLoadingScreen) {
      this.gameLoadingScreen.style.display = 'flex';
      this.gameLoadingScreen.style.opacity = '1';
    }
    if (this.gameHudOverlay) {
      this.gameHudOverlay.style.display = 'none';
    }

    const updateProgress = (percent, msg) => {
      if (this.gameLoadingProgressFill) this.gameLoadingProgressFill.style.width = `${percent}%`;
      if (this.gameLoadingStatusText) this.gameLoadingStatusText.textContent = msg;
    };
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    updateProgress(20, 'Opening structure data...');
    await sleep(150);
    if (generation !== this.loadGeneration) return;

    // 3. Initialize Three.js Game Engine if not already created
    if (!this.engine) {
      this.engine = new GameEngine(this.gameCanvas);
      this.engine.onChunkWarning=(key,message)=>window.showMinecraftToast?.('Saved block detail unavailable',`Chunk ${key}: ${message}`,'⚠️');
      this.engine.onChunkError = (key,error) => window.showMinecraftToast?.('Chunk unavailable',`Chunk ${key}: ${error.message}`,'⚠️');
      this.engine.onTelemetryUpdate = (telemetry) => {
        this.updateTelemetry(telemetry);
      };
    } else {
      this.engine.handleResize();
      this.engine.resume();
    }
    this.engine.settings = this.settings;

    const triggerResizePreview = () => {
      if (this.engine) this.engine.handleResize();
    };
    setTimeout(triggerResizePreview, 60);
    setTimeout(triggerResizePreview, 150);
    setTimeout(triggerResizePreview, 350);
    setTimeout(triggerResizePreview, 600);

    // Initialize Player Controls
    if (!this.controls) {
      this.controls = new PlayerControls(this.engine, {
        viewport: this.gameCanvas,
        dpadUp: this.dpadUp,
        dpadDown: this.dpadDown,
        dpadLeft: this.dpadLeft,
        dpadRight: this.dpadRight,
        actionUp: this.actionUp,
        actionDown: this.actionDown
      });
    }

    updateProgress(50, 'Decoding Bedrock .mcstructure palette & 3D blocks...');
    await sleep(200);
    if (generation !== this.loadGeneration) return;

    let blocks, dims;
    try {
      let bytes;
      if (struct.blob) bytes = new Uint8Array(await struct.blob.arrayBuffer());
      else if (struct.bytes) bytes = struct.bytes;
      else {
        const bridge = window.AndroidNative || window.AndroidBridge;
        const b64 = await bridge?.getStructureFileBase64?.(struct.fileName);
        if (b64) bytes = Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      }
      if (!bytes) throw new Error('The saved structure file is unavailable.');
      const parsed = parseMcstructureBinary(bytes);
      blocks = parsed.blocks;
      dims = [parsed.sizeX,parsed.sizeY,parsed.sizeZ];
    } catch (error) {
      if(generation!==this.loadGeneration)return;
      window.showMinecraftToast?.('Preview unavailable',error.message,'⚠️');
      await this.exitGame();
      return;
    }

    if (generation !== this.loadGeneration) return;
    updateProgress(80, 'Rendering 3D structure instances...');
    await sleep(200);

    if (generation !== this.loadGeneration) return;
    try { await this.engine.loadStructureOnly(blocks, dims); } catch (error) {
      if(generation!==this.loadGeneration)return;
      window.showMinecraftToast?.('Preview failed',error.message,'⚠️');
      await this.exitGame(); return;
    }

    if (generation !== this.loadGeneration) return;
    // Apply saved user settings
    this.settings = loadSettings();
    this.syncGameSettingsUI();
    if (this.engine) {
      this.engine.settings = this.settings;
      if (this.settings.speed && this.engine.player) {
        this.engine.player.speed = this.settings.speed;
      }
      if (this.settings.fov) {
        this.engine.setFov(this.settings.fov);
      }
    }
    if (this.gameCoordsBadge) {
      this.gameCoordsBadge.style.display = this.settings.showCoords !== false ? 'flex' : 'none';
    }
    if (this.gameFpsBadge) {
      this.gameFpsBadge.style.display = this.settings.showFps !== false ? 'block' : 'none';
    }

    updateProgress(100, 'Summoning preview inspection camera...');
    await sleep(150);
    if (generation !== this.loadGeneration) return;

    if (this.gameLoadingScreen) {
      this.gameLoadingScreen.style.opacity = '0';
      setTimeout(() => {
        if (this.gameLoadingScreen) this.gameLoadingScreen.style.display = 'none';
      }, 350);
    }
    if (this.gameHudOverlay) {
      this.gameHudOverlay.style.display = 'block';
    }
  }

  async runLoadingSequence(worldData,generation = this.loadGeneration) {
    const updateProgress = (percent, msg) => {
      if (this.gameLoadingProgressFill) this.gameLoadingProgressFill.style.width = `${percent}%`;
      if (this.gameLoadingStatusText) this.gameLoadingStatusText.textContent = msg;
    };

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    updateProgress(20, 'Reading Bedrock world records...');

    const hasTerrain=()=>Object.keys(worldData.chunkIndex||{}).length||Object.keys(worldData.chunks||{}).length;
    if(worldData.terrainParserVersion!==TERRAIN_PARSER_VERSION||!hasTerrain()){
      let sources=worldData.dbFiles;
      if(!sources&&worldData.sourceAvailable)sources=await getWorldSourceFiles(worldData.id);
      if(worldData.source==='shizuku'&&!sources){
        const files=await getNativeTempFileList();sources={};
        for(const path of files||[]){
          const lower=path.toLowerCase();
          if(!(/\.(ldb|log)$/.test(lower)||lower.endsWith('/current')||lower.includes('manifest-')||lower.endsWith('level.dat')))continue;
          const encoded=await getNativeTempFileBase64(path);if(!encoded)continue;
          const decoded=atob(encoded),bytes=new Uint8Array(decoded.length);for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);sources[path]=bytes;
          await sleep(0);if(generation!==this.loadGeneration)return;
        }
      }
      if(sources&&Object.keys(sources).length){
        const {WorldWorkerClient}=await import('../terrain/workerClient.js');
        if(generation!==this.loadGeneration)return;
        const worker=new WorldWorkerClient();this.loadingWorker=worker;
        try{
          updateProgress(45,'Reading saved terrain in background…');
          const result=await worker.run('import',{files:sources});
          if(generation!==this.loadGeneration)return;
          worldData.chunks=result.chunks;worldData.terrainParserVersion=TERRAIN_PARSER_VERSION;
          worldData.dbFiles=sources;
          if(result.playerPos){worldData.playerX=result.playerPos.x;worldData.playerY=result.playerPos.y;worldData.playerZ=result.playerPos.z;}
        }finally{worker.close();if(this.loadingWorker===worker)this.loadingWorker=null;}
      }
    }
    if(worldData.chunks&&worldData.id){
      await saveWorldToStorage(worldData);
      const stored=await getImportedWorld(worldData.id);
      // Release the original database and all column payloads before entering the world.
      delete worldData.chunks;delete worldData.dbFiles;Object.assign(worldData,stored);
    }

    if (generation !== this.loadGeneration) return;
    if (worldData.terrainParserVersion !== TERRAIN_PARSER_VERSION) throw new Error('This older import could not be refreshed. Re-import a complete world backup to restore accurate block data.');
    updateProgress(80, 'Optimizing block visibility & caching chunks...');

    // Load world data and chunks into engine
    this.engine.loadWorld(worldData);

    updateProgress(85, 'Building Terrain...');
    try {
      await this.engine.premeshInitialChunks((percent) => {
        updateProgress(85 + Math.round(percent * 0.14), `Building Terrain (${percent}%)...`);
      });
    } catch (meshErr) {
      console.warn('Premesh error:', meshErr);
    }

    updateProgress(100, 'Summoning player in StructureWorld...');
  }

  enterPreviewMode(notify = true) {
    this.currentMode = 'preview';
    if (this.engine) for (const mesh of this.engine.placedStructureBlockMeshes.values()) mesh.visible = false;

    if (this.toggleGameModeBtn) {
      this.toggleGameModeBtn.style.display = '';
    }

    if (this.gameModeBadge) {
      this.gameModeBadge.textContent = 'PREVIEW MODE';
      this.gameModeBadge.className = 'game-mode-badge preview';
    }

    if (this.pauseModeVal) {
      this.pauseModeVal.textContent = 'Preview Mode';
    }

    if (this.toggleModeBtnText) {
      this.toggleModeBtnText.textContent = '📦 Switch to Editor Mode';
    }

    // Hide Editor Mode Hotbar
    if (this.editorHotbar) {
      this.editorHotbar.style.display = 'none';
    }
    if (this.structurePreviewToolbar) {
      this.structurePreviewToolbar.style.display = 'none';
    }

    this.closeStructureBlockDialog();

    if (this.engine) {
      this.engine.hideSelectionBox();
    }
  }

  enterExportMode() {
    this.currentMode = 'export';
    if (this.currentStructure) return;
    if (this.engine) for (const mesh of this.engine.placedStructureBlockMeshes.values()) mesh.visible = true;

    if (this.gameModeBadge) {
      this.gameModeBadge.textContent = 'EDITOR MODE';
      this.gameModeBadge.className = 'game-mode-badge export';
    }

    if (this.pauseModeVal) {
      this.pauseModeVal.textContent = 'Editor Mode';
    }

    if (this.toggleModeBtnText) {
      this.toggleModeBtnText.textContent = '👁️ Switch to Preview Mode';
    }

    // Show 2-slot HUD hotbar at bottom
    if (this.editorHotbar) {
      this.editorHotbar.style.display = 'flex';
    }
    if (this.structurePreviewToolbar) {
      this.structurePreviewToolbar.style.display = 'none';
    }

    // Select Slot 1 (Hand) by default for free exploration without accidental placement
    this.selectHotbarSlot('hand', false);

    // Restore the selection only for a manually placed structure block.
    if (this.structureBlockPlaced && this.structureBlockPos) {
      this.updateSelectionBoxMesh();
    } else {
      if (this.engine) {
        this.engine.hideSelectionBox();
      }
    }
  }

  updateSelectionBoxMesh() {
    if (!this.engine) return;
    if (!this.structureBlockPlaced && !this.structureBlockPos) {
      this.engine.hideSelectionBox();
      return;
    }

    const { minX, minY, minZ, sizeX, sizeY, sizeZ } = this.selectionBounds;
    const showBox = this.sbToggleBoundingBox ? this.sbToggleBoundingBox.checked : true;
    const sbPos = this.structureBlockPos || { x: minX, y: minY, z: minZ };

    this.engine.showSelectionBox(minX, minY, minZ, sizeX, sizeY, sizeZ, {
      showBoundingBox: showBox,
      showStructureBlock: true,
      structureBlockPos: sbPos
    });

    this.persistActiveSelection();
    if (this.selectionPreviewFrame) cancelAnimationFrame(this.selectionPreviewFrame);
    if (this.structureBlockModal?.style.display !== 'flex') return;
    const token=this.selectionPreviewToken=(this.selectionPreviewToken||0)+1,engine=this.engine,bounds={...this.selectionBounds};
    this.selectionPreviewFrame=requestAnimationFrame(async()=>{
      this.selectionPreviewFrame=null;
      try{
        const blocks=await engine.readBlocksInBox(bounds,{isCancelled:()=>this.selectionPreviewToken!==token||this.engine!==engine});
        if(this.selectionPreviewToken!==token||this.engine!==engine)return;
        this.structureBlockPreview?.update(blocks,bounds);
        if(this.sbPreviewBlocksTag)this.sbPreviewBlocksTag.textContent=`${blocks.length} blocks`;
        if(this.sbStatDimVal)this.sbStatDimVal.textContent=`${sizeX} × ${sizeY} × ${sizeZ}`;
        if(this.sbStatPaletteVal)this.sbStatPaletteVal.textContent=`${new Set(blocks.map(b=>b.id)).size} unique types`;
      }catch(error){if(this.selectionPreviewToken===token&&this.engine===engine){this.structureBlockPreview?.update([],bounds);if(this.sbPreviewBlocksTag)this.sbPreviewBlocksTag.textContent='Saved data unavailable';}}
    });
  }

  closeExportResult() {
    this.exportAdSession?.cancel();
    this.exportAdSession = null;
    if (this.exportResultModal) this.exportResultModal.style.display = 'none';
  }

  async executeStructureExport() {
    if (!this.engine || this.exportInProgress) return;
    const bounds = {...this.selectionBounds},engine=this.engine,generation=this.loadGeneration;
    if (this.engine.getMissingChunks(bounds).length) {
      window.showMinecraftToast?.('Incomplete selection','Some selected chunks have no decoded saved terrain. Choose a saved area or re-import the world.','⚠️');
      return;
    }
    this.exportInProgress = true;
    if (this.doExportStructureBtn) this.doExportStructureBtn.disabled = true;
    let coins = null, saved = null, exportAd = null;
    let succeeded = false, showCoinMenu = false;
    const progress = (percent,message) => {
      if (this.exportProgressFill) this.exportProgressFill.style.width = `${percent}%`;
      if (this.exportProgressStatus) this.exportProgressStatus.textContent = message;
    };
    try {
      coins = await beginCoinExport();
      this.closeStructureBlockDialog();
      this.engine.pause();
      if (this.exportResultModal) this.exportResultModal.style.display = 'flex';
      if (this.exportLoadingView) this.exportLoadingView.style.display = 'flex';
      if (this.exportSuccessView) this.exportSuccessView.style.display = 'none';
      this.exportAdSession?.cancel();
      exportAd = this.exportAdSession = beginExportBanner();
      progress(10,'Reading selected saved blocks…');
      await new Promise(resolve=>setTimeout(resolve,0));
      const existing = await getAllExportedStructures();
      const names=existing.map(s=>s.fileName);
      const bridge=window.AndroidNative || window.AndroidBridge;
      if (bridge?.getExportedStructuresList) {
        const nativeFiles=JSON.parse(await bridge.getExportedStructuresList() || '[]');
        for (const file of nativeFiles) names.push(file.fileName);
      }
      const {fileName,baseName} = resolveUniqueStructureFileName(this.exportNameInput?.value || 'mystructure',names);
      const blocks=await engine.readBlocksInBox(bounds,{requireComplete:true,isCancelled:()=>generation!==this.loadGeneration||engine!==this.engine});
      if(generation!==this.loadGeneration)return;
      progress(40,'Encoding structure blocks…');
      await new Promise(resolve=>setTimeout(resolve,0));
      const result = buildMcstructureBinary(blocks,bounds,fileName,{
        includeEntities:false,includeAir:!!this.toggleIncludeAirCheckbox?.checked,
        includeLayer1:this.toggleLayer1Checkbox?.checked !== false
      });
      progress(75,'Saving structure…');
      if(generation!==this.loadGeneration)return;
      saved = await deliverStructure(result,baseName,coins.id);
      if(generation!==this.loadGeneration)return;
      if (!saved.librarySaved && !saved.downloadsSaved) throw new Error(saved.errors.join(' '));
      if (this.exportNameInput) this.exportNameInput.value = baseName;
      if (this.destFileName1) this.destFileName1.textContent = saved.downloadsSaved ? (saved.native ? `Downloads/${fileName}` : `Download requested: ${fileName}`) : 'Download failed — use Download from the library to retry';
      if (this.destFileName2) this.destFileName2.textContent = saved.librarySaved ? `Structures/${fileName}` : 'Library save failed';
      if (this.exportStatBlocks) this.exportStatBlocks.textContent = result.totalBlocks.toLocaleString();
      if (this.exportStatSize) this.exportStatSize.textContent = `${(result.sizeBytes/1024).toFixed(1)} KB`;
      if (this.exportStatBox) this.exportStatBox.textContent = result.dimensions.join('×');
      if (this.exportStatPalette) this.exportStatPalette.textContent = `${result.paletteSize} Types`;
      progress(100,'Export finished');
      if (this.exportLoadingView) this.exportLoadingView.style.display = 'none';
      if (this.exportSuccessView) this.exportSuccessView.style.display = 'flex';
      succeeded = true;
      exportAd.show();
      window.showMinecraftToast?.(saved.errors.length ? 'Export partially saved' : 'Structure exported',saved.errors.join(' ') || fileName,saved.errors.length ? '⚠️' : '📦');
    } catch (error) {
      if(generation!==this.loadGeneration)return;
      if (error.code === 'INSUFFICIENT_COINS') {
        window.showMinecraftToast?.('Not enough coins', error.message, '🪙');
        showCoinMenu = true;
        return;
      }
      this.closeExportResult();
      window.showMinecraftToast?.('Export failed',error.message,'⚠️');
      this.engine.resume();
    } finally {
      if (!succeeded) exportAd?.cancel();
      if (coins) {
        try { await coins.finish(!!(saved?.librarySaved || saved?.downloadsSaved)); }
        catch (error) { window.showMinecraftToast?.('Coin balance needs recovery', error.message, '⚠️'); }
      }
      this.exportInProgress = false;
      if (this.doExportStructureBtn) this.doExportStructureBtn.disabled = false;
      if (showCoinMenu) this.exportCoinMenu.open();
    }
  }

  updateTelemetry(telemetry) {
    if (this.playerCoordX) this.playerCoordX.textContent = telemetry.x;
    if (this.playerCoordY) this.playerCoordY.textContent = telemetry.y;
    if (this.playerCoordZ) this.playerCoordZ.textContent = telemetry.z;
    if (this.playerChunkId) this.playerChunkId.textContent = `${telemetry.chunkX}, ${telemetry.chunkZ}`;
    if (this.gameFpsVal) this.gameFpsVal.textContent = telemetry.fps;
    if (this.gameCacheVal && telemetry.cachedChunks !== undefined) {
      this.gameCacheVal.textContent=`${telemetry.meshPoolSize} chunks · ${((telemetry.meshBytes||0)/1048576).toFixed(1)} MB${telemetry.memoryLimited?' · memory limit':''}`;
    }

    if (this.pauseCoordsVal) {
      this.pauseCoordsVal.textContent = `${telemetry.x}, ${telemetry.y}, ${telemetry.z} (Chunk: ${telemetry.chunkX}, ${telemetry.chunkZ})`;
    }
    if (this.pauseCacheVal && telemetry.cachedChunks !== undefined) {
      this.pauseCacheVal.textContent=`${telemetry.workerMode} · ${telemetry.pendingSections} sections waiting · ${((telemetry.rawBytes+telemetry.decodedBytes+telemetry.meshBytes)/1048576).toFixed(1)} MB tracked · ${telemetry.textureStats?.pages||0} texture pages · ${telemetry.drawCalls} draws · ${Math.round((telemetry.resolutionScale||1)*100)}% resolution`;
    }
  }

  openPauseMenu() {
    if (this.engine) this.engine.pause();
    this.controls?.resetMovement();
    if (this.pauseWorldName) {
      this.pauseWorldName.textContent = this.currentWorld ? this.currentWorld.name : 'StructureWorld';
    }
    if (this.gamePauseMenu) {
      this.gamePauseMenu.style.display = 'flex';
    }
  }

  closePauseMenu() {
    if (this.gamePauseMenu) {
      this.gamePauseMenu.style.display = 'none';
    }
    if (this.engine) this.engine.resume();
  }

  openSettingsMenu() {
    this.syncGameSettingsUI();
    if (this.gamePauseMenu) {
      this.gamePauseMenu.style.display = 'none';
    }
    if (this.gameSettingsMenu) {
      this.gameSettingsMenu.style.display = 'flex';
    }
  }

  closeSettingsMenu() {
    if (this.gameSettingsMenu) {
      this.gameSettingsMenu.style.display = 'none';
    }
    if (this.gamePauseMenu) {
      this.gamePauseMenu.style.display = 'flex';
    }
  }

  handleBackPress() {
    if (this.exportInProgress) return;
    if (this.exportCoinMenu.isOpen()) { this.exportCoinMenu.close(); return; }
    if (this.exportResultModal?.style.display === 'flex') {
      this.closeExportResult(); this.engine?.resume(); return;
    }
    if (this.structureBlockModal?.style.display === 'flex') { this.closeStructureBlockDialog(); return; }
    if (this.gameSettingsMenu?.style.display === 'flex') { this.closeSettingsMenu(); return; }
    if (this.gamePauseMenu?.style.display === 'flex') { this.closePauseMenu(); return; }
    this.exitGame();
  }

  get isInGame() {
    return !!(this.gameContainer && this.gameContainer.style.display !== 'none');
  }

  async exitGame() {
    this.exportCoinMenu.close();
    const generation = ++this.loadGeneration;
    this.loadingWorker?.close();this.loadingWorker=null;
    const onExit = this.onExitCallback;
    this.onExitCallback = null;
    this.controls?.resetMovement();
    this.closeStructureBlockDialog();
    this.closeSettingsMenu();
    this.closePauseMenu();
    this.closeExportResult();
    if (this.structurePreviewToolbar) {
      this.structurePreviewToolbar.style.display = 'none';
    }
    if (this.toggleGameModeBtn) {
      this.toggleGameModeBtn.style.display = '';
    }
    this.enterPreviewMode(false);

    if (this.engine) {
      this.engine.pause();this.engine.clearAllCaches();
    }
    if (this.gameContainer) {
      this.gameContainer.style.display = 'none';
    }
    await this.restoreScreenOrientation();

    if (generation === this.loadGeneration && onExit) onExit();
    if (window.updateBackPressState) {
      window.updateBackPressState();
    }
  }

  async requestLandscapeOrientation() {
    try {
      if (window.AndroidNative && typeof window.AndroidNative.setOrientation === 'function') {
        await window.AndroidNative.setOrientation('landscape');
      }
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) {
      console.log('Landscape orientation lock not available or restricted', e);
    }
  }

  async restoreScreenOrientation() {
    try {
      if (window.AndroidNative && typeof window.AndroidNative.setOrientation === 'function') {
        await window.AndroidNative.setOrientation('portrait');
      }
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen().catch(() => {});
      }
      if (screen.orientation && screen.orientation.unlock) {
        screen.orientation.unlock();
      }
    } catch (e) {}
  }
}
