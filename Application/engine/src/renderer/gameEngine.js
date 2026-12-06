// StructureWorld 3D WebGL Engine (Three.js) for Minecraft Bedrock Chunks
// Saved chunk streaming, exposed-face meshes and bounded decoded-data caching
import * as THREE from 'three';
import { createChunkMeshJob, createMeshesFromDataJob, disposeChunkMeshes, getBlockTextureStats } from './worldMesher.js';
import {ChunkRepository,assertReadBounds} from '../terrain/chunkRepository.js';
import {WorldWorkerClient} from '../terrain/workerClient.js';
import { getOriginalMaterials } from './textures/originalMaterials.js';

export class GameEngine {
  constructor(canvasElement, {ambientOcclusion=true} = {}) {
    this.canvas = canvasElement;
    this.meshOptions={ambientOcclusion};
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.animFrameId = null;
    this.isPaused = false;
    this.clock = new THREE.Clock();

    // Reusable Shared Geometries to minimize GPU allocations & prevent GC pauses
    this.sharedBoxGeometry = new THREE.BoxGeometry(1, 1, 1);

    // World & Chunks State
    this.activeWorld = null;
    this.activeWorldId = null;
    this.chunks = new Map(); // key: "cx,cz" => { cx, cz, isLoaded, blocks: [] }
    this.loadedChunkKeys = new Set(); // chunks loaded by actual Minecraft world
    this.renderDistance = 5; // 11x11 chunks grid (-5 to +5 in X and Z, default)
    this.lastPlayerChunkX = null;
    this.lastPlayerChunkZ = null;

    this.chunkMeshPool=new Map();
    this.meshJobs=new Map();
    this.meshErrors=new Map();
    this.meshBudget=64*1024*1024;
    this.meshBytes=0;
    this.resolutionScale=1;
    this.basePixelRatio=Math.min(globalThis.devicePixelRatio||1,2);
    this.lastTelemetryUpdate=0;
    this.meshGeneration=0;

    // Progressive meshing jobs yield to the browser between small batches.
    this.chunkLoadQueue = []; // Time-sliced chunk generation queue to prevent frame drops

    // Performance & Occlusion Culling Telemetry

    // Player State
    this.player = {
      x: 0,
      y: 70,
      z: 0,
      yaw: 0,   // Radians (horizontal rotation)
      pitch: 0, // Radians (vertical rotation)
      speed: 14 // blocks per second
    };

    // Callbacks
    this.onTelemetryUpdate = null; // (telemetry) => void
    this.frameCount = 0;
    this.lastFpsUpdate = 0;
    this.currentFps = 60;

    this.init();
  }

  init() {
    // 1. Scene with Bedrock Sky and Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x78a7ff);
    this.scene.fog = new THREE.Fog(0x78a7ff, 45, 95);

    // 2. Perspective Camera (70 deg FOV like Minecraft Bedrock default)
    const aspect = (this.canvas.clientWidth || window.innerWidth) / (this.canvas.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(70, aspect, 0.1, 1000);
    this.updateCameraTransform();

    // 3. WebGL Renderer with High-Performance profile
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false, // Minecraft block aesthetic & maximum FPS
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.basePixelRatio*this.resolutionScale);

    // 4. Minecraft Sun & Lighting
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e6, 0.85);
    this.sunLight.position.set(40, 80, 20);
    this.scene.add(this.sunLight);

    this.fogEnabled = true;
    this.fullbright = false;

    // 5. Minecraft Structure Selection Bounding Box with Axis-Colored Outlines & Grid
    this.selectionGroup = new THREE.Group();

    // 12 Axis-Colored Edge Lines (4 Red for X, 4 Green for Y, 4 Blue for Z)
    this.xAxisLinesGeom = new THREE.BufferGeometry();
    this.xAxisLines = new THREE.LineSegments(
      this.xAxisLinesGeom,
      new THREE.LineBasicMaterial({ color: 0xff3b30, linewidth: 2 })
    );

    this.yAxisLinesGeom = new THREE.BufferGeometry();
    this.yAxisLines = new THREE.LineSegments(
      this.yAxisLinesGeom,
      new THREE.LineBasicMaterial({ color: 0x34c759, linewidth: 2 })
    );

    this.zAxisLinesGeom = new THREE.BufferGeometry();
    this.zAxisLines = new THREE.LineSegments(
      this.zAxisLinesGeom,
      new THREE.LineBasicMaterial({ color: 0x007aff, linewidth: 2 })
    );

    // Subtle 1-Block Grid on the floor of the selection box
    this.gridLinesGeom = new THREE.BufferGeometry();
    this.gridLines = new THREE.LineSegments(
      this.gridLinesGeom,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 })
    );

    this.selectionOutlineGroup = new THREE.Group();
    this.selectionOutlineGroup.add(this.xAxisLines);
    this.selectionOutlineGroup.add(this.yAxisLines);
    this.selectionOutlineGroup.add(this.zAxisLines);
    this.selectionOutlineGroup.add(this.gridLines);

    const boxGeom = new THREE.BoxGeometry(1, 1, 1);
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x00d2ff,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });
    this.selectionFill = new THREE.Mesh(boxGeom, fillMat);

    // Origin XYZ indicator arrows at the structure block position
    this.axisGroup = new THREE.Group();
    const xAxisGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.5, 0, 0)]);
    const yAxisGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 3.5, 0)]);
    const zAxisGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 3.5)]);
    this.axisGroup.add(new THREE.Line(xAxisGeom, new THREE.LineBasicMaterial({ color: 0xff3333, linewidth: 3 })));
    this.axisGroup.add(new THREE.Line(yAxisGeom, new THREE.LineBasicMaterial({ color: 0x33ff33, linewidth: 3 })));
    this.axisGroup.add(new THREE.Line(zAxisGeom, new THREE.LineBasicMaterial({ color: 0x3388ff, linewidth: 3 })));

    // In-World 3D Structure Block Mesh & Persistent Placed Blocks Registry
    this.structureBlockMaterial = getOriginalMaterials('minecraft:structure_block');
    this.structureBlockMesh = new THREE.Mesh(this.sharedBoxGeometry, this.structureBlockMaterial);
    this.placedStructureBlockMeshes = new Map(); // key: "x,y,z" => THREE.Mesh

    this.selectionGroup.add(this.selectionOutlineGroup);
    this.selectionGroup.add(this.selectionFill);
    this.selectionGroup.add(this.axisGroup);
    this.selectionGroup.add(this.structureBlockMesh);
    this.selectionGroup.visible = false;
    this.scene.add(this.selectionGroup);

    // Window resize binding and orientation change handling
    this.handleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.handleResize);
    this.handleOrientationChange = () => {
      setTimeout(this.handleResize, 50);
      setTimeout(this.handleResize, 150);
      setTimeout(this.handleResize, 350);
    };
    window.addEventListener('orientationchange', this.handleOrientationChange);

    if (window.ResizeObserver && this.canvas && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    // Start render loop
    this.animate = this.animate.bind(this);
    this.animFrameId = requestAnimationFrame(this.animate);
  }

  setRenderDistance(distance) {
    this.renderDistance = Math.max(3, Math.min(20, distance));
    this.updateFogAndClipping();
    // Re-evaluate chunks around player
    this.updateChunksAroundPlayer();
  }

  updateFogAndClipping() {
    if (!this.scene) return;
    const maxDist = Math.SQRT2 * (this.renderDistance + 1) * 16;
    if (this.fogEnabled !== false) {
      if (!this.scene.fog) {
        this.scene.fog = new THREE.Fog(0x78a7ff, maxDist * 0.75, maxDist);
      } else {
        this.scene.fog.near = maxDist * 0.75;
        this.scene.fog.far = maxDist;
      }
    } else {
      this.scene.fog = null;
    }
    if (this.camera) {
      this.camera.far = Math.max(1000, maxDist * 2);
      this.camera.updateProjectionMatrix();
    }
  }

  setFogEnabled(enabled) {
    this.fogEnabled = Boolean(enabled);
    this.updateFogAndClipping();
  }

  setFullbright(enabled) {
    this.fullbright = Boolean(enabled);
    if (this.ambientLight) {
      this.ambientLight.intensity = this.fullbright ? 1.35 : 0.65;
    }
    if (this.sunLight) {
      this.sunLight.intensity = this.fullbright ? 0.35 : 0.85;
    }
  }

  setFov(fov) {
    if (!this.camera) return;
    this.camera.fov = Math.max(40, Math.min(110, fov));
    this.camera.updateProjectionMatrix();
  }

  updateSelectionOutline(sx, sy, sz) {
    const xPositions = new Float32Array([
      0, 0, 0,   sx, 0, 0,
      0, sy, 0,  sx, sy, 0,
      0, 0, sz,  sx, 0, sz,
      0, sy, sz, sx, sy, sz
    ]);
    this.xAxisLinesGeom.dispose();
    this.xAxisLinesGeom.setAttribute('position', new THREE.BufferAttribute(xPositions, 3));

    const yPositions = new Float32Array([
      0, 0, 0,   0, sy, 0,
      sx, 0, 0,  sx, sy, 0,
      0, 0, sz,  0, sy, sz,
      sx, 0, sz, sx, sy, sz
    ]);
    this.yAxisLinesGeom.dispose();
    this.yAxisLinesGeom.setAttribute('position', new THREE.BufferAttribute(yPositions, 3));

    const zPositions = new Float32Array([
      0, 0, 0,   0, 0, sz,
      sx, 0, 0,  sx, 0, sz,
      0, sy, 0,  0, sy, sz,
      sx, sy, 0, sx, sy, sz
    ]);
    this.zAxisLinesGeom.dispose();
    this.zAxisLinesGeom.setAttribute('position', new THREE.BufferAttribute(zPositions, 3));

    const gridPositions = [];
    const step = 1;
    for (let x = 1; x < sx; x += step) {
      gridPositions.push(x, 0.01, 0, x, 0.01, sz);
    }
    for (let z = 1; z < sz; z += step) {
      gridPositions.push(0, 0.01, z, sx, 0.01, z);
    }
    this.gridLinesGeom.dispose();
    this.gridLinesGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gridPositions), 3));
  }

  showSelectionBox(minX, minY, minZ, sizeX, sizeY, sizeZ, options = {}) {
    if (!this.selectionGroup) return;
    this.selectionGroup.visible = true;

    const showBox = options.showBoundingBox !== false;
    if (this.selectionOutlineGroup) {
      this.selectionOutlineGroup.visible = showBox;
      this.selectionOutlineGroup.position.set(minX, minY, minZ);
      this.updateSelectionOutline(sizeX, sizeY, sizeZ);
    }
    if (this.selectionFill) {
      this.selectionFill.visible = showBox;
      this.selectionFill.position.set(minX + sizeX / 2, minY + sizeY / 2, minZ + sizeZ / 2);
      this.selectionFill.scale.set(sizeX, sizeY, sizeZ);
    }
    if (this.structureBlockMesh) {
      this.structureBlockMesh.visible = options.showStructureBlock !== false;
      const sbPos = options.structureBlockPos || { x: minX, y: minY, z: minZ };
      this.structureBlockMesh.position.set(sbPos.x + 0.5, sbPos.y + 0.5, sbPos.z + 0.5);
    }
    if (this.axisGroup) {
      this.axisGroup.visible = showBox;
      const axisPos = options.structureBlockPos || { x: minX, y: minY, z: minZ };
      this.axisGroup.position.set(axisPos.x, axisPos.y, axisPos.z);
    }
  }

  hideSelectionBox() {
    if (this.selectionGroup) {
      this.selectionGroup.visible = false;
    }
  }

  /**
   * Sync persistent placed Structure Blocks in the 3D world
   * @param {Map|Object} placedBlocksMap - Map of key => { x, y, z, ... }
   */
  syncPlacedStructureBlocks(placedBlocksMap) {
    if (!this.scene) return;
    const currentKeys = new Set();
    if (placedBlocksMap) {
      const entries = placedBlocksMap instanceof Map ? placedBlocksMap.entries() : Object.entries(placedBlocksMap);
      for (const [key, blockData] of entries) {
        currentKeys.add(key);
        if (!this.placedStructureBlockMeshes.has(key)) {
          const mesh = new THREE.Mesh(this.sharedBoxGeometry, this.structureBlockMaterial);
          mesh.name = `structure_block_${key}`;
          mesh.position.set(blockData.x + 0.5, blockData.y + 0.5, blockData.z + 0.5);
          mesh.userData = { key, ...blockData };
          this.scene.add(mesh);
          this.placedStructureBlockMeshes.set(key, mesh);
        }
      }
    }
    // Remove blocks that are no longer in the map
    for (const [key, mesh] of this.placedStructureBlockMeshes.entries()) {
      if (!currentKeys.has(key)) {
        this.scene.remove(mesh);
        this.placedStructureBlockMeshes.delete(key);
      }
    }
  }

  isStructureBlockVisible() {
    return Boolean(
      (this.selectionGroup && this.selectionGroup.visible && this.structureBlockMesh && this.structureBlockMesh.visible) ||
      (this.placedStructureBlockMeshes && this.placedStructureBlockMeshes.size > 0)
    );
  }

  /**
   * Raycast from the center crosshair (NDC 0, 0) into the 3D world.
   * Priority:
   * 1. If aimed at any placed Structure Block -> returns { type: 'structure_block', ... }
   * 2. If aimed at world chunk blocks -> returns { type: 'terrain', targetPos, placePos, ... }
   * @param {number} maxDistance - Maximum reach distance in blocks (default 64)
   * @returns {Object|null}
   */
  raycastCrosshair(maxDistance = 64) {
    if (!this.camera) return null;
    let structureHit = null;
    if (!this.raycaster) {
      this.raycaster = new THREE.Raycaster();
    }
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = maxDistance;

    // 1. Check if any persistent placed structure block is intersected
    if (this.placedStructureBlockMeshes && this.placedStructureBlockMeshes.size > 0) {
      const allSbMeshes = Array.from(this.placedStructureBlockMeshes.values()).filter(mesh=>mesh.visible);
      const sbHits = this.raycaster.intersectObjects(allSbMeshes, false);
      if (sbHits.length > 0 && sbHits[0].distance <= maxDistance) {
        const hitMesh = sbHits[0].object;
        structureHit = {
          type: 'structure_block',
          point: sbHits[0].point,
          distance: sbHits[0].distance,
          face: sbHits[0].face,
          blockData: hitMesh.userData,
          position: hitMesh.userData ? { x: hitMesh.userData.x, y: hitMesh.userData.y, z: hitMesh.userData.z } : null
        };
      }
    }

    // 2. Check active single structureBlockMesh fallback
    if (!structureHit && this.selectionGroup.visible && this.structureBlockMesh?.visible) {
      const sbHits = this.raycaster.intersectObject(this.structureBlockMesh, false);
      if (sbHits.length > 0 && sbHits[0].distance <= maxDistance) {
        structureHit = {
          type: 'structure_block',
          point: sbHits[0].point,
          distance: sbHits[0].distance,
          position: {x:Math.floor(this.structureBlockMesh.position.x),y:Math.floor(this.structureBlockMesh.position.y),z:Math.floor(this.structureBlockMesh.position.z)},
          face: sbHits[0].face
        };
      }
    }

    // 2. Raycast against active visible chunk meshes
    const chunkMeshes = [];
    for (const meshes of this.chunkMeshPool.values()) {
      if (Array.isArray(meshes)) {
        for (let i = 0; i < meshes.length; i++) {
          if (meshes[i].visible) {
            chunkMeshes.push(meshes[i]);
          }
        }
      }
    }

    if (chunkMeshes.length > 0) {
      const terrainHits = this.raycaster.intersectObjects(chunkMeshes, false);
      if (terrainHits.length > 0 && terrainHits[0].distance <= maxDistance && (!structureHit || terrainHits[0].distance < structureHit.distance)) {
        const hit = terrainHits[0];
        const normal = hit.face ? hit.face.normal : new THREE.Vector3(0, 1, 0);

        // Targeted block (the block that was hit)
        const targetX = Math.floor(hit.point.x - normal.x * 0.00001);
        const targetY = Math.floor(hit.point.y - normal.y * 0.00001);
        const targetZ = Math.floor(hit.point.z - normal.z * 0.00001);

        // Placed block position (adjacent space on the targeted face)
        const components = [normal.x,normal.y,normal.z];
        const axis = components.map(Math.abs).indexOf(Math.max(...components.map(Math.abs)));
        const placeX = targetX + (axis===0 ? Math.sign(normal.x) : 0);
        const placeY = targetY + (axis===1 ? Math.sign(normal.y) : 0);
        const placeZ = targetZ + (axis===2 ? Math.sign(normal.z) : 0);

        return {
          type: 'terrain',
          distance: hit.distance,
          point: hit.point,
          normal: normal,
          targetPos: { x: targetX, y: targetY, z: targetZ },
          placePos: { x: placeX, y: placeY, z: placeZ }
        };
      }
    }

    return structureHit;
  }

  getMissingChunks(bounds) {
    assertReadBounds(bounds);
    const missing = [];
    for (let cx=Math.floor(bounds.minX/16);cx<=Math.floor((bounds.minX+bounds.sizeX-1)/16);cx++) {
      for (let cz=Math.floor(bounds.minZ/16);cz<=Math.floor((bounds.minZ+bounds.sizeZ-1)/16);cz++) {
        const key = `${cx},${cz}`;
        if (!this.loadedChunkKeys.has(key)) missing.push(key);
      }
    }
    return missing;
  }

  handleResize() {
    if (!this.canvas || !this.renderer || !this.camera) return;
    const parent = this.canvas.parentElement;
    // Always use parent container or window dimensions to avoid being trapped by canvas.style px
    const width = (parent && parent.clientWidth > 0) ? parent.clientWidth : (window.innerWidth || document.documentElement.clientWidth);
    const height = (parent && parent.clientHeight > 0) ? parent.clientHeight : (window.innerHeight || document.documentElement.clientHeight);
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.basePixelRatio*this.resolutionScale);
    this.renderer.setSize(width, height, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  /**
   * Summon player at given position or last saved position in the world
   */
  summonPlayer(x = 0, y = 70, z = 0, yaw = 0, pitch = 0) {
    this.player.x = x;
    this.player.y = y;
    this.player.z = z;
    this.player.yaw = yaw;
    this.player.pitch = pitch;
    this.lastPlayerChunkX = Math.floor(x / 16);
    this.lastPlayerChunkZ = Math.floor(z / 16);
    this.updateCameraTransform();
    this.updateChunksAroundPlayer(true);
  }

  updateCameraTransform() {
    if (!this.camera) return;
    // Eye height offset: +1.62 blocks above feet (standard Minecraft player eye height)
    this.camera.position.set(this.player.x, this.player.y + 1.62, this.player.z);

    // Calculate look target from yaw and pitch
    const cosPitch = Math.cos(this.player.pitch);
    const targetX = this.player.x - Math.sin(this.player.yaw) * cosPitch;
    const targetY = this.player.y + 1.62 + Math.sin(this.player.pitch);
    const targetZ = this.player.z - Math.cos(this.player.yaw) * cosPitch;

    this.camera.lookAt(targetX, targetY, targetZ);
  }

  /**
   * Rotate player camera by delta yaw and pitch (in radians)
   */
  rotateCamera(deltaYaw, deltaPitch) {
    this.player.yaw += deltaYaw;
    this.player.pitch = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.player.pitch + deltaPitch));
    this.updateCameraTransform();
  }

  /**
   * Move player along horizontal plane and vertical axis
   */
  movePlayer(forward, strafe, vertical, delta) {
    const moveDist = this.player.speed * delta;

    // Forward direction in horizontal plane (ignoring pitch)
    const sinYaw = Math.sin(this.player.yaw);
    const cosYaw = Math.cos(this.player.yaw);

    const fwdX = -sinYaw;
    const fwdZ = -cosYaw;

    // Strafe direction (perpendicular to forward)
    const strX = cosYaw;
    const strZ = -sinYaw;

    this.player.x += (fwdX * forward + strX * strafe) * moveDist;
    this.player.z += (fwdZ * forward + strZ * strafe) * moveDist;
    this.player.y += vertical * moveDist;

    this.updateCameraTransform();

    // Only re-evaluate chunk grid when player moves across a chunk boundary!
    const pcx = Math.floor(this.player.x / 16);
    const pcz = Math.floor(this.player.z / 16);
    if (pcx !== this.lastPlayerChunkX || pcz !== this.lastPlayerChunkZ) {
      this.lastPlayerChunkX = pcx;
      this.lastPlayerChunkZ = pcz;
      this.updateChunksAroundPlayer();
    }
  }

  /**
   * Calculate chunk grid around the player with Pool Caching & Time-Sliced Streaming
   */
  updateChunksAroundPlayer() {
    if(!this.activeWorldId||this.activeWorldId==='structure_preview')return;
    const px=Math.floor(this.player.x/16),pz=Math.floor(this.player.z/16),radius=this.renderDistance,queue=[];
    const repository=this.repository,margin=radius+2;
    // The search cost depends on view distance, never the size of the imported world.
    for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){
      const cx=px+dx,cz=pz+dz,key=`${cx},${cz}`;if(!this.loadedChunkKeys.has(key))continue;
      const ys=repository?.index[key]||[];
      for(const y of ys){
        const sectionKey=`${key},${y}`;
        if(this.completedSections?.has(sectionKey)||repository.errors.has(sectionKey)||this.meshErrors?.has(sectionKey))continue;
        const ahead=dx*-Math.sin(this.player.yaw||0)+dz*-Math.cos(this.player.yaw||0);
        queue.push({cx,cz,y,key:sectionKey,priority:dx*dx+dz*dz+Math.abs(y-Math.floor(this.player.y/16))*.15-(ahead>0?.25:0)});
      }
    }
    for(const [key,meshes] of this.chunkMeshPool){
      const [cx,cz]=key.split(',').map(Number),dx=Math.abs(cx-px),dz=Math.abs(cz-pz);
      if(dx>margin||dz>margin)this.unloadChunkMesh(key);
      else for(const mesh of meshes)mesh.visible=dx<=radius&&dz<=radius;
    }
    const needed=new Set(queue.map(item=>item.key));
    for(const [key,job] of this.meshJobs)if(!needed.has(key)){job.return();this.meshJobs.delete(key);}
    queue.sort((a,b)=>a.priority-b.priority);this.chunkLoadQueue=queue;
  }

  async readBlocksInBox(bounds,options){
    if(!this.repository)return [];
    return this.repository.blocksInBox(bounds,options);
  }

  getBlockAt(x,y,z){return this.repository?.blockAt(x,y,z)||null;}

  /**
   * Process background chunk meshing queue smoothly without blocking 60 FPS
   */
  processChunkLoadQueue(budgetMs=4){
    const started=performance.now(),deadline=started+budgetMs;
    while(this.chunkLoadQueue.length&&performance.now()<deadline){
      const item=this.chunkLoadQueue[0],key=item.key;
      if(this.completedSections?.has(key)){this.chunkLoadQueue.shift();continue;}
      const job=this.meshJobs.get(key);
      if(!job){this.loadOrGenerateChunk(item.cx,item.cz,item.y);break;}
      try{
        const step=job.next();if(!step.done)continue;
        this.meshJobs.delete(key);this.chunkLoadQueue.shift();
        const columnKey=`${item.cx},${item.cz}`,meshes=this.chunkMeshPool.get(columnKey)||[];
        for(const mesh of step.value){mesh.userData.sectionY=item.y;this.scene.add(mesh);meshes.push(mesh);const g=mesh.geometry;this.meshBytes+=Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(g.index?.array.byteLength||0);}
        this.chunkMeshPool.set(columnKey,meshes);this.completedSections.add(key);this.chunks.set(columnKey,{cx:item.cx,cz:item.cz,isLoaded:true});
        this.enforceMeshBudget();
      }catch(error){job.return();this.meshJobs.delete(key);this.chunkLoadQueue.shift();this.meshErrors?.set(key,error);this.onChunkError?.(key,error);}
    }
    this.lastUploadMs=performance.now()-started;
  }

  enforceMeshBudget(){
    this.memoryLimited=false;
    if(this.meshBytes<=this.meshBudget)return;
    this.memoryLimited=true;
    const px=this.player.x/16,pz=this.player.z/16;
    const keys=[...this.chunkMeshPool.keys()].sort((a,b)=>{const [ax,az]=a.split(',').map(Number),[bx,bz]=b.split(',').map(Number);return (bx-px)**2+(bz-pz)**2-((ax-px)**2+(az-pz)**2);});
    for(const key of keys){if(this.meshBytes<=this.meshBudget)break;this.unloadChunkMesh(key);}
  }

  /**
   * Pre-mesh initial chunks around player before dismissing the loading screen.
   * Waits for a small number of nearby sections before opening the view.
   */
  async premeshInitialChunks(onProgress) {
    if (this.activeWorldId === 'structure_preview') return;
    const world = this.activeWorldId;
    const generation = this.meshGeneration;
    const total = Math.min(9,this.chunkLoadQueue.length);
    let completed = 0;
    while (this.chunkLoadQueue.length && completed < total && this.activeWorldId === world && this.meshGeneration === generation) {
      const before = this.chunkLoadQueue.length;
      this.processChunkLoadQueue(6);
      completed += before - this.chunkLoadQueue.length;
      onProgress?.(Math.min(100,Math.round(completed/Math.max(1,total)*100)));
      await new Promise((resolve)=>setTimeout(resolve,8));
    }
    onProgress?.(100);
  }

  /**
   * Fetch and build one saved section; stale results never enter a different world.
   */
  loadOrGenerateChunk(cx,cz,y){
    const columnKey=`${cx},${cz}`;if(!this.loadedChunkKeys.has(columnKey)||!this.repository)return;
    if(y===undefined)y=this.repository.index[columnKey]?.[0];if(y===undefined)return;
    const key=`${columnKey},${y}`;
    if(this.terrainTask||this.meshJobs.has(key)||this.completedSections.has(key))return;
    const generation=this.meshGeneration,repository=this.repository,worker=this.worker;
    this.terrainTask=key;
    (async()=>{
      const started=performance.now(),context=await repository.context(cx,cz,y);
      const data=await worker.run('mesh',{cx,cz,y,context,options:this.meshOptions});
      if(generation!==this.meshGeneration)return;
      this.lastTerrainMs=performance.now()-started;
      for(const [column,message]of repository.warnings){this.onChunkWarning?.(column,message);repository.warnings.delete(column);}
      if(this.chunkLoadQueue.some(item=>item.key===key))this.meshJobs.set(key,createMeshesFromDataJob(data));
    })().catch(error=>{
      if(generation!==this.meshGeneration)return;
      this.meshErrors?.set(key,error);this.chunkLoadQueue=this.chunkLoadQueue.filter(item=>item.key!==key);this.onChunkError?.(key,error);
    }).finally(()=>{if(generation===this.meshGeneration)this.terrainTask=null;});
  }

  /** Render explicit preview blocks using the shared mesh builder. */
  renderChunkMesh(key,blocks) {
    const job = createChunkMeshJob(blocks,undefined,this.meshOptions);
    let step;
    do { step = job.next(); } while (!step.done);
    disposeChunkMeshes(this.chunkMeshPool.get(key),this.scene);
    for (const mesh of step.value) this.scene.add(mesh);
    this.chunkMeshPool.set(key,step.value);
  }

  unloadChunkMesh(key){
    const meshes=this.chunkMeshPool.get(key)||[];
    for(const mesh of meshes){const g=mesh.geometry;this.meshBytes=Math.max(0,(this.meshBytes||0)-Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)-(g.index?.array.byteLength||0));}
    disposeChunkMeshes(meshes,this.scene);this.chunkMeshPool.delete(key);this.chunks.delete(key);
    if(this.completedSections)for(const sectionKey of this.completedSections)if(sectionKey.startsWith(key+','))this.completedSections.delete(sectionKey);
  }

  /**
   * Load a world into the engine and set up loaded chunk boundaries
   */
  loadWorld(worldData) {
    // 1. Flush previous world GPU meshes and chunk data
    this.clearAllCaches();

    this.activeWorld = worldData;
    this.activeWorldId = (worldData && (worldData.id || worldData.folderName || worldData.name)) || 'default';
    this.hasRealChunks = false;

    this.worker=new WorldWorkerClient();
    this.repository=new ChunkRepository(worldData,{decode:(bytes,y)=>this.worker.run('decode',{bytes,y})});
    this.completedSections=new Set();
    let closestChunkKey=null,closestDistSq=Infinity;
    for(const key of this.repository.keys){
      this.loadedChunkKeys.add(key);const [cx,cz]=key.split(',').map(Number),dist=cx*cx+cz*cz;
      if(dist<closestDistSq){closestDistSq=dist;closestChunkKey=key;}
    }
    this.hasRealChunks=this.loadedChunkKeys.size>0;

    // Determine summon coordinates
    let spawnX = (worldData && worldData.playerX !== undefined) ? worldData.playerX : 0;
    let spawnY = (worldData && worldData.playerY !== undefined) ? worldData.playerY : 68;
    let spawnZ = (worldData && worldData.playerZ !== undefined) ? worldData.playerZ : 0;

    if (this.hasRealChunks) {
      if (worldData && worldData.playerX !== undefined && worldData.playerZ !== undefined) {
        // True player coordinates available from LevelDB or level.dat
        const targetCx = Math.floor(spawnX / 16);
        const targetCz = Math.floor(spawnZ / 16);
        const directKey = `${targetCx},${targetCz}`;
        if (this.loadedChunkKeys.has(directKey)) {
          closestChunkKey = directKey;
        } else {
          let minDist = Infinity;
          for (const key of this.loadedChunkKeys) {
            const parts = key.split(',');
            const kcx = parseInt(parts[0], 10) || 0;
            const kcz = parseInt(parts[1], 10) || 0;
            const dx = kcx - targetCx;
            const dz = kcz - targetCz;
            const d = dx * dx + dz * dz;
            if (d < minDist) {
              minDist = d;
              closestChunkKey = key;
            }
          }
        }
      } else if (closestChunkKey) {
        const parts = closestChunkKey.split(',');
        const fcx = parseInt(parts[0], 10) || 0;
        const fcz = parseInt(parts[1], 10) || 0;
        spawnX = fcx * 16 + 8;
        spawnZ = fcz * 16 + 8;
      }

    } else {
      throw new Error('No readable saved terrain was found. Import the complete world folder or .mcworld backup.');
    }

    if (closestChunkKey && !this.loadedChunkKeys.has(`${Math.floor(spawnX/16)},${Math.floor(spawnZ/16)}`)) {
      const [cx,cz] = closestChunkKey.split(',').map(Number);
      spawnX = cx*16+8; spawnZ = cz*16+8;
    }
    this.summonPlayer(spawnX, spawnY, spawnZ);
  }

  /**
   * Load and render ONLY a structure in 3D (Structure Preview Mode)
   * Clears world chunks, centers structure at (0, 64, 0), and positions camera
   */
  async loadStructureOnly(blocks, dimensions = [16, 16, 16]) {
    this.clearAllCaches();
    this.hideSelectionBox();
    this.activeWorld = null;
    this.activeWorldId = 'structure_preview';
    const generation = this.meshGeneration;

    const [sizeX, sizeY, sizeZ] = dimensions;
    const halfX = sizeX / 2;
    const halfZ = sizeZ / 2;

    // Shift blocks so center is at X=0, Y=64, Z=0
    const centeredBlocks = blocks.map((b) => ({
      ...b,
      x: b.x - Math.floor(halfX),
      y: 64 + b.y,
      z: b.z - Math.floor(halfZ)
    }));

    this.previewDimensions = dimensions;

    this.previewBlocks=centeredBlocks;
    this.loadedChunkKeys.add('preview_structure');

    // Render as a single pooled preview group
    const job = createChunkMeshJob(centeredBlocks,undefined,this.meshOptions);
    let step;
    do {
      const deadline = performance.now()+6;
      do { step = job.next(); } while (!step.done && performance.now()<deadline);
      if (!step.done) await new Promise(resolve=>setTimeout(resolve,0));
      if (this.activeWorldId !== 'structure_preview' || generation !== this.meshGeneration) { job.return(); return; }
    } while (!step.done);
    for (const mesh of step.value) this.scene.add(mesh);
    this.chunkMeshPool.set('preview_structure',step.value);

    // Position player slightly back and elevated, looking directly at center
    this.recenterStructureView();
  }

  /**
   * Re-center player camera directly facing the structure
   */
  recenterStructureView() {
    const dimensions = this.previewDimensions || [16, 16, 16];
    const [sizeX, sizeY, sizeZ] = dimensions;
    const span = Math.max(sizeX, sizeY, sizeZ, 12);
    const camY = 64 + sizeY / 2;
    const camZ = span * 1.5 + 4;

    this.player.x = 0;
    this.player.y = camY;
    this.player.z = camZ;
    this.player.yaw = 0;
    this.player.pitch = -0.15;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.updateCameraTransform();
  }

  /**
   * Clear all caches when switching worlds or user requests memory flush
   */
  clearAllCaches() {
    this.meshGeneration = (this.meshGeneration || 0)+1;
    this.worker?.close();this.worker=null;this.repository?.close();this.repository=null;
    this.terrainTask=null;this.completedSections?.clear();this.meshErrors?.clear();this.meshBytes=0;
    for (const [key, meshes] of this.chunkMeshPool.entries()) {
      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i];
        disposeChunkMeshes([mesh],this.scene);
      }
    }
    this.chunkMeshPool.clear();
    this.previewBlocks=null;
    this.chunks.clear();
    this.loadedChunkKeys.clear();
    this.chunkLoadQueue = [];
    for (const job of this.meshJobs.values()) job.return();
    this.meshJobs.clear();
    if (this.placedStructureBlockMeshes) {
      for (const mesh of this.placedStructureBlockMeshes.values()) {
        this.scene.remove(mesh);
      }
      this.placedStructureBlockMeshes.clear();
    }
  }

  animate(timestamp) {
    this.animFrameId = requestAnimationFrame(this.animate);
    if (this.isPaused) return;

    // Upload small section meshes; decoding and face construction run in the terrain worker.
    this.processChunkLoadQueue();

    const delta = Math.min(this.clock.getDelta(), 0.1);

    // Calculate Smooth FPS
    this.frameCount++;
    if (timestamp - this.lastFpsUpdate >= 1000) {
      this.currentFps = Math.round((this.frameCount * 1000) / (timestamp - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = timestamp;
    }

    const frameMs=this.previousFrame?timestamp-this.previousFrame:16.7;this.previousFrame=timestamp;
    this.frameTime=this.frameTime?this.frameTime*.95+Math.min(frameMs,250)*.05:frameMs;
    if(timestamp-(this.lastResolutionUpdate||0)>2500&&this.renderer){
      const before=this.resolutionScale;
      if(this.frameTime>24)this.resolutionScale=Math.max(.5,this.resolutionScale-.1);
      else if(this.frameTime<18)this.resolutionScale=Math.min(1,this.resolutionScale+.05);
      if(before!==this.resolutionScale)this.handleResize();this.lastResolutionUpdate=timestamp;
    }
    // Send Telemetry to HUD
    if (this.onTelemetryUpdate && timestamp - this.lastTelemetryUpdate >= 150) {
      this.lastTelemetryUpdate = timestamp;
      this.onTelemetryUpdate({
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        z: Math.round(this.player.z * 10) / 10,
        chunkX: Math.floor(this.player.x / 16),
        chunkZ: Math.floor(this.player.z / 16),
        fps: this.currentFps,
        textureStats:getBlockTextureStats(),
        cachedChunks: this.repository?.raw.entries.size||0,
        meshPoolSize: this.chunkMeshPool.size,
        decodedBytes:this.repository?.sections.bytes||0,rawBytes:this.repository?.raw.bytes||0,meshBytes:this.meshBytes||0,
        pendingSections:this.chunkLoadQueue.length,workerMode:this.worker?.mode||'preview',memoryLimited:!!this.memoryLimited,
        frameMs:this.frameTime||0,terrainMs:this.lastTerrainMs||0,uploadMs:this.lastUploadMs||0,resolutionScale:this.resolutionScale,
        drawCalls:this.renderer?.info.render.calls||0,triangles:this.renderer?.info.render.triangles||0
      });
    }

    // Render Scene with Three.js
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  pause() {
    this.isPaused = true;
  }

  resume() {
    this.isPaused = false;
    this.previousFrame=0;this.frameTime=0;this.lastFpsUpdate=performance.now();this.frameCount=0;
    this.clock.getDelta(); // reset delta to prevent huge jump
  }

  destroy() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    if (this.handleOrientationChange) {
      window.removeEventListener('orientationchange', this.handleOrientationChange);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.clearAllCaches();

    if (this.sharedBoxGeometry) {
      this.sharedBoxGeometry.dispose();
    }

    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
