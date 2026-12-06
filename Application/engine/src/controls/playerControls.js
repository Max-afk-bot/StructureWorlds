// Touch D-Pad, Vertical Buttons, Keyboard, and Touch-Look Camera Controls

export class PlayerControls {
  constructor(gameEngine, hudElements) {
    this.engine = gameEngine;
    this.elements = hudElements;

    // Movement states
    this.movement = {
      forward: 0,
      strafe: 0,
      vertical: 0
    };

    // Active touch tracking for look rotation
    this.lookTouchId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;
    this.isMouseDown = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    // Animation frame for smooth movement
    this.animId = null;
    this.lastTime = performance.now();

    this.init();
  }

  init() {
    this.setupButtonListeners();
    this.setupTouchLook();
    this.setupKeyboardListeners();

    // Start movement update loop
    this.update = this.update.bind(this);
    this.animId = requestAnimationFrame(this.update);
  }

  setupButtonListeners() {
    const bindPress = (el, onStart, onEnd) => {
      if (!el) return;

      const handleStart = (e) => {
        if (e && e.cancelable) e.preventDefault();
        e.stopPropagation();
        onStart();
      };

      const handleEnd = (e) => {
        if (e && e.cancelable) e.preventDefault();
        e.stopPropagation();
        onEnd();
      };

      el.addEventListener('touchstart', handleStart, { passive: false });
      el.addEventListener('touchend', handleEnd, { passive: false });
      el.addEventListener('touchcancel', handleEnd, { passive: false });

      el.addEventListener('mousedown', handleStart);
      el.addEventListener('mouseup', handleEnd);
      el.addEventListener('mouseleave', handleEnd);
    };

    // D-Pad Left: 4-Directional controls
    bindPress(
      this.elements.dpadUp,
      () => { this.movement.forward = 1; },
      () => { if (this.movement.forward === 1) this.movement.forward = 0; }
    );

    bindPress(
      this.elements.dpadDown,
      () => { this.movement.forward = -1; },
      () => { if (this.movement.forward === -1) this.movement.forward = 0; }
    );

    bindPress(
      this.elements.dpadLeft,
      () => { this.movement.strafe = -1; },
      () => { if (this.movement.strafe === -1) this.movement.strafe = 0; }
    );

    bindPress(
      this.elements.dpadRight,
      () => { this.movement.strafe = 1; },
      () => { if (this.movement.strafe === 1) this.movement.strafe = 0; }
    );

    // Right Side: Up and Down buttons
    bindPress(
      this.elements.actionUp,
      () => { this.movement.vertical = 1; },
      () => { if (this.movement.vertical === 1) this.movement.vertical = 0; }
    );

    bindPress(
      this.elements.actionDown,
      () => { this.movement.vertical = -1; },
      () => { if (this.movement.vertical === -1) this.movement.vertical = 0; }
    );
  }

  rotateLook(deltaX, deltaY, sensitivity = 0.005) {
    if (this.engine.isPaused) return;
    const invertY = Boolean(this.engine && this.engine.settings && this.engine.settings.invertY === true);
    const invertX = Boolean(this.engine && this.engine.settings && this.engine.settings.invertX === true);

    // Standard Minecraft Bedrock Look Controls:
    // Swiping finger UP (deltaY < 0) -> camera looks UP (deltaPitch > 0)
    // Swiping finger DOWN (deltaY > 0) -> camera looks DOWN (deltaPitch < 0)
    // Swiping finger RIGHT (deltaX > 0) -> camera turns RIGHT (deltaYaw < 0)
    // Swiping finger LEFT (deltaX < 0) -> camera turns LEFT (deltaYaw > 0)
    const pitchFactor = invertY ? 1 : -1;
    const yawFactor = invertX ? 1 : -1;

    this.engine.rotateCamera(yawFactor * deltaX * sensitivity, pitchFactor * deltaY * sensitivity);
  }

  setupTouchLook() {
    const viewport = this.elements.viewport;
    if (!viewport) return;

    // Touch look on the 3D canvas viewport
    viewport.addEventListener('touchstart', (e) => {
      // Don't capture touches on UI buttons or HUD interactive elements
      if (e.target.closest('button') || e.target.closest('.game-top-middle-group') || e.target.closest('.game-coords-badge')) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (this.lookTouchId === null) {
          this.lookTouchId = touch.identifier;
          this.lastTouchX = touch.clientX;
          this.lastTouchY = touch.clientY;
          break;
        }
      }
    }, { passive: true });

    viewport.addEventListener('touchmove', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === this.lookTouchId) {
          const deltaX = touch.clientX - this.lastTouchX;
          const deltaY = touch.clientY - this.lastTouchY;

          this.lastTouchX = touch.clientX;
          this.lastTouchY = touch.clientY;

          const sensitivity = 0.005;
          this.rotateLook(deltaX, deltaY, sensitivity);
          break;
        }
      }
    }, { passive: true });

    const handleTouchEnd = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.lookTouchId) {
          this.lookTouchId = null;
          break;
        }
      }
    };

    viewport.addEventListener('touchend', handleTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    // Desktop Mouse Drag Look
    viewport.addEventListener('mousedown', (e) => {
      if (e.target.closest('button') || e.target.closest('.game-top-middle-group') || e.target.closest('.game-coords-badge')) return;
      this.isMouseDown = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isMouseDown) return;
      const deltaX = e.clientX - this.lastMouseX;
      const deltaY = e.clientY - this.lastMouseY;

      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      const sensitivity = 0.004;
      this.rotateLook(deltaX, deltaY, sensitivity);
    });

    window.addEventListener('mouseup', () => {
      this.isMouseDown = false;
    });
  }

  setupKeyboardListeners() {
    window.addEventListener('blur', () => this.resetMovement());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetMovement(); });
    window.addEventListener('keydown', (e) => {
      if (this.engine.isPaused || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.movement.forward = 1;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.movement.forward = -1;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.movement.strafe = -1;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.movement.strafe = 1;
          break;
        case 'Space':
          this.movement.vertical = 1;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.movement.vertical = -1;
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          if (this.movement.forward === 1) this.movement.forward = 0;
          break;
        case 'KeyS':
        case 'ArrowDown':
          if (this.movement.forward === -1) this.movement.forward = 0;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          if (this.movement.strafe === -1) this.movement.strafe = 0;
          break;
        case 'KeyD':
        case 'ArrowRight':
          if (this.movement.strafe === 1) this.movement.strafe = 0;
          break;
        case 'Space':
          if (this.movement.vertical === 1) this.movement.vertical = 0;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          if (this.movement.vertical === -1) this.movement.vertical = 0;
          break;
      }
    });
  }

  update(now) {
    this.animId = requestAnimationFrame(this.update);
    const delta = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    if (this.engine.isPaused) return;

    if (this.movement.forward !== 0 || this.movement.strafe !== 0 || this.movement.vertical !== 0) {
      this.engine.movePlayer(this.movement.forward, this.movement.strafe, this.movement.vertical, delta);
    }
  }

  resetMovement() {
    this.movement = {forward:0,strafe:0,vertical:0};
    this.lookTouchId = null;
    this.isMouseDown = false;
  }

  destroy() {
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }
}
