// StructureWorld Interactive 3D Miniature Structure Block Preview
// Embedded Three.js Model Viewport for Minecraft Bedrock Structure Block
import * as THREE from 'three';
import { createChunkMeshJob, disposeChunkMeshes } from '../renderer/worldMesher.js';

export class StructureBlockPreview {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.modelGroup = null;
    this.wireframeBox = null;
    this.instancedMeshes = [];
    this.animId = null;
    this.isRunning = false;

    // Shared unit box geometry for all miniature voxel instances
    this.boxGeometry = new THREE.BoxGeometry(1, 1, 1);

    // Orbit & Drag Interaction State
    this.isDragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.autoRotate = true;
    this.autoRotateSpeed = 0.007;
    this.lastInteractionTime = 0;

    // Camera Framing
    this.cameraDistance = 24;
    this.targetCameraDistance = 24;

    this.init();
  }

  init() {
    if (!this.canvas) return;

    // 1. Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x131518);

    // 2. Camera
    const width = this.canvas.clientWidth || 320;
    const height = this.canvas.clientHeight || 240;
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 500);
    this.camera.position.set(16, 14, 18);
    this.camera.lookAt(0, 0, 0);

    // 3. WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    // 4. Lighting (Crisp Bedrock Sun & Ambient)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    this.scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    dirLight.position.set(20, 35, 25);
    this.scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x90b0e0, 0.35);
    fillLight.position.set(-20, -10, -20);
    this.scene.add(fillLight);

    // 5. Model Container
    this.modelGroup = new THREE.Group();
    this.modelGroup.rotation.x = 0.28;
    this.modelGroup.rotation.y = 0.78;
    this.scene.add(this.modelGroup);

    // 6. Interactive Orbit & Drag Handlers
    this.setupInteractions();
  }

  setupInteractions() {
    if (!this.canvas) return;

    const onPointerDown = (e) => {
      this.isDragging = true;
      this.autoRotate = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.lastInteractionTime = performance.now();
      if (this.canvas.setPointerCapture && e.pointerId !== undefined) {
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    const onPointerMove = (e) => {
      if (!this.isDragging || !this.modelGroup) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      this.modelGroup.rotation.y += dx * 0.012;
      this.modelGroup.rotation.x = Math.max(-1.3, Math.min(1.3, this.modelGroup.rotation.x + dy * 0.012));
      this.lastInteractionTime = performance.now();
    };

    const onPointerUp = (e) => {
      this.isDragging = false;
      this.lastInteractionTime = performance.now();
      if (this.canvas.releasePointerCapture && e.pointerId !== undefined) {
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY > 0 ? 1.1 : 0.9;
      this.targetCameraDistance = Math.max(6, Math.min(120, this.targetCameraDistance * zoomFactor));
      this.lastInteractionTime = performance.now();
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointercancel', onPointerUp);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  resetCamera() {
    if (!this.modelGroup) return;
    this.modelGroup.rotation.x = 0.28;
    this.modelGroup.rotation.y = 0.78;
    this.cameraDistance = this.targetCameraDistance;
    this.autoRotate = true;
  }

  update(blocks, bounds) {
    if (!this.modelGroup) return;

    this.pendingJob?.return();
    disposeChunkMeshes(this.instancedMeshes,this.modelGroup);
    this.instancedMeshes = [];
    if (this.wireframeBox) {
      this.modelGroup.remove(this.wireframeBox);
      this.wireframeBox.geometry.dispose();
      this.wireframeBox.material.dispose();
    }

    const sizeX = Math.max(1, bounds.sizeX || 16);
    const sizeY = Math.max(1, bounds.sizeY || 16);
    const sizeZ = Math.max(1, bounds.sizeZ || 16);

    // 1. Build Miniature Bounding Box
    const boxGeom = new THREE.BoxGeometry(sizeX, sizeY, sizeZ);
    const edges = new THREE.EdgesGeometry(boxGeom);
    boxGeom.dispose();
    const lineMat = new THREE.LineBasicMaterial({ color: 0x00ffff, linewidth: 2 });
    this.wireframeBox = new THREE.LineSegments(edges, lineMat);
    this.modelGroup.add(this.wireframeBox);

    // 2. Adjust Camera Distance to comfortably fit the structure
    const maxDim = Math.max(sizeX, sizeY, sizeZ);
    this.targetCameraDistance = Math.max(10, maxDim * 1.6);
    this.cameraDistance = this.targetCameraDistance;

    const centerX = bounds.minX + sizeX/2, centerY = bounds.minY + sizeY/2, centerZ = bounds.minZ + sizeZ/2;
    this.modelCenter = [centerX,centerY,centerZ];
    this.pendingJob = createChunkMeshJob(blocks||[],undefined,{maxVertices:400000});

    this.render();
  }

  resize() {
    if (!this.canvas || !this.renderer || !this.camera) return;
    const width = this.canvas.clientWidth || 320;
    const height = this.canvas.clientHeight || 240;
    if (width > 0 && height > 0) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      this.render();
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.resize();

    const loop = () => {
      if (!this.isRunning) return;

      if (this.pendingJob) {
        try{
        const deadline = performance.now()+4;
        let step;
        do { step = this.pendingJob.next(); } while (!step.done && performance.now()<deadline);
        if (step.done) {
          this.instancedMeshes = step.value;
          for (const mesh of step.value) {
            mesh.position.set(-this.modelCenter[0],-this.modelCenter[1],-this.modelCenter[2]);
            this.modelGroup.add(mesh);
          }
          this.pendingJob = null;
        }
        }catch(error){this.pendingJob?.return();this.pendingJob=null;window.showMinecraftToast?.('Preview unavailable',error.message,'⚠️');}
      }
      // Resume gentle auto-rotation after 1.5 seconds of user release
      if (!this.isDragging && !this.autoRotate && performance.now() - this.lastInteractionTime > 1500) {
        this.autoRotate = true;
      }

      if (this.autoRotate && this.modelGroup) {
        this.modelGroup.rotation.y += this.autoRotateSpeed;
      }

      // Smooth camera zoom interpolation
      if (Math.abs(this.cameraDistance - this.targetCameraDistance) > 0.05) {
        this.cameraDistance += (this.targetCameraDistance - this.cameraDistance) * 0.12;
      }

      // Update camera position based on distance
      if (this.camera) {
        const angle = 0.55;
        this.camera.position.set(
          this.cameraDistance * Math.cos(angle),
          this.cameraDistance * 0.75,
          this.cameraDistance * Math.sin(angle)
        );
        this.camera.lookAt(0, 0, 0);
      }

      this.render();
      this.animId = requestAnimationFrame(loop);
    };

    this.animId = requestAnimationFrame(loop);
  }

  stop() {
    this.isRunning = false;
    this.pendingJob?.return();this.pendingJob=null;
    disposeChunkMeshes(this.instancedMeshes,this.modelGroup);this.instancedMeshes=[];
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  render() {
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.stop();
    this.pendingJob?.return();
    disposeChunkMeshes(this.instancedMeshes,this.modelGroup);
    this.wireframeBox?.material.dispose();
    if (this.wireframeBox && this.wireframeBox.geometry) {
      this.wireframeBox.geometry.dispose();
    }
    for (let i = 0; i < this.instancedMeshes.length; i++) {
      if (this.instancedMeshes[i].geometry && this.instancedMeshes[i].geometry !== this.boxGeometry) {
        this.instancedMeshes[i].geometry.dispose();
      }
    }
    if (this.boxGeometry) {
      this.boxGeometry.dispose();
    }
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
