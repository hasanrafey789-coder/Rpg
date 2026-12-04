import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { soundEngine } from './audio';
import {
  addPartyEnergy,
  ANEMOCULUS_SEEDS,
  applyDamageToActiveMember,
  BOSS_ALTAR_POS,
  computeDamage,
  createInitialParty,
  groundHeightAt,
  healParty,
  PLAYER_SPAWN,
  resolveElementalReaction,
  SANCTUARY_POS,
  SHRINE_SEEDS,
  stepPartyCooldowns,
  stepStamina,
  switchPartySlot,
  WATER_LEVEL,
  WIND_CURRENT_SEEDS,
  WORLD_RADIUS,
} from './mechanics';
import {
  buildEnemyRig,
  buildHeroRig,
  buildSanctuaryMonument,
  buildShrineMonument,
  buildTreasureChest,
  ELEMENT_COLORS,
  type EnemyModelRig,
  type HeroModelRig,
} from './models';
import { createWorldTextures, type WorldTextures } from './textures';
import type {
  CharacterState,
  ElementType,
  EnemyArchetype,
  FloatingPopup,
  GamePhase,
  HudSnapshot,
  MinimapEntity,
} from './types';

// Pre-allocated scratch math helpers (Zero-GC render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _color = new THREE.Color();

interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  name: string;
  baseElement: ElementType | null;
  aura: ElementType | null;
  auraTimer: number;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  radius: number;
  atkDamage: number;
  shrineId?: string;
  isBoss: boolean;
  rig: EnemyModelRig;
  telegraphMesh: THREE.Mesh;
  aimLine?: THREE.Line;
  aiState: 'idle' | 'chase' | 'windup' | 'recover' | 'ko';
  aiTimer: number;
  attackCooldown: number;
  hitFlashTimer: number;
  koTimer: number;
  squashY: number;
}

interface ProjectileEntity {
  active: boolean;
  fromPlayer: boolean;
  element: ElementType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  radius: number;
  life: number;
  mesh: THREE.Mesh;
}

interface HazardZone {
  active: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  timer: number;
  duration: number;
  damage: number;
  mesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
  gravity: number;
  homingToPlayer: boolean;
  energyValue: number;
}

interface ShrineRuntime {
  id: string;
  name: string;
  element: ElementType;
  x: number;
  y: number;
  z: number;
  purified: boolean;
  progress: number;
  group: THREE.Group;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
}

interface AnemoculusRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  group: THREE.Group;
}

interface ChestRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  shrineId: string;
  unlocked: boolean;
  opened: boolean;
  group: THREE.Group;
  lid: THREE.Group;
  gem: THREE.Mesh;
}

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPopupsUpdate: (popups: FloatingPopup[]) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

const BEST_SCORE_KEY = 'aetherwind_best_score_v1';

export class AetherwindEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: WorldTextures;
  private isSoftwareGl = false;

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsedTotal = 0;
  private hudEmitTimer = 0;
  private popupEmitTimer = 0;

  // Game phase & run stats
  private phase: GamePhase = 'title';
  private victory = false;
  private runTime = 0;
  private score = 0;
  private bestScore = 0;
  private enemiesDefeated = 0;
  private reactionsTriggered = 0;
  private damageTaken = 0;
  private hitstopTimer = 0;
  private defeatDelayTimer = 0;

  // Camera state
  private camYaw = 0;
  private camPitch = 0.34;
  private camDist = 7.4;
  private camTarget = new THREE.Vector3();
  private camPosCurrent = new THREE.Vector3();
  private camTrauma = 0;
  private isDraggingCam = false;
  private dragDistAccum = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Player state
  private party: CharacterState[] = createInitialParty();
  private activeSlot: 1 | 2 | 3 = 1;
  private heroRigs: Record<number, HeroModelRig> = {};
  private heroGroup = new THREE.Group();
  private playerX = PLAYER_SPAWN.x;
  private playerY = groundHeightAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z);
  private playerZ = PLAYER_SPAWN.z;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerYaw = Math.PI; // Facing North toward Sanctuary
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private attackBufferTimer = 0;
  private isGliding = false;
  private isSprinting = false;
  private stamina = 100;
  private readonly maxStamina = 100;
  private staminaRegenDelay = 0;
  private staminaExhausted = false;
  private invulnTimer = 0;
  private dashTimer = 0;
  private attackTimer = 0;
  private attackCombo = 0;
  private walkDistance = 0;
  private playerSquashY = 1;
  private playerHitFlash = 0;

  // World & entities
  private waterMesh!: THREE.Mesh;
  private sanctuaryGroup!: THREE.Group;
  private windCurrentMeshes: THREE.Group[] = [];
  private worldTimeUniform = { value: 0 };
  private ambientMotes!: THREE.Points;
  private ambientMoteBase!: Float32Array;
  private moteTexture: THREE.Texture | null = null;
  private shrines: ShrineRuntime[] = [];
  private anemoculi: AnemoculusRuntime[] = [];
  private chests: ChestRuntime[] = [];
  private enemies: EnemyEntity[] = [];
  private nextEnemyId = 1;
  private projectiles: ProjectileEntity[] = [];
  private hazards: HazardZone[] = [];
  private slashArcMesh!: THREE.Mesh;
  private slashArcTimer = 0;

  // Pooled particles
  private readonly MAX_PARTICLES = 220;
  private particles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;

  // Popups projected from 3D world
  private popups: (FloatingPopup & { wx: number; wy: number; wz: number })[] = [];
  private nextPopupId = 1;

  // Input state
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();
  private joyMoveX = 0;
  private joyMoveY = 0;
  private resizeObserver: ResizeObserver | null = null;
  private viewportW = 1280;
  private viewportH = 720;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, autoStart = false) {
    this.container = container;
    this.callbacks = callbacks;

    try {
      const saved = localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = parseInt(saved, 10) || 0;
    } catch {
      // ignore storage failure
    }

    this.initRendererAndScene();
    this.buildEnvironment();
    this.buildPlayerHeroes();
    this.initParticlePool();
    this.initProjectilesAndHazards();
    this.resetWorldEntities();
    this.bindEvents();

    if (autoStart) {
      this.startGame(true);
    } else {
      this.setPhase('title');
    }

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = this.container.getBoundingClientRect();
    this.viewportW = Math.max(320, rect.width || window.innerWidth);
    this.viewportH = Math.max(240, rect.height || window.innerHeight);
    this.renderer.setSize(this.viewportW, this.viewportH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xa9cde6, 0.0042);

    this.camera = new THREE.PerspectiveCamera(
      56,
      this.viewportW / this.viewportH,
      0.2,
      280
    );

    // Studio Environment Reflection (balanced so shadows keep warm-cool depth)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // Late-Afternoon Golden-Hour Sky (Cerulean zenith to warm sunlit horizon)
    const sky = new Sky();
    sky.scale.setScalar(450);
    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity'].value = 6.2;
    skyUniforms['rayleigh'].value = 1.45;
    skyUniforms['mieCoefficient'].value = 0.0032;
    skyUniforms['mieDirectionalG'].value = 0.76;
    const sunPos = new THREE.Vector3().setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(73),
      THREE.MathUtils.degToRad(118)
    );
    skyUniforms['sunPosition'].value.copy(sunPos);
    this.scene.add(sky);

    // Sculpted Golden-Hour Sun Key + Deep Sky/Meadow Fill + Cool Rim Separation
    const sunLight = new THREE.DirectionalLight(0xffe0ac, 2.35);
    sunLight.position.set(52, 26, 42);
    sunLight.castShadow = !this.isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 160;
    const d = 54;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.025;
    this.scene.add(sunLight);

    const hemi = new THREE.HemisphereLight(0x70b2ea, 0x263f2a, 0.46);
    this.scene.add(hemi);

    const rimLight = new THREE.DirectionalLight(0x7cc4ff, 0.48);
    rimLight.position.set(-42, 24, -44);
    this.scene.add(rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createWorldTextures(maxAniso);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildEnvironment(): void {
    // Deterministic seeded PRNG for consistent procedural vegetation layout
    let seed = 42197;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // 1. Continuous Open-World Terrain Mesh (190m x 190m)
    const size = 190;
    const segs = 88;
    const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = groundHeightAt(x, z);
      posAttr.setY(i, y);

      const distCenter = Math.hypot(x, z);
      const distPath = Math.abs(x);
      // Richer natural terrain tinting: rocky slate rim, sandy shores, sunlit grass, warm path
      if (distCenter > 55) {
        _color.setHex(0x626772);
      } else if (y < WATER_LEVEL + 0.35) {
        _color.setHex(0xcab889);
      } else if (distPath < 3.8 && z > 13 && z < 36) {
        _color.setHex(0xd8c8a2);
      } else if (y > 2.2) {
        _color.setHex(0x8fb862);
      } else {
        _color.setHex(0xf3f7ec);
      }
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.textures.grassColor,
      bumpMap: this.textures.grassBump,
      bumpScale: 0.06,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // 2. Animated Shimmering Turquoise Lake in Western Basin
    const waterGeo = new THREE.RingGeometry(0.01, 13.8, 40, 12);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x22afc7,
      emissive: 0x0a3d4d,
      emissiveIntensity: 0.32,
      roughness: 0.09,
      metalness: 0.14,
      clearcoat: 0.95,
      transparent: true,
      opacity: 0.86,
    });
    waterMat.customProgramCacheKey = () => 'aether-water-ripples-v2';
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.worldTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          varying vec2 vWaterUv;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wave = sin(transformed.x * 1.15 + uTime * 1.65) * 0.035 + cos(transformed.z * 1.4 - uTime * 1.25) * 0.03;
          transformed.y += wave;
          vWaterUv = transformed.xz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          varying vec2 vWaterUv;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float warp = sin(vWaterUv.y * 0.55 + uTime * 1.15) * 1.35 + cos(vWaterUv.x * 0.4 - uTime * 0.85) * 0.9;
          float band = sin(vWaterUv.x * 0.95 + vWaterUv.y * 0.65 + warp + uTime * 1.65);
          float shimmer = smoothstep(0.45, 0.98, band) * 0.45;
          float shoreDist = length(vWaterUv);
          float shoreFoam = smoothstep(12.3, 13.7, shoreDist) * (0.55 + 0.45 * sin(uTime * 2.1 + shoreDist * 2.4 + warp * 0.5));
          totalEmissiveRadiance += vec3(0.08, 0.25, 0.30) * shimmer + vec3(0.42, 0.66, 0.72) * shoreFoam * 0.38;`
        );
    };
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.set(-18, WATER_LEVEL, 16);
    this.scene.add(this.waterMesh);

    // 3. Sanctuary of the Four Winds Statue (tall hero landmark)
    this.sanctuaryGroup = buildSanctuaryMonument(
      this.textures.stoneColor,
      this.textures.stoneBump
    );
    this.sanctuaryGroup.position.set(
      SANCTUARY_POS.x,
      groundHeightAt(SANCTUARY_POS.x, SANCTUARY_POS.z) - 0.15,
      SANCTUARY_POS.z
    );
    this.scene.add(this.sanctuaryGroup);

    // 4. North Boss Altar Stone Dais & Carved Stone Promenade Slabs
    const daisMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneColor,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.05,
      color: 0xebe3d2,
      roughness: 0.82,
      metalness: 0.08,
    });
    const bossDais = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 11.5, 0.65, 12), daisMat);
    bossDais.position.set(
      BOSS_ALTAR_POS.x,
      groundHeightAt(BOSS_ALTAR_POS.x, BOSS_ALTAR_POS.z) - 0.15,
      BOSS_ALTAR_POS.z
    );
    bossDais.receiveShadow = true;
    this.scene.add(bossDais);

    const slabGeo = new THREE.BoxGeometry(3.4, 0.22, 1.85);
    const slabPositions = [30.2, 27.8, 25.4, 23.0, 20.6];
    for (const sz of slabPositions) {
      const sy = groundHeightAt(0, sz) + 0.07;
      const slope = (groundHeightAt(0, sz + 0.8) - groundHeightAt(0, sz - 0.8)) / 1.6;
      const slab = new THREE.Mesh(slabGeo, daisMat);
      slab.position.set(0, sy, sz);
      slab.rotation.x = -Math.atan(slope);
      slab.receiveShadow = true;
      this.scene.add(slab);
    }

    // Glowing Mondstadt Stone & Bronze Lantern Posts flanking Promenade
    const lanternBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc59b49,
      roughness: 0.3,
      metalness: 0.82,
    });
    const lanternCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffe299,
      emissive: 0xffa73b,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const lanternCoords: [number, number][] = [
      [-3.3, 28.4],
      [3.3, 28.4],
      [-3.5, 22.0],
      [3.5, 22.0],
    ];
    for (let i = 0; i < lanternCoords.length; i++) {
      const [lx, lz] = lanternCoords[i];
      const ly = groundHeightAt(lx, lz) - 0.05;
      const lanternGroup = new THREE.Group();
      lanternGroup.position.set(lx, ly, lz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.45, 6), daisMat);
      base.position.y = 0.22;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.15, 6), lanternBronzeMat);
      pole.position.y = 1.45;
      pole.castShadow = !this.isSoftwareGl;
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.42, 6), lanternCoreMat);
      housing.position.y = 2.65;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.32, 6), lanternBronzeMat);
      cap.position.y = 2.98;
      cap.castShadow = !this.isSoftwareGl;
      lanternGroup.add(base, pole, housing, cap);
      this.scene.add(lanternGroup);
    }
    // 2 warm atmospheric point lights (within 4-6 scene light budget)
    const promLightA = new THREE.PointLight(0xffb14d, 3.8, 15, 1.6);
    promLightA.position.set(-3.3, groundHeightAt(-3.3, 22.0) + 2.6, 22.0);
    const promLightB = new THREE.PointLight(0xffb14d, 3.8, 15, 1.6);
    promLightB.position.set(3.3, groundHeightAt(3.3, 28.4) + 2.6, 28.4);
    this.scene.add(promLightA, promLightB);

    // 5. Instanced 3-Tier Organic Stylized Mondstadt Trees
    const treePositions: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2 + (i % 3) * 0.12;
      const dist = 34 + (i % 5) * 7.5;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      if (Math.hypot(tx + 18, tz - 16) < 13) continue;
      if (Math.hypot(tx - BOSS_ALTAR_POS.x, tz - BOSS_ALTAR_POS.z) < 13) continue;
      if (Math.abs(tx) < 6 && tz > 10 && tz < 38) continue;
      if (SHRINE_SEEDS.some((s) => Math.hypot(tx - s.x, tz - s.z) < 7.5)) continue;
      treePositions.push({ x: tx, z: tz, s: 0.85 + (i % 4) * 0.15 });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.4, 3.2, 8);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x593b26,
      roughness: 0.92,
      metalness: 0.02,
    });
    const canopyLowerGeo = new THREE.DodecahedronGeometry(2.05, 1);
    canopyLowerGeo.scale(1.15, 0.78, 1.15);
    canopyLowerGeo.translate(0, 3.35, 0);

    const canopyMidGeo = new THREE.DodecahedronGeometry(1.55, 1);
    canopyMidGeo.scale(1.1, 0.82, 1.05);
    canopyMidGeo.translate(0.32, 4.55, -0.18);

    const canopyTopGeo = new THREE.ConeGeometry(1.35, 2.1, 8);
    canopyTopGeo.translate(-0.18, 5.55, 0.14);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const canopiesLower = new THREE.InstancedMesh(canopyLowerGeo, canopyMat, treePositions.length);
    const canopiesMid = new THREE.InstancedMesh(canopyMidGeo, canopyMat, treePositions.length);
    const canopiesTop = new THREE.InstancedMesh(canopyTopGeo, canopyMat, treePositions.length);
    trunks.castShadow = !this.isSoftwareGl;
    canopiesLower.castShadow = !this.isSoftwareGl;
    canopiesMid.castShadow = !this.isSoftwareGl;
    canopiesTop.castShadow = !this.isSoftwareGl;
    canopiesLower.receiveShadow = true;
    canopiesMid.receiveShadow = true;

    const treePalette = [0x3c7d41, 0x4b8e46, 0x31693a, 0x5c9c47, 0x6ba649];
    treePositions.forEach((tp, idx) => {
      const y = groundHeightAt(tp.x, tp.z) - 0.15;
      _v1.set(tp.x, y, tp.z);
      _quat.setFromAxisAngle(_v2.set(0, 1, 0), idx * 1.15);
      _scaleVec.set(tp.s, tp.s, tp.s);
      _mat4.compose(_v1, _quat, _scaleVec);
      trunks.setMatrixAt(idx, _mat4);
      canopiesLower.setMatrixAt(idx, _mat4);
      canopiesMid.setMatrixAt(idx, _mat4);
      canopiesTop.setMatrixAt(idx, _mat4);

      _color.setHex(treePalette[idx % treePalette.length]);
      canopiesLower.setColorAt(idx, _color);
      _color.offsetHSL(0.01, 0.02, 0.045);
      canopiesMid.setColorAt(idx, _color);
      _color.offsetHSL(0.01, 0.01, 0.04);
      canopiesTop.setColorAt(idx, _color);
    });
    trunks.computeBoundingSphere();
    canopiesLower.computeBoundingSphere();
    canopiesMid.computeBoundingSphere();
    canopiesTop.computeBoundingSphere();
    this.scene.add(trunks, canopiesLower, canopiesMid, canopiesTop);

    // 5b. Wind-Swaying Instanced Meadow Grass Tufts & Wildflowers
    const buildGrassTuftGeo = (): THREE.BufferGeometry => {
      const positions: number[] = [];
      const normals: number[] = [];
      const bladeCount = 3;
      for (let b = 0; b < bladeCount; b++) {
        const ang = (b / bladeCount) * Math.PI * 2 + 0.35;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        const px = -dz;
        const pz = dx;
        const w0 = 0.09;
        const w1 = 0.045;
        const h1 = 0.34;
        const h2 = 0.68;
        const lean = 0.12;
        const ox = dx * 0.08;
        const oz = dz * 0.08;

        const p0x = ox - px * w0;
        const p0z = oz - pz * w0;
        const p1x = ox + px * w0;
        const p1z = oz + pz * w0;
        const p2x = ox + dx * lean * 0.4 - px * w1;
        const p2z = oz + dz * lean * 0.4 - pz * w1;
        const p3x = ox + dx * lean * 0.4 + px * w1;
        const p3z = oz + dz * lean * 0.4 + pz * w1;
        const tipX = ox + dx * lean;
        const tipZ = oz + dz * lean;

        // Lower quad (2 triangles) + upper tip triangle
        positions.push(
          p0x, 0, p0z, p1x, 0, p1z, p3x, h1, p3z,
          p0x, 0, p0z, p3x, h1, p3z, p2x, h1, p2z,
          p2x, h1, p2z, p3x, h1, p3z, tipX, h2, tipZ
        );
        for (let k = 0; k < 9; k++) {
          normals.push(0, 1, 0);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      return geo;
    };

    const grassTuftGeo = buildGrassTuftGeo();
    const windMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    windMat.customProgramCacheKey = () => 'aether-wind-grass-v1';
    windMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.worldTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float wx = instanceMatrix[3][0];
            float wz = instanceMatrix[3][2];
          #else
            float wx = 0.0;
            float wz = 0.0;
          #endif
          float sway = sin(uTime * 2.15 + wx * 0.42 + wz * 0.36) * 0.22 + cos(uTime * 3.6 + wx * 0.85) * 0.07;
          float hWeight = clamp(position.y, 0.0, 1.0);
          transformed.x += sway * hWeight * hWeight;
          transformed.z += sway * 0.55 * hWeight * hWeight;`
        );
    };

    const grassTransforms: { x: number; y: number; z: number; rot: number; scale: number }[] = [];
    const flowerTransforms: { x: number; y: number; z: number; rot: number; scale: number }[] = [];
    for (let i = 0; i < 1650 && grassTransforms.length < 1050; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 3.5 + Math.sqrt(rand()) * 47;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      const gy = groundHeightAt(gx, gz);
      if (gy < WATER_LEVEL + 0.45) continue;
      if (Math.abs(gx) < 4.5 && gz > 10 && gz < 36) continue;
      if (Math.hypot(gx - SANCTUARY_POS.x, gz - SANCTUARY_POS.z) < 7.0) continue;
      if (Math.hypot(gx - BOSS_ALTAR_POS.x, gz - BOSS_ALTAR_POS.z) < 11.8) continue;
      if (SHRINE_SEEDS.some((s) => Math.hypot(gx - s.x, gz - s.z) < 4.4)) continue;
      const item = {
        x: gx,
        y: gy - 0.04,
        z: gz,
        rot: rand() * Math.PI * 2,
        scale: 0.78 + rand() * 0.58,
      };
      grassTransforms.push(item);
      if (flowerTransforms.length < 185 && i % 5 === 0) {
        flowerTransforms.push({
          x: gx + (rand() - 0.5) * 0.35,
          y: gy + 0.22,
          z: gz + (rand() - 0.5) * 0.35,
          rot: rand() * Math.PI * 2,
          scale: 0.8 + rand() * 0.45,
        });
      }
    }

    const grassMesh = new THREE.InstancedMesh(grassTuftGeo, windMat, grassTransforms.length);
    grassMesh.receiveShadow = true;
    const grassColors = [0x5da449, 0x4b8f3e, 0x76b14e, 0x8bc056];
    grassTransforms.forEach((gt, idx) => {
      _v1.set(gt.x, gt.y, gt.z);
      _quat.setFromAxisAngle(_v2.set(0, 1, 0), gt.rot);
      _scaleVec.set(gt.scale, gt.scale * (0.85 + (idx % 3) * 0.14), gt.scale);
      _mat4.compose(_v1, _quat, _scaleVec);
      grassMesh.setMatrixAt(idx, _mat4);
      _color.setHex(grassColors[idx % grassColors.length]);
      grassMesh.setColorAt(idx, _color);
    });
    grassMesh.computeBoundingSphere();
    this.scene.add(grassMesh);

    const flowerGeo = new THREE.OctahedronGeometry(0.11, 0);
    flowerGeo.scale(1.25, 0.5, 1.25);
    const flowersMesh = new THREE.InstancedMesh(flowerGeo, windMat, flowerTransforms.length);
    const flowerColors = [0xf7cf52, 0x74d4ff, 0xff8d6b, 0xfff3d4];
    flowerTransforms.forEach((ft, idx) => {
      _v1.set(ft.x, ft.y, ft.z);
      _quat.setFromAxisAngle(_v2.set(0, 1, 0), ft.rot);
      _scaleVec.setScalar(ft.scale);
      _mat4.compose(_v1, _quat, _scaleVec);
      flowersMesh.setMatrixAt(idx, _mat4);
      _color.setHex(flowerColors[idx % flowerColors.length]);
      flowersMesh.setColorAt(idx, _color);
    });
    flowersMesh.computeBoundingSphere();
    this.scene.add(flowersMesh);

    // 6. Instanced Valley Rocks & Ruin Pillars
    const rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.05,
    });
    const rockCount = 46;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + 0.3;
      const dist = 48 + (i % 4) * 5.2;
      const rx = Math.cos(angle) * dist;
      const rz = Math.sin(angle) * dist;
      const ry = groundHeightAt(rx, rz);
      _v1.set(rx, ry + 0.35, rz);
      _quat.setFromEuler(new THREE.Euler(i * 0.4, i * 0.9, i * 0.2));
      const sc = 0.9 + (i % 5) * 0.35;
      _scaleVec.set(sc * 1.3, sc * 0.85, sc * 1.1);
      _mat4.compose(_v1, _quat, _scaleVec);
      rocks.setMatrixAt(i, _mat4);
      _color.setHex(i % 2 === 0 ? 0x767c85 : 0x656c73);
      rocks.setColorAt(i, _color);
    }
    rocks.computeBoundingSphere();
    this.scene.add(rocks);

    // 7. Ancient Ruin Pillars framing Sanctuary promenade & Boss Altar
    const pillarGeo = new THREE.CylinderGeometry(0.45, 0.55, 4.6, 8);
    pillarGeo.translate(0, 2.3, 0);
    const pillarCoords = [
      [-6.5, 22],
      [6.5, 22],
      [-7.5, 11],
      [7.5, 11],
      [-6, -44],
      [14, -44],
    ];
    for (const [px, pz] of pillarCoords) {
      const py = groundHeightAt(px, pz) - 0.1;
      const p = new THREE.Mesh(pillarGeo, daisMat);
      p.position.set(px, py, pz);
      p.castShadow = !this.isSoftwareGl;
      p.receiveShadow = true;
      this.scene.add(p);
    }

    // 8. Wind Current Updrafts (Glowing vertical Anemo rings!)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x5cf5cb,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const wc of WIND_CURRENT_SEEDS) {
      const wcGroup = new THREE.Group();
      const baseY = groundHeightAt(wc.x, wc.z);
      wcGroup.position.set(wc.x, baseY, wc.z);
      for (let r = 0; r < 4; r++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(wc.radius * (0.75 - r * 0.08), 0.07, 6, 24),
          ringMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.8 + r * 2.2;
        wcGroup.add(ring);
      }
      this.scene.add(wcGroup);
      this.windCurrentMeshes.push(wcGroup);
    }

    // 8b. Drifting Golden Sun / Anemo Wind Motes
    const moteCount = 96;
    const motePositions = new Float32Array(moteCount * 3);
    this.ambientMoteBase = new Float32Array(moteCount * 4);
    for (let i = 0; i < moteCount; i++) {
      const mx = (rand() - 0.5) * 86;
      const mz = (rand() - 0.5) * 86;
      const my = groundHeightAt(mx, mz) + 1.0 + rand() * 6.5;
      motePositions[i * 3] = mx;
      motePositions[i * 3 + 1] = my;
      motePositions[i * 3 + 2] = mz;
      this.ambientMoteBase[i * 4] = mx;
      this.ambientMoteBase[i * 4 + 1] = my;
      this.ambientMoteBase[i * 4 + 2] = mz;
      this.ambientMoteBase[i * 4 + 3] = rand() * Math.PI * 2;
    }
    const moteCanvas = document.createElement('canvas');
    moteCanvas.width = 32;
    moteCanvas.height = 32;
    const mCtx = moteCanvas.getContext('2d');
    if (mCtx) {
      const grad = mCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255, 248, 214, 1)');
      grad.addColorStop(0.45, 'rgba(255, 232, 168, 0.7)');
      grad.addColorStop(1, 'rgba(255, 232, 168, 0)');
      mCtx.fillStyle = grad;
      mCtx.fillRect(0, 0, 32, 32);
    }
    this.moteTexture = new THREE.CanvasTexture(moteCanvas);
    this.moteTexture.colorSpace = THREE.SRGBColorSpace;
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.42,
      map: this.moteTexture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientMotes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.ambientMotes);

    // 9. Slash Arc VFX mesh attached in world space on melee swings (oriented forward along +Z)
    const arcGeo = new THREE.RingGeometry(1.3, 2.25, 22, 1, -Math.PI * 0.44, Math.PI * 0.88);
    arcGeo.rotateX(-Math.PI / 2);
    arcGeo.rotateY(-Math.PI / 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0x62f5cd,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.slashArcMesh = new THREE.Mesh(arcGeo, arcMat);
    this.slashArcMesh.visible = false;
    this.scene.add(this.slashArcMesh);
  }

  private buildPlayerHeroes(): void {
    this.scene.add(this.heroGroup);
    for (const char of this.party) {
      const rig = buildHeroRig(
        char.config.id,
        char.config.element,
        this.textures.contactShadow
      );
      rig.root.visible = char.config.slot === this.activeSlot;
      this.heroGroup.add(rig.root);
      this.heroRigs[char.config.slot] = rig;
    }
  }

  private initParticlePool(): void {
    const geo = new THREE.OctahedronGeometry(0.16, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, this.MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0xffffff),
        gravity: 0,
        homingToPlayer: false,
        energyValue: 0,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);
  }

  private initProjectilesAndHazards(): void {
    const projGeo = new THREE.SphereGeometry(0.24, 10, 8);
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(
        projGeo,
        new THREE.MeshBasicMaterial({ color: 0x63d2ff })
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        fromPlayer: true,
        element: 'cryo',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        damage: 0,
        radius: 0.4,
        life: 0,
        mesh,
      });
    }

    for (let i = 0; i < 8; i++) {
      const fillGeo = new THREE.CircleGeometry(1, 24);
      fillGeo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(
        fillGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff4c38,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        })
      );
      const ringGeo = new THREE.RingGeometry(0.92, 1.0, 28);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff8a65,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      mesh.visible = false;
      ringMesh.visible = false;
      this.scene.add(mesh, ringMesh);
      this.hazards.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        radius: 2.5,
        timer: 0,
        duration: 0.8,
        damage: 140,
        mesh,
        ringMesh,
      });
    }
  }

  private clearWorldDynamicObjects(): void {
    for (const s of this.shrines) this.scene.remove(s.group);
    for (const a of this.anemoculi) this.scene.remove(a.group);
    for (const c of this.chests) this.scene.remove(c.group);
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
      this.scene.remove(e.telegraphMesh);
      if (e.aimLine) this.scene.remove(e.aimLine);
    }
    this.shrines = [];
    this.anemoculi = [];
    this.chests = [];
    this.enemies = [];
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const h of this.hazards) {
      h.active = false;
      h.mesh.visible = false;
      h.ringMesh.visible = false;
    }
    this.popups = [];
  }

  private resetWorldEntities(): void {
    this.clearWorldDynamicObjects();

    this.party = createInitialParty();
    this.activeSlot = 1;
    this.updateVisibleHeroRig();

    this.playerX = PLAYER_SPAWN.x;
    this.playerZ = PLAYER_SPAWN.z;
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.camPitch = 0.22;
    this.camDist = 8.2;
    this.stamina = this.maxStamina;
    this.isGliding = false;
    this.isSprinting = false;
    this.invulnTimer = 0;
    this.dashTimer = 0;
    this.attackTimer = 0;
    this.hitstopTimer = 0;
    this.defeatDelayTimer = 0;
    this.runTime = 0;
    this.score = 0;
    this.enemiesDefeated = 0;
    this.reactionsTriggered = 0;
    this.damageTaken = 0;
    this.victory = false;

    // 1. Build 3 Elemental Totem Shrines & Guardian Camps
    for (const seed of SHRINE_SEEDS) {
      const { group, crystal, ring } = buildShrineMonument(
        seed.element,
        this.textures.stoneColor
      );
      const y = groundHeightAt(seed.x, seed.z) - 0.1;
      group.position.set(seed.x, y, seed.z);
      this.scene.add(group);
      this.shrines.push({
        id: seed.id,
        name: seed.name,
        element: seed.element,
        x: seed.x,
        y,
        z: seed.z,
        purified: false,
        progress: 0,
        group,
        crystal,
        ring,
      });

      // Spawn a Treasure Chest near each shrine
      const cx = seed.x + (seed.x < 0 ? -4.5 : 4.5);
      const cz = seed.z - 3.5;
      const cy = groundHeightAt(cx, cz) - 0.05;
      const chestModel = buildTreasureChest();
      chestModel.group.position.set(cx, cy, cz);
      chestModel.group.lookAt(seed.x, cy, seed.z);
      this.scene.add(chestModel.group);
      this.chests.push({
        id: `chest_${seed.id}`,
        x: cx,
        y: cy,
        z: cz,
        shrineId: seed.id,
        unlocked: false,
        opened: false,
        group: chestModel.group,
        lid: chestModel.lid,
        gem: chestModel.gem,
      });

      // Spawn Shrine Camp Guardians
      if (seed.element === 'anemo') {
        this.spawnEnemy('slime_cryo', seed.x - 4, seed.z + 4, seed.id);
        this.spawnEnemy('hilichurl_melee', seed.x + 4, seed.z + 3, seed.id);
        this.spawnEnemy('hilichurl_archer', seed.x - 2, seed.z - 5, seed.id);
      } else if (seed.element === 'pyro') {
        this.spawnEnemy('slime_pyro', seed.x - 4, seed.z + 4, seed.id);
        this.spawnEnemy('hilichurl_melee', seed.x + 3, seed.z + 4, seed.id);
        this.spawnEnemy('hilichurl_archer', seed.x + 4, seed.z - 4, seed.id);
      } else {
        this.spawnEnemy('slime_cryo', seed.x - 4, seed.z + 3, seed.id);
        this.spawnEnemy('slime_pyro', seed.x + 4, seed.z + 3, seed.id);
        this.spawnEnemy('hilichurl_melee', seed.x, seed.z + 6, seed.id);
      }
    }

    // 2. Spawn 1 welcoming starter slime patrol along the central path (never blocking spawn!)
    this.spawnEnemy('slime_pyro', -7, 4);
    this.spawnEnemy('slime_cryo', 7, 3);

    // 3. Spawn Ruin Sentinel Boss at North Sky Altar
    this.spawnEnemy('ruin_sentinel', BOSS_ALTAR_POS.x, BOSS_ALTAR_POS.z);

    // 4. Spawn 4 Floating Anemoculus Crystals
    const oculusMat = new THREE.MeshStandardMaterial({
      color: 0x5efce0,
      emissive: 0x38d9a9,
      emissiveIntensity: 1.8,
      roughness: 0.1,
      metalness: 0.2,
    });
    const oculusRingMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf76,
      roughness: 0.25,
      metalness: 0.85,
    });
    for (const seed of ANEMOCULUS_SEEDS) {
      const g = new THREE.Group();
      const y = groundHeightAt(seed.x, seed.z) + seed.heightOffset;
      g.position.set(seed.x, y, seed.z);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), oculusMat);
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.04, 6, 18), oculusRingMat);
      g.add(core, r1);
      this.scene.add(g);
      this.anemoculi.push({
        id: seed.id,
        x: seed.x,
        y,
        z: seed.z,
        collected: false,
        group: g,
      });
    }

    this.camTarget.set(this.playerX, this.playerY + 1.35, this.playerZ);
    this.camPosCurrent.set(this.playerX, this.playerY + 4.2, this.playerZ + 7.5);
    this.emitHud();
  }

  private spawnEnemy(
    archetype: EnemyArchetype,
    x: number,
    z: number,
    shrineId?: string
  ): void {
    const baseElement: ElementType | null =
      archetype === 'slime_pyro'
        ? 'pyro'
        : archetype === 'slime_cryo'
        ? 'cryo'
        : archetype === 'slime_anemo'
        ? 'anemo'
        : null;
    const isBoss = archetype === 'ruin_sentinel';
    const maxHp = isBoss
      ? 2400
      : archetype === 'hilichurl_melee'
      ? 420
      : archetype === 'hilichurl_archer'
      ? 320
      : 280;
    const name = isBoss
      ? 'Ruin Sentinel'
      : archetype === 'hilichurl_melee'
      ? 'Hilichurl Fighter'
      : archetype === 'hilichurl_archer'
      ? 'Pyro Shooter'
      : archetype === 'slime_pyro'
      ? 'Pyro Slime'
      : archetype === 'slime_cryo'
      ? 'Cryo Slime'
      : 'Anemo Slime';

    const rig = buildEnemyRig(archetype, baseElement, this.textures.contactShadow);
    const y = groundHeightAt(x, z);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    const teleRadius = isBoss ? 4.4 : 1.7;
    const teleGeo = new THREE.RingGeometry(teleRadius * 0.72, teleRadius, 28);
    teleGeo.rotateX(-Math.PI / 2);
    const telegraphMesh = new THREE.Mesh(
      teleGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff4b3a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    telegraphMesh.visible = false;
    this.scene.add(telegraphMesh);

    let aimLine: THREE.Line | undefined;
    if (archetype === 'hilichurl_archer') {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 1.2, 0),
        new THREE.Vector3(0, 1.2, 10),
      ]);
      aimLine = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0xff6b4a, transparent: true, opacity: 0.85 })
      );
      aimLine.visible = false;
      this.scene.add(aimLine);
    }

    this.enemies.push({
      id: this.nextEnemyId++,
      archetype,
      name,
      baseElement,
      aura: baseElement,
      auraTimer: baseElement ? 999 : 0,
      hp: maxHp,
      maxHp,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      homeX: x,
      homeZ: z,
      radius: isBoss ? 1.75 : 0.65,
      atkDamage: isBoss ? 190 : archetype === 'hilichurl_melee' ? 115 : 85,
      shrineId,
      isBoss,
      rig,
      telegraphMesh,
      aimLine,
      aiState: 'idle',
      aiTimer: 0,
      attackCooldown: 1.0 + Math.random() * 1.2,
      hitFlashTimer: 0,
      koTimer: 0,
      squashY: 1,
    });
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    this.viewportW = Math.max(320, rect.width || window.innerWidth);
    this.viewportH = Math.max(240, rect.height || window.innerHeight);
    this.camera.aspect = this.viewportW / this.viewportH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.viewportW, this.viewportH);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (!this.keysHeld.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysHeld.add(code);

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase !== 'playing') return;

    if (code === 'Space') {
      e.preventDefault();
      this.jumpBufferTimer = 0.13;
      if (!this.grounded && this.playerVy < 1.8 && !this.staminaExhausted) {
        this.isGliding = !this.isGliding;
        if (this.isGliding) {
          soundEngine.playGliderOpen();
        }
      }
    } else if (code === 'Digit1') {
      this.trySwitchSlot(1);
    } else if (code === 'Digit2') {
      this.trySwitchSlot(2);
    } else if (code === 'Digit3') {
      this.trySwitchSlot(3);
    } else if (code === 'KeyJ') {
      this.attackBufferTimer = 0.13;
    } else if (code === 'KeyE') {
      this.tryCastSkill();
    } else if (code === 'KeyQ') {
      this.tryCastBurst();
    } else if (code === 'KeyF') {
      this.tryInteract();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      if (!this.staminaExhausted && this.stamina > 12 && this.dashTimer <= 0) {
        this.dashTimer = 0.22;
        this.invulnTimer = 0.25;
        this.stamina = Math.max(0, this.stamina - 14);
        this.staminaRegenDelay = 0.65;
        this.spawnBurstParticles(
          this.playerX,
          this.playerY + 0.8,
          this.playerZ,
          ELEMENT_COLORS[this.getActiveMember().config.element],
          8,
          3.2
        );
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
    // Variable jump cut when releasing Space early while ascending
    if (e.code === 'Space' && this.playerVy > 2.2 && !this.isGliding) {
      this.playerVy *= 0.52;
    }
  };

  private onBlur = (): void => {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.isDraggingCam = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.keysJustPressed.clear();
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.isDraggingCam = false;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.button === 0) {
      this.isDraggingCam = true;
      this.dragDistAccum = 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.isDraggingCam = true;
      this.dragDistAccum = 20; // Right-drag only rotates camera
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.camYaw -= e.movementX * 0.0042;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + e.movementY * 0.0032,
        0.08,
        1.15
      );
      return;
    }
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.dragDistAccum += Math.hypot(dx, dy);

    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.08, 1.15);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.phase === 'playing' && this.isDraggingCam && e.button === 0 && this.dragDistAccum < 8) {
      this.attackBufferTimer = 0.14;
    }
    this.isDraggingCam = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.005, 4.5, 13.0);
  };

  public setMoveInput(right: number, forward: number): void {
    this.joyMoveX = THREE.MathUtils.clamp(right, -1, 1);
    this.joyMoveY = THREE.MathUtils.clamp(forward, -1, 1);
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      this.keysHeld.clear();
      this.keysJustPressed.clear();
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.isDraggingCam = false;
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }
    }
    this.callbacks.onPhaseChange(phase);
    this.emitHud();
  }

  public startGame(silent = false): void {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.resetWorldEntities();
    this.setPhase('playing');
    if (!silent) {
      soundEngine.playSwitch();
    }
  }

  public pauseGame(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    }
  }

  public resumeGame(): void {
    if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.resetWorldEntities();
    this.setPhase('title');
  }

  public toggleMute(): void {
    soundEngine.setMuted(!soundEngine.isMuted());
    this.emitHud();
  }

  public switchCharacter(slot: 1 | 2 | 3): void {
    if (this.phase === 'playing') {
      this.trySwitchSlot(slot);
    }
  }

  public triggerSkill(): void {
    if (this.phase === 'playing') this.tryCastSkill();
  }

  public triggerBurst(): void {
    if (this.phase === 'playing') this.tryCastBurst();
  }

  public triggerInteract(): void {
    if (this.phase === 'playing') this.tryInteract();
  }

  private getActiveMember(): CharacterState {
    return this.party.find((m) => m.config.slot === this.activeSlot) || this.party[0];
  }

  private updateVisibleHeroRig(): void {
    for (const key of Object.keys(this.heroRigs)) {
      const slot = Number(key);
      this.heroRigs[slot].root.visible = slot === this.activeSlot;
    }
  }

  private trySwitchSlot(targetSlot: 1 | 2 | 3): void {
    const next = switchPartySlot(this.party, this.activeSlot, targetSlot);
    if (next !== this.activeSlot) {
      this.activeSlot = next;
      this.updateVisibleHeroRig();
      this.playerSquashY = 1.15;
      soundEngine.playSwitch();
      const el = this.getActiveMember().config.element;
      this.spawnBurstParticles(
        this.playerX,
        this.playerY + 0.9,
        this.playerZ,
        ELEMENT_COLORS[el],
        12,
        3.5
      );
      this.emitHud();
    }
  }

  private performNormalAttack(): void {
    const member = this.getActiveMember();
    const element = member.config.element;
    this.attackTimer = element === 'cryo' ? 0.3 : 0.28;
    this.attackCombo = (this.attackCombo + 1) % 3;
    soundEngine.playAttack(element, this.attackCombo);

    if (member.config.weaponType === 'catalyst') {
      // Seraphina fires seeking Cryo frost bolts!
      const speed = 19;
      const aimYaw = this.findNearestEnemyYaw(14) ?? this.playerYaw;
      this.playerYaw = aimYaw;
      this.spawnProjectile(
        true,
        'cryo',
        this.playerX + Math.sin(aimYaw) * 0.7,
        this.playerY + 1.1,
        this.playerZ + Math.cos(aimYaw) * 0.7,
        Math.sin(aimYaw) * speed,
        0,
        Math.cos(aimYaw) * speed,
        computeDamage(member.config.baseAtk, 0.9 + this.attackCombo * 0.15, 1, false),
        0.55
      );
    } else {
      // Melee cleave arc (Sword / Polearm)
      const range = member.config.weaponType === 'polearm' ? 3.5 : 3.1;
      const ratio = 0.85 + this.attackCombo * 0.18;
      this.showSlashArc(ELEMENT_COLORS[element], 1.0);

      // Step forward slightly on melee swing
      this.playerX += Math.sin(this.playerYaw) * 0.45;
      this.playerZ += Math.cos(this.playerYaw) * 0.45;

      let hitCount = 0;
      for (const enemy of this.enemies) {
        if (enemy.aiState === 'ko') continue;
        const dx = enemy.x - this.playerX;
        const dz = enemy.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= range + enemy.radius) {
          // Only apply elemental aura on 3rd combo hit for normal melee attacks
          const applyEl = this.attackCombo === 2 ? element : null;
          this.damageEnemy(enemy, member.config.baseAtk, ratio, applyEl, false);
          hitCount++;
        }
      }
      if (hitCount > 0) {
        addPartyEnergy(this.party, this.activeSlot, 4);
      }
    }
  }

  private tryCastSkill(): void {
    const member = this.getActiveMember();
    if (member.skillCd > 0) return;

    member.skillCd = member.config.skillCooldown;
    const el = member.config.element;
    soundEngine.playSkill(el);
    this.playerSquashY = 1.2;

    if (el === 'anemo') {
      // Gale Vortex: pulls enemies inward + Swirl AoE!
      this.showSlashArc(ELEMENT_COLORS.anemo, 1.8);
      this.spawnBurstParticles(this.playerX, this.playerY + 1.0, this.playerZ, 0x38d9a9, 24, 6.5);
      let hits = 0;
      for (const enemy of this.enemies) {
        if (enemy.aiState === 'ko') continue;
        const dx = this.playerX - enemy.x;
        const dz = this.playerZ - enemy.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 7.5) {
          if (dist > 1.4) {
            enemy.vx += (dx / dist) * 8.5;
            enemy.vz += (dz / dist) * 8.5;
          }
          this.damageEnemy(enemy, member.config.baseAtk, 1.9, 'anemo', true);
          hits++;
        }
      }
      if (hits > 0) this.spawnEnergyOrbs(this.playerX, this.playerY + 1, this.playerZ, 3, 0x38d9a9);
    } else if (el === 'pyro') {
      // Blazing Dash: fiery forward charge leaving embers
      const aimYaw = this.findNearestEnemyYaw(9) ?? this.playerYaw;
      this.playerYaw = aimYaw;
      this.dashTimer = 0.28;
      this.invulnTimer = 0.32;
      this.playerVx = Math.sin(aimYaw) * 16;
      this.playerVz = Math.cos(aimYaw) * 16;
      this.showSlashArc(ELEMENT_COLORS.pyro, 1.5);
      this.spawnBurstParticles(this.playerX, this.playerY + 0.9, this.playerZ, 0xff6b4a, 24, 6.0);

      let hits = 0;
      for (const enemy of this.enemies) {
        if (enemy.aiState === 'ko') continue;
        const dist = Math.hypot(enemy.x - this.playerX, enemy.z - this.playerZ);
        if (dist < 5.6 + enemy.radius) {
          this.damageEnemy(enemy, member.config.baseAtk, 2.05, 'pyro', true);
          hits++;
        }
      }
      if (hits > 0) this.spawnEnergyOrbs(this.playerX, this.playerY + 1, this.playerZ, 3, 0xff6b4a);
    } else {
      // Glacial Lotus: Frost ring nova around player
      this.showSlashArc(ELEMENT_COLORS.cryo, 1.9);
      this.spawnBurstParticles(this.playerX, this.playerY + 0.8, this.playerZ, 0x63d2ff, 26, 6.8);
      let hits = 0;
      for (const enemy of this.enemies) {
        if (enemy.aiState === 'ko') continue;
        const dist = Math.hypot(enemy.x - this.playerX, enemy.z - this.playerZ);
        if (dist < 6.4 + enemy.radius) {
          this.damageEnemy(enemy, member.config.baseAtk, 1.95, 'cryo', true);
          hits++;
        }
      }
      if (hits > 0) this.spawnEnergyOrbs(this.playerX, this.playerY + 1, this.playerZ, 3, 0x63d2ff);
    }
    this.emitHud();
  }

  private tryCastBurst(): void {
    const member = this.getActiveMember();
    if (member.burstCd > 0 || member.energy < member.config.burstCost) return;

    member.energy = 0;
    member.burstCd = member.config.burstCooldown;
    const el = member.config.element;
    soundEngine.playBurst(el);
    this.invulnTimer = 0.75;
    this.camTrauma = Math.min(1, this.camTrauma + 0.55);
    this.hitstopTimer = 0.055;
    this.playerSquashY = 1.25;

    this.spawnBurstParticles(
      this.playerX,
      this.playerY + 1.2,
      this.playerZ,
      ELEMENT_COLORS[el],
      36,
      9.5
    );
    this.showSlashArc(ELEMENT_COLORS[el], 2.7);

    const radius = el === 'anemo' ? 9.5 : 8.5;
    for (const enemy of this.enemies) {
      if (enemy.aiState === 'ko') continue;
      const dx = this.playerX - enemy.x;
      const dz = this.playerZ - enemy.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + enemy.radius) {
        if (el === 'anemo' && dist > 1.2) {
          enemy.vx += (dx / dist) * 10;
          enemy.vz += (dz / dist) * 10;
          enemy.vy = 4.5;
        }
        this.damageEnemy(enemy, member.config.baseAtk, 3.4, el, true);
      }
    }
    this.emitHud();
  }

  private tryInteract(): void {
    // 1. Sanctuary Statue heal
    const distSanctuary = Math.hypot(
      this.playerX - SANCTUARY_POS.x,
      this.playerZ - SANCTUARY_POS.z
    );
    if (distSanctuary < 7.5) {
      let revived = false;
      for (const m of this.party) {
        if (m.hp < m.config.maxHp) {
          m.hp = m.config.maxHp;
          revived = true;
        }
      }
      if (revived) {
        soundEngine.playPurify();
        this.spawnPopup(
          this.playerX,
          this.playerY + 2.2,
          this.playerZ,
          'PARTY RESTORED',
          '#5efce0',
          true,
          false
        );
        this.spawnBurstParticles(this.playerX, this.playerY + 1, this.playerZ, 0x5efce0, 20, 4.5);
        this.emitHud();
        return;
      }
    }

    // 2. Treasure Chests
    for (const chest of this.chests) {
      if (!chest.opened && chest.unlocked) {
        const dist = Math.hypot(this.playerX - chest.x, this.playerZ - chest.z);
        if (dist < 3.6) {
          chest.opened = true;
          chest.lid.rotation.x = -Math.PI * 0.55;
          chest.gem.visible = false;
          this.score += 350;
          addPartyEnergy(this.party, this.activeSlot, 25);
          healParty(this.party, 0.35, 1.0);
          soundEngine.playCollect();
          this.spawnBurstParticles(chest.x, chest.y + 0.8, chest.z, 0xf4cf76, 22, 5.5);
          this.spawnPopup(
            chest.x,
            chest.y + 1.5,
            chest.z,
            '+350 TREASURE',
            '#ffd86b',
            true,
            false
          );
          this.emitHud();
          return;
        }
      }
    }

    // 3. Purify nearby Shrine manually if guardians cleared
    for (const shrine of this.shrines) {
      if (!shrine.purified) {
        const dist = Math.hypot(this.playerX - shrine.x, this.playerZ - shrine.z);
        if (dist < 4.5 && !this.hasActiveShrineGuardians(shrine.id)) {
          shrine.progress = 1;
          this.completeShrinePurification(shrine);
          return;
        }
      }
    }
  }

  private hasActiveShrineGuardians(shrineId: string): boolean {
    return this.enemies.some((e) => e.shrineId === shrineId && e.aiState !== 'ko');
  }

  private completeShrinePurification(shrine: ShrineRuntime): void {
    if (shrine.purified) return;
    shrine.purified = true;
    shrine.progress = 1;
    (shrine.ring.material as THREE.MeshBasicMaterial).color.setHex(
      ELEMENT_COLORS[shrine.element]
    );
    this.score += 500;
    soundEngine.playPurify();
    this.spawnBurstParticles(
      shrine.x,
      shrine.y + 3.0,
      shrine.z,
      ELEMENT_COLORS[shrine.element],
      30,
      7.5
    );
    this.spawnPopup(
      shrine.x,
      shrine.y + 4.4,
      shrine.z,
      `${shrine.name.toUpperCase()} PURIFIED`,
      '#5efce0',
      true,
      false
    );

    const chest = this.chests.find((c) => c.shrineId === shrine.id);
    if (chest) chest.unlocked = true;

    this.checkVictoryCondition();
    this.emitHud();
  }

  private checkVictoryCondition(): void {
    const allShrines = this.shrines.every((s) => s.purified);
    const bossDead = this.enemies.every((e) => !e.isBoss || e.aiState === 'ko');
    if (allShrines && bossDead && this.phase === 'playing') {
      this.victory = true;
      this.score += 1200;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        } catch {
          // ignore
        }
      }
      soundEngine.playVictory();
      this.setPhase('gameover');
    }
  }

  private findNearestEnemyYaw(maxDist: number): number | null {
    let bestDist = maxDist;
    let bestYaw: number | null = null;
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const dx = e.x - this.playerX;
      const dz = e.z - this.playerZ;
      const d = Math.hypot(dx, dz);
      if (d < bestDist) {
        bestDist = d;
        bestYaw = Math.atan2(dx, dz);
      }
    }
    return bestYaw;
  }

  private damageEnemy(
    enemy: EnemyEntity,
    baseAtk: number,
    ratio: number,
    appliedElement: ElementType | null,
    heavy: boolean
  ): void {
    if (enemy.aiState === 'ko') return;

    const isCrit = Math.random() < 0.25;
    let reactionMult = 1.0;
    let reactionLabel = '';
    let reactionColor = '#f5efe0';
    let reactionType: 'none' | 'melt' | 'swirl' = 'none';

    // Elemental immunity only for matching slime element on elemental skills
    const immune =
      enemy.baseElement !== null && appliedElement !== null && enemy.baseElement === appliedElement;

    if (appliedElement && !immune) {
      const res = resolveElementalReaction(appliedElement, enemy.aura);
      reactionMult = res.multiplier;
      reactionType = res.reaction;
      reactionLabel = res.label;
      if (res.newAura !== enemy.aura) {
        enemy.aura = res.newAura;
        enemy.auraTimer = res.newAura ? 8.0 : 0;
        const ringMat = enemy.rig.auraRing.material as THREE.MeshBasicMaterial;
        if (enemy.aura) {
          ringMat.color.setHex(ELEMENT_COLORS[enemy.aura]);
          ringMat.opacity = 0.72;
        } else {
          ringMat.opacity = 0;
        }
      }

      if (res.reaction === 'melt') {
        this.reactionsTriggered++;
        this.score += 120;
        reactionColor = '#ff9a52';
        soundEngine.playReaction('melt');
        this.spawnBurstParticles(enemy.x, enemy.y + 1, enemy.z, 0xff8a47, 18, 6.2);
      } else if (res.reaction === 'swirl') {
        this.reactionsTriggered++;
        this.score += 100;
        reactionColor = '#4ef2c8';
        soundEngine.playReaction('swirl');
        this.spawnBurstParticles(enemy.x, enemy.y + 1, enemy.z, 0x4ef2c8, 18, 6.8);
        // Swirl splashes nearby enemies
        for (const other of this.enemies) {
          if (other !== enemy && other.aiState !== 'ko') {
            const d = Math.hypot(other.x - enemy.x, other.z - enemy.z);
            if (d <= res.bonusAoERadius) {
              const splashDmg = computeDamage(baseAtk, 0.65, 1.0, false);
              other.hp = Math.max(0, other.hp - splashDmg);
              other.hitFlashTimer = 0.08;
              this.spawnPopup(
                other.x,
                other.y + 1.6,
                other.z,
                String(splashDmg),
                '#5cf5cb',
                false,
                false
              );
              if (other.hp <= 0) this.triggerEnemyKO(other);
            }
          }
        }
      }
    }

    const dmg = computeDamage(baseAtk, ratio, reactionMult, isCrit, immune);
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.09;
    enemy.squashY = 0.74;

    // Knockback
    const dx = enemy.x - this.playerX;
    const dz = enemy.z - this.playerZ;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    const kb = enemy.isBoss ? 1.5 : heavy ? 6.5 : 3.2;
    enemy.vx += (dx / dist) * kb;
    enemy.vz += (dz / dist) * kb;

    if (heavy || reactionType !== 'none') {
      this.hitstopTimer = 0.045;
      this.camTrauma = Math.min(1, this.camTrauma + 0.25);
      soundEngine.playHit(true);
    } else {
      soundEngine.playHit(false);
    }

    const colorHex = appliedElement
      ? `#${ELEMENT_COLORS[appliedElement].toString(16).padStart(6, '0')}`
      : '#fff5d6';

    if (immune) {
      this.spawnPopup(enemy.x, enemy.y + 1.8, enemy.z, 'IMMUNE', '#b9c4d6', false, false);
    } else if (reactionLabel) {
      this.spawnPopup(
        enemy.x,
        enemy.y + 2.0,
        enemy.z,
        `${reactionLabel}! ${dmg}`,
        reactionColor,
        true,
        isCrit
      );
    } else {
      this.spawnPopup(
        enemy.x,
        enemy.y + 1.7,
        enemy.z,
        isCrit ? `${dmg}!` : String(dmg),
        colorHex,
        false,
        isCrit
      );
    }

    this.spawnBurstParticles(
      enemy.x,
      enemy.y + 0.9,
      enemy.z,
      appliedElement ? ELEMENT_COLORS[appliedElement] : 0xffe4a0,
      heavy ? 14 : 6,
      4.5
    );

    if (enemy.hp <= 0) {
      this.triggerEnemyKO(enemy);
    }
  }

  private triggerEnemyKO(enemy: EnemyEntity): void {
    if (enemy.aiState === 'ko') return;
    enemy.aiState = 'ko';
    enemy.koTimer = 0.42;
    enemy.telegraphMesh.visible = false;
    if (enemy.aimLine) enemy.aimLine.visible = false;

    this.enemiesDefeated++;
    this.score += enemy.isBoss ? 800 : 120;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore
      }
    }
    this.spawnEnergyOrbs(enemy.x, enemy.y + 0.8, enemy.z, enemy.isBoss ? 8 : 3, 0xffe484);

    if (enemy.shrineId) {
      const shrine = this.shrines.find((s) => s.id === enemy.shrineId);
      if (shrine && !this.hasActiveShrineGuardians(shrine.id)) {
        const chest = this.chests.find((c) => c.shrineId === shrine.id);
        if (chest) chest.unlocked = true;
      }
    }
    if (enemy.isBoss) {
      this.checkVictoryCondition();
    }
  }

  private damagePlayer(amount: number): void {
    if (this.invulnTimer > 0 || this.phase !== 'playing' || this.defeatDelayTimer > 0) return;

    const res = applyDamageToActiveMember(this.party, this.activeSlot, amount);
    this.damageTaken += res.actualDamage;
    this.activeSlot = res.nextSlot;
    this.updateVisibleHeroRig();

    this.invulnTimer = 0.55;
    this.playerHitFlash = 0.14;
    this.playerSquashY = 0.78;
    this.camTrauma = Math.min(1, this.camTrauma + 0.38);
    soundEngine.playHurt();

    this.spawnPopup(
      this.playerX,
      this.playerY + 2.0,
      this.playerZ,
      `-${res.actualDamage}`,
      '#ff6b6b',
      false,
      false
    );

    if (res.allDefeated) {
      this.defeatDelayTimer = 0.55;
    }
    this.emitHud();
  }

  private showSlashArc(colorHex: number, scale: number): void {
    this.slashArcMesh.visible = true;
    this.slashArcTimer = 0.18;
    this.slashArcMesh.position.set(this.playerX, this.playerY + 0.95, this.playerZ);
    this.slashArcMesh.rotation.y = this.playerYaw;
    this.slashArcMesh.scale.setScalar(scale);
    const mat = this.slashArcMesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.88;
  }

  private spawnProjectile(
    fromPlayer: boolean,
    element: ElementType,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    damage: number,
    radius: number
  ): void {
    const p = this.projectiles.find((item) => !item.active);
    if (!p) return;
    p.active = true;
    p.fromPlayer = fromPlayer;
    p.element = element;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.damage = damage;
    p.radius = radius;
    p.life = 1.8;
    p.mesh.position.set(x, y, z);
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(ELEMENT_COLORS[element]);
    p.mesh.visible = true;
  }

  private spawnHazard(x: number, z: number, radius: number, duration: number, damage: number): void {
    const h = this.hazards.find((item) => !item.active);
    if (!h) return;
    const y = groundHeightAt(x, z) + 0.06;
    h.active = true;
    h.x = x;
    h.y = y;
    h.z = z;
    h.radius = radius;
    h.timer = 0;
    h.duration = duration;
    h.damage = damage;
    h.mesh.position.set(x, y, z);
    h.ringMesh.position.set(x, y + 0.01, z);
    h.ringMesh.scale.setScalar(radius);
    h.mesh.scale.setScalar(0.1);
    h.mesh.visible = true;
    h.ringMesh.visible = true;
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    z: number,
    hex: number,
    count: number,
    speed: number
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.4;
        p.y = y + (Math.random() - 0.5) * 0.4;
        p.z = z + (Math.random() - 0.5) * 0.4;
        const theta = Math.random() * Math.PI * 2;
        const spd = speed * (0.4 + Math.random() * 0.7);
        p.vx = Math.cos(theta) * spd;
        p.vy = 1.5 + Math.random() * speed * 0.65;
        p.vz = Math.sin(theta) * spd;
        p.maxLife = 0.35 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.size = 0.65 + Math.random() * 0.75;
        p.color.setHex(hex);
        p.gravity = 9.5;
        p.homingToPlayer = false;
        p.energyValue = 0;
        spawned++;
      }
    }
  }

  private spawnEnergyOrbs(x: number, y: number, z: number, count: number, hex: number): void {
    let spawned = 0;
    for (let i = 0; i < this.MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.8;
        p.y = y;
        p.z = z + (Math.random() - 0.5) * 0.8;
        p.vx = (Math.random() - 0.5) * 3;
        p.vy = 3.5 + Math.random() * 2;
        p.vz = (Math.random() - 0.5) * 3;
        p.maxLife = 1.5;
        p.life = 1.5;
        p.size = 1.25;
        p.color.setHex(hex);
        p.gravity = 0;
        p.homingToPlayer = true;
        p.energyValue = 5;
        spawned++;
      }
    }
  }

  private spawnPopup(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isReaction: boolean,
    isCrit: boolean
  ): void {
    this.popups.push({
      id: this.nextPopupId++,
      x: 0,
      y: 0,
      wx,
      wy,
      wz,
      text,
      color,
      isReaction,
      isCrit,
      age: 0,
    });
    if (this.popups.length > 18) {
      this.popups.shift();
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTotal += dt;

    if (this.phase === 'title') {
      this.updateTitleFlyover(dt);
      this.updateAmbientWorld(dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.keysJustPressed.clear();
    this.scheduleNextFrame();
  }

  private updateTitleFlyover(dt: number): void {
    const t = this.elapsedTotal * 0.14;
    const orbitR = 30;
    const cx = SANCTUARY_POS.x + Math.sin(t) * orbitR;
    const cz = SANCTUARY_POS.z + Math.cos(t) * orbitR;
    const cy = Math.max(groundHeightAt(cx, cz) + 4.8, 8.6 + Math.sin(t * 1.4) * 1.4);

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(SANCTUARY_POS.x, 4.6, SANCTUARY_POS.z - 2);

    // Keep hero idling gracefully on promenade
    this.heroGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.heroGroup.rotation.y = this.playerYaw;
    const rig = this.heroRigs[this.activeSlot];
    rig.bodyPivot.position.y = Math.sin(this.elapsedTotal * 2.2) * 0.03;
    rig.visionGem.rotation.y += dt * 1.6;
  }

  private updateAmbientWorld(dt: number): void {
    this.worldTimeUniform.value = this.elapsedTotal;

    // Animate Sanctuary Halo & Orb
    const halo = this.sanctuaryGroup.getObjectByName('sanctuary_halo');
    const orb = this.sanctuaryGroup.getObjectByName('sanctuary_orb');
    if (halo) halo.rotation.y += dt * 0.65;
    if (orb) {
      orb.rotation.y -= dt * 1.1;
      orb.position.y = 7.4 + Math.sin(this.elapsedTotal * 2.2) * 0.18;
    }

    // Animate Drifting Sun & Anemo Wind Motes
    if (this.ambientMotes) {
      const pos = this.ambientMotes.geometry.attributes.position as THREE.BufferAttribute;
      const count = pos.count;
      const t = this.elapsedTotal;
      for (let i = 0; i < count; i++) {
        const bx = this.ambientMoteBase[i * 4];
        const by = this.ambientMoteBase[i * 4 + 1];
        const bz = this.ambientMoteBase[i * 4 + 2];
        const phase = this.ambientMoteBase[i * 4 + 3];
        pos.setXYZ(
          i,
          bx + Math.sin(t * 0.45 + phase) * 1.8,
          by + Math.sin(t * 0.8 + phase * 1.3) * 0.55,
          bz + Math.cos(t * 0.4 + phase) * 1.8
        );
      }
      pos.needsUpdate = true;
    }

    // Animate Wind Currents
    for (const wc of this.windCurrentMeshes) {
      wc.rotation.y += dt * 1.4;
      wc.children.forEach((child, idx) => {
        const yLoop = ((this.elapsedTotal * 2.6 + idx * 2.1) % 8.4) + 0.5;
        child.position.y = yLoop;
      });
    }

    // Animate Shrines & Anemoculi
    for (const s of this.shrines) {
      s.crystal.rotation.y += dt * (s.purified ? 1.8 : 0.7);
      s.crystal.position.y = 4.1 + Math.sin(this.elapsedTotal * 2.5 + s.x) * 0.16;
    }
    for (const a of this.anemoculi) {
      if (!a.collected) {
        a.group.rotation.y += dt * 1.5;
        a.group.position.y = a.y + Math.sin(this.elapsedTotal * 2.6 + a.x) * 0.22;
      }
    }
  }

  private updatePlaying(dt: number): void {
    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= dt;
      this.updateParticlesAndPopups(dt);
      this.updateCamera(dt);
      if (this.defeatDelayTimer <= 0) {
        this.victory = false;
        soundEngine.playDefeat();
        this.setPhase('gameover');
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticlesAndPopups(dt);
      this.updateCamera(dt);
      return;
    }

    this.runTime += dt;
    stepPartyCooldowns(this.party, dt);
    this.updateAmbientWorld(dt);

    // 1. Player Movement, Gliding & Combat
    this.updatePlayer(dt);

    // 2. Enemies & AI
    this.updateEnemies(dt);

    // 3. Projectiles & Telegraphed Hazards
    this.updateProjectiles(dt);
    this.updateHazards(dt);

    // 4. Shrines, Sanctuary Healing & Anemoculi Pickups
    this.updateExplorationInteractions(dt);

    // 5. Particles, Slash Arc & Floating Popups
    this.updateParticlesAndPopups(dt);

    // 6. Third-person Camera & Shake
    this.updateCamera(dt);

    // 7. Throttled HUD snapshot (<= 10Hz)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.attackBufferTimer > 0) this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);

    // Camera-relative movement axes
    _camForward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    _camRight.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();

    let inForward = this.joyMoveY;
    let inRight = this.joyMoveX;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) inForward += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) inForward -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) inRight += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) inRight -= 1;

    _moveDir
      .set(0, 0, 0)
      .addScaledVector(_camForward, inForward)
      .addScaledVector(_camRight, inRight);
    const rawMoveLen = _moveDir.length();
    const hasMove = rawMoveLen > 0.08;
    const moveScale = Math.min(1, rawMoveLen);
    if (hasMove) _moveDir.normalize();

    const wantSprint =
      hasMove &&
      this.grounded &&
      (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight')) &&
      !this.staminaExhausted;
    this.isSprinting = wantSprint;

    const drainRate = this.isGliding ? 9.5 : wantSprint ? 18 : 0;
    const stam = stepStamina(
      this.stamina,
      this.maxStamina,
      drainRate,
      this.staminaRegenDelay,
      dt
    );
    this.stamina = stam.stamina;
    this.staminaRegenDelay = stam.regenDelayTimer;
    this.staminaExhausted = stam.exhausted;
    if (this.staminaExhausted) {
      this.isGliding = false;
    }

    // Consume buffered normal attack
    if (this.attackBufferTimer > 0 && this.attackTimer <= 0 && this.grounded) {
      this.attackBufferTimer = 0;
      this.performNormalAttack();
    }

    // Horizontal Velocity
    if (this.dashTimer <= 0) {
      const baseSpeed = this.isGliding ? 9.4 : wantSprint ? 10.6 : 6.8;
      const targetSpeed = baseSpeed * (this.isGliding ? 1 : moveScale);
      const targetVx = hasMove ? _moveDir.x * targetSpeed : 0;
      const targetVz = hasMove ? _moveDir.z * targetSpeed : 0;
      const accel = this.grounded ? 16 : 6.5;
      this.playerVx = THREE.MathUtils.damp(this.playerVx, targetVx, accel, dt);
      this.playerVz = THREE.MathUtils.damp(this.playerVz, targetVz, accel, dt);

      if (hasMove) {
        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        let diff = targetYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerYaw += diff * Math.min(1, dt * 14);
      }
    }

    // Jump + Coyote Time
    if (this.grounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.grounded = false;
      this.playerVy = 9.8;
      this.playerSquashY = 1.2;
      soundEngine.playJump();
    }

    // Check Wind Currents for vertical updraft while airborne/gliding
    let inWindCurrent = false;
    for (const wc of WIND_CURRENT_SEEDS) {
      const dist = Math.hypot(this.playerX - wc.x, this.playerZ - wc.z);
      const baseH = groundHeightAt(wc.x, wc.z);
      if (dist <= wc.radius && this.playerY < baseH + wc.topHeight) {
        inWindCurrent = true;
        if (!this.grounded && !this.isGliding) {
          this.isGliding = true;
          soundEngine.playGliderOpen();
        }
        this.playerVy = Math.max(this.playerVy, 7.5);
        break;
      }
    }

    // Gravity
    if (!this.grounded) {
      if (this.isGliding) {
        if (!inWindCurrent) {
          this.playerVy = Math.max(-2.1, this.playerVy - 6.5 * dt);
        }
      } else {
        this.playerVy -= 24.5 * dt;
      }
    }

    // Integrate Position & Clamp to Vale Boundary
    this.playerX += this.playerVx * dt;
    this.playerZ += this.playerVz * dt;
    this.playerY += this.playerVy * dt;

    const r = Math.hypot(this.playerX, this.playerZ);
    if (r > WORLD_RADIUS - 3) {
      const clampScale = (WORLD_RADIUS - 3) / r;
      this.playerX *= clampScale;
      this.playerZ *= clampScale;
    }

    const groundY = Math.max(groundHeightAt(this.playerX, this.playerZ), WATER_LEVEL - 0.25);
    if (this.playerY <= groundY) {
      if (!this.grounded && this.playerVy < -4) {
        this.playerSquashY = 0.78;
      }
      this.playerY = groundY;
      this.playerVy = 0;
      this.grounded = true;
      this.isGliding = false;
    } else if (this.playerY > groundY + 0.08) {
      this.grounded = false;
    }

    // Animate Active Hero Rig (gait synced to distance traveled)
    const speedHoriz = Math.hypot(this.playerVx, this.playerVz);
    this.walkDistance += speedHoriz * dt;
    this.playerSquashY = THREE.MathUtils.damp(this.playerSquashY, 1, 14, dt);

    this.heroGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.heroGroup.rotation.y = this.playerYaw;

    const rig = this.heroRigs[this.activeSlot];
    rig.bodyPivot.scale.set(
      1 / Math.sqrt(this.playerSquashY),
      this.playerSquashY,
      1 / Math.sqrt(this.playerSquashY)
    );
    rig.gliderGroup.visible = this.isGliding;
    rig.visionGem.rotation.y += dt * 2.2;

    if (this.grounded && speedHoriz > 0.5) {
      const stride = Math.sin(this.walkDistance * 2.6);
      rig.leftLeg.rotation.x = stride * 0.55;
      rig.rightLeg.rotation.x = -stride * 0.55;
      rig.leftArm.rotation.x = -stride * 0.4;
      rig.rightArm.rotation.x = this.attackTimer > 0 ? -1.4 : stride * 0.4;
      rig.cape.rotation.x = 0.24 + Math.min(0.45, speedHoriz * 0.045);
    } else if (!this.grounded) {
      rig.leftLeg.rotation.x = 0.25;
      rig.rightLeg.rotation.x = -0.25;
      rig.leftArm.rotation.x = this.isGliding ? -2.4 : -0.4;
      rig.rightArm.rotation.x = this.isGliding ? -2.4 : 0.3;
      rig.cape.rotation.x = 0.55;
    } else {
      rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 10, dt);
      rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 10, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0, 10, dt);
      rig.rightArm.rotation.x =
        this.attackTimer > 0
          ? -1.55 + (0.28 - this.attackTimer) * 6.5
          : THREE.MathUtils.damp(rig.rightArm.rotation.x, 0, 10, dt);
      rig.cape.rotation.x = THREE.MathUtils.damp(rig.cape.rotation.x, 0.16, 8, dt);
    }

    // Hit flash on player materials
    if (this.playerHitFlash > 0) {
      this.playerHitFlash -= dt;
      const flashing = this.playerHitFlash > 0;
      for (const m of rig.materialsToFlash) {
        m.emissive.setHex(flashing ? 0xff3b3b : 0x000000);
        m.emissiveIntensity = flashing ? 0.85 : 0;
      }
    }
  }

  private updateEnemies(dt: number): void {
    // Crowd attack token pool (max 3 simultaneous attackers)
    let activeAttackers = 0;
    for (const e of this.enemies) {
      if (e.aiState === 'windup') activeAttackers++;
    }

    for (const e of this.enemies) {
      // KO topple/shrink transition
      if (e.aiState === 'ko') {
        e.koTimer -= dt;
        const progress = Math.max(0, e.koTimer / 0.42);
        e.rig.root.scale.setScalar(progress);
        e.rig.bodyPivot.rotation.x += dt * 4.5;
        if (e.koTimer <= 0) {
          e.rig.root.visible = false;
        }
        continue;
      }

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        const flashing = e.hitFlashTimer > 0;
        for (const m of e.rig.materialsToFlash) {
          m.emissive.setHex(flashing ? 0xffffff : 0x000000);
          m.emissiveIntensity = flashing ? 0.9 : 0;
        }
      }

      if (e.aura && e.baseElement === null) {
        e.auraTimer -= dt;
        if (e.auraTimer <= 0) {
          e.aura = null;
          (e.rig.auraRing.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      }

      e.squashY = THREE.MathUtils.damp(e.squashY, 1, 12, dt);
      e.rig.bodyPivot.scale.set(
        1 / Math.sqrt(e.squashY),
        e.squashY,
        1 / Math.sqrt(e.squashY)
      );

      const dx = this.playerX - e.x;
      const dz = this.playerZ - e.z;
      const distPlayer = Math.hypot(dx, dz);
      const aggroRange = e.isBoss ? 19 : 15;

      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      // Physics damping on knockback
      e.vx = THREE.MathUtils.damp(e.vx, 0, 7, dt);
      e.vz = THREE.MathUtils.damp(e.vz, 0, 7, dt);

      if (e.aiState === 'windup') {
        e.aiTimer -= dt;
        // Face player during windup
        e.yaw = Math.atan2(dx, dz);
        if (e.archetype === 'hilichurl_archer' && e.aimLine) {
          e.aimLine.visible = true;
          const attr = e.aimLine.geometry.attributes.position as THREE.BufferAttribute;
          attr.setXYZ(0, e.x, e.y + 1.2, e.z);
          attr.setXYZ(1, this.playerX, this.playerY + 1.0, this.playerZ);
          attr.needsUpdate = true;
        } else {
          e.telegraphMesh.visible = true;
          e.telegraphMesh.position.set(e.x, e.y + 0.06, e.z);
        }

        if (e.aiTimer <= 0) {
          e.telegraphMesh.visible = false;
          if (e.aimLine) e.aimLine.visible = false;

          if (e.archetype === 'hilichurl_archer') {
            // Fire Pyro crossbow bolt
            const dirLen = Math.max(0.1, distPlayer);
            this.spawnProjectile(
              false,
              'pyro',
              e.x,
              e.y + 1.25,
              e.z,
              (dx / dirLen) * 14,
              0,
              (dz / dirLen) * 14,
              e.atkDamage,
              0.45
            );
          } else if (e.isBoss) {
            // Ruin Sentinel alternating Spin Slam & Missile Barrage
            if (Math.random() < 0.5) {
              if (distPlayer <= 4.7) this.damagePlayer(e.atkDamage);
              this.spawnBurstParticles(e.x, e.y + 1.0, e.z, 0xff8c2b, 20, 7);
            } else {
              for (let m = 0; m < 3; m++) {
                const ox = this.playerX + (m - 1) * 2.4 + (Math.random() - 0.5);
                const oz = this.playerZ + (Math.random() - 0.5) * 2.4;
                this.spawnHazard(ox, oz, 2.3, 0.85, e.atkDamage * 0.8);
              }
            }
          } else {
            // Slime leap or Hilichurl club slam
            if (e.archetype.startsWith('slime')) {
              e.vy = 5.5;
              const dirLen = Math.max(0.1, distPlayer);
              e.vx += (dx / dirLen) * 7.5;
              e.vz += (dz / dirLen) * 7.5;
            }
            if (distPlayer <= 2.4) {
              this.damagePlayer(e.atkDamage);
            }
          }

          e.aiState = 'recover';
          e.aiTimer = 0.55;
          e.attackCooldown = e.isBoss ? 2.4 : 1.9;
        }
      } else if (e.aiState === 'recover') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiState = 'chase';
        }
      } else if (distPlayer < aggroRange) {
        e.aiState = 'chase';
        e.yaw = Math.atan2(dx, dz);

        // Distinct Movement Policies per Archetype!
        if (e.archetype === 'hilichurl_archer') {
          // Kiter: backs away if < 7m, approaches if > 12m
          if (distPlayer < 7.0) {
            e.x -= (dx / distPlayer) * 3.2 * dt;
            e.z -= (dz / distPlayer) * 3.2 * dt;
          } else if (distPlayer > 12.0) {
            e.x += (dx / distPlayer) * 3.2 * dt;
            e.z += (dz / distPlayer) * 3.2 * dt;
          }
          if (e.attackCooldown <= 0 && activeAttackers < 3) {
            e.aiState = 'windup';
            e.aiTimer = 0.65;
            activeAttackers++;
          }
        } else if (e.archetype === 'hilichurl_melee') {
          // Flanker-Charger: curves slightly while closing in
          const strafe = Math.sin(this.elapsedTotal * 1.8 + e.id) * 1.4;
          const nx = dx / Math.max(0.1, distPlayer);
          const nz = dz / Math.max(0.1, distPlayer);
          if (distPlayer > 1.8) {
            e.x += (nx * 3.7 - nz * strafe) * dt;
            e.z += (nz * 3.7 + nx * strafe) * dt;
          } else if (e.attackCooldown <= 0 && activeAttackers < 3) {
            e.aiState = 'windup';
            e.aiTimer = 0.48;
            activeAttackers++;
          }
        } else if (e.isBoss) {
          // Ruin Sentinel Boss: steady march + wide attack range
          if (distPlayer > 3.6) {
            e.x += (dx / distPlayer) * 2.5 * dt;
            e.z += (dz / distPlayer) * 2.5 * dt;
          }
          if (distPlayer < 13 && e.attackCooldown <= 0) {
            e.aiState = 'windup';
            e.aiTimer = 0.7;
          }
        } else {
          // Slime Hop-Swarmer
          if (distPlayer > 1.6) {
            const hopSpeed = 2.8 + Math.abs(Math.sin(this.elapsedTotal * 4 + e.id)) * 1.6;
            e.x += (dx / distPlayer) * hopSpeed * dt;
            e.z += (dz / distPlayer) * hopSpeed * dt;
          } else if (e.attackCooldown <= 0 && activeAttackers < 3) {
            e.aiState = 'windup';
            e.aiTimer = 0.42;
            e.squashY = 0.72;
            activeAttackers++;
          }
        }
      } else {
        // Patrol / return home gently
        e.aiState = 'idle';
        const hx = e.homeX - e.x;
        const hz = e.homeZ - e.z;
        const hd = Math.hypot(hx, hz);
        if (hd > 1.5) {
          e.x += (hx / hd) * 2.0 * dt;
          e.z += (hz / hd) * 2.0 * dt;
          e.yaw = Math.atan2(hx, hz);
        }
      }

      // Apply knockback & vertical gravity
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.vy -= 20 * dt;
      e.y += e.vy * dt;
      const gY = groundHeightAt(e.x, e.z);
      if (e.y <= gY) {
        e.y = gY;
        e.vy = 0;
      }

      e.rig.root.position.set(e.x, e.y, e.z);
      e.rig.root.rotation.y = e.yaw;

      // Subtle bounce / arm swing animation
      if (e.archetype.startsWith('slime') && e.aiState === 'chase') {
        e.rig.bodyPivot.position.y = Math.abs(Math.sin(this.elapsedTotal * 5 + e.id)) * 0.25;
      } else if (e.rig.rightArm) {
        e.rig.rightArm.rotation.x =
          e.aiState === 'windup' ? -1.4 : Math.sin(this.elapsedTotal * 4 + e.id) * 0.25;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      if (p.fromPlayer) {
        for (const e of this.enemies) {
          if (e.aiState === 'ko') continue;
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          if (d <= e.radius + p.radius) {
            this.damageEnemy(e, p.damage, 1.0, p.element, false);
            p.active = false;
            p.mesh.visible = false;
            break;
          }
        }
      } else {
        const d = Math.hypot(this.playerX - p.x, this.playerZ - p.z);
        if (d <= 0.75 + p.radius && Math.abs(this.playerY + 1 - p.y) < 1.4) {
          this.damagePlayer(p.damage);
          p.active = false;
          p.mesh.visible = false;
        }
      }
    }
  }

  private updateHazards(dt: number): void {
    for (const h of this.hazards) {
      if (!h.active) continue;
      h.timer += dt;
      const frac = Math.min(1, h.timer / h.duration);
      h.mesh.scale.setScalar(h.radius * frac);
      if (h.timer >= h.duration) {
        // Detonate!
        const dist = Math.hypot(this.playerX - h.x, this.playerZ - h.z);
        if (dist <= h.radius && Math.abs(this.playerY - h.y) < 2.0) {
          this.damagePlayer(h.damage);
        }
        this.spawnBurstParticles(h.x, h.y + 0.5, h.z, 0xff6a2b, 16, 6.5);
        h.active = false;
        h.mesh.visible = false;
        h.ringMesh.visible = false;
      }
    }
  }

  private updateExplorationInteractions(dt: number): void {
    // Sanctuary automatic gentle aura heal when standing near
    const distSanctuary = Math.hypot(
      this.playerX - SANCTUARY_POS.x,
      this.playerZ - SANCTUARY_POS.z
    );
    if (distSanctuary < 6.5) {
      healParty(this.party, 0.08, dt);
    }

    // Collect Anemoculi on touch
    for (const a of this.anemoculi) {
      if (a.collected) continue;
      const dist = Math.hypot(this.playerX - a.x, this.playerZ - a.z);
      const dy = Math.abs(this.playerY + 1.0 - a.y);
      if (dist < 1.75 && dy < 2.2) {
        a.collected = true;
        a.group.visible = false;
        this.score += 250;
        addPartyEnergy(this.party, this.activeSlot, 20);
        soundEngine.playCollect();
        this.spawnBurstParticles(a.x, a.y, a.z, 0x5efce0, 22, 6.0);
        this.spawnPopup(a.x, a.y + 0.8, a.z, 'ANEMOCULUS +250', '#5efce0', true, false);
        this.emitHud();
      }
    }

    // Automatic Shrine Purification when standing inside cleared Shrine Ring
    for (const shrine of this.shrines) {
      if (shrine.purified) continue;
      const dist = Math.hypot(this.playerX - shrine.x, this.playerZ - shrine.z);
      const cleared = !this.hasActiveShrineGuardians(shrine.id);
      if (cleared) {
        (shrine.ring.material as THREE.MeshBasicMaterial).color.setHex(0xffe066);
      }
      if (dist < 4.2 && cleared) {
        shrine.progress = Math.min(1, shrine.progress + dt * 0.55);
        if (shrine.progress >= 1) {
          this.completeShrinePurification(shrine);
        }
      } else if (shrine.progress > 0 && !shrine.purified) {
        shrine.progress = Math.max(0, shrine.progress - dt * 0.25);
      }
    }
  }

  private updateParticlesAndPopups(dt: number): void {
    // Slash arc fade
    if (this.slashArcTimer > 0) {
      this.slashArcTimer -= dt;
      const mat = this.slashArcMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (this.slashArcTimer / 0.18) * 0.88);
      if (this.slashArcTimer <= 0) {
        this.slashArcMesh.visible = false;
      }
    }

    // Pooled InstancedMesh particles
    let dirty = false;
    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;

      if (p.homingToPlayer) {
        const dx = this.playerX - p.x;
        const dy = this.playerY + 1.0 - p.y;
        const dz = this.playerZ - p.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < 0.75) {
          addPartyEnergy(this.party, this.activeSlot, p.energyValue);
          p.active = false;
          _scaleVec.set(0, 0, 0);
          _v1.set(0, -50, 0);
          _quat.identity();
          _mat4.compose(_v1, _quat, _scaleVec);
          this.particleMesh.setMatrixAt(i, _mat4);
          continue;
        }
        p.vx = THREE.MathUtils.damp(p.vx, (dx / d) * 14, 7, dt);
        p.vy = THREE.MathUtils.damp(p.vy, (dy / d) * 14, 7, dt);
        p.vz = THREE.MathUtils.damp(p.vz, (dz / d) * 14, 7, dt);
      } else {
        p.vy -= p.gravity * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.life <= 0) {
        p.active = false;
        _scaleVec.set(0, 0, 0);
        _v1.set(0, -50, 0);
      } else {
        const s = p.size * (p.life / p.maxLife);
        _scaleVec.set(s, s, s);
        _v1.set(p.x, p.y, p.z);
      }
      _quat.identity();
      _mat4.compose(_v1, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }

    // Update & project floating popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += dt;
      pop.wy += dt * 1.1;
      if (pop.age > 0.95) {
        this.popups.splice(i, 1);
      } else {
        _projVec.set(pop.wx, pop.wy, pop.wz).project(this.camera);
        if (_projVec.z >= -1 && _projVec.z <= 1) {
          pop.x = (_projVec.x * 0.5 + 0.5) * this.viewportW;
          pop.y = (-_projVec.y * 0.5 + 0.5) * this.viewportH;
        } else {
          pop.x = -999;
          pop.y = -999;
        }
      }
    }

    this.popupEmitTimer += dt;
    if (this.popupEmitTimer >= 0.032) {
      this.popupEmitTimer = 0;
      this.callbacks.onPopupsUpdate(
        this.popups.map((p) => ({
          id: p.id,
          x: p.x,
          y: p.y,
          text: p.text,
          color: p.color,
          isReaction: p.isReaction,
          isCrit: p.isCrit,
          age: p.age,
        }))
      );
    }
  }

  private updateCamera(dt: number): void {
    _v1.set(this.playerX, this.playerY + 1.95, this.playerZ);
    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, _v1.x, 14, dt);
    this.camTarget.y = THREE.MathUtils.damp(this.camTarget.y, _v1.y, 12, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, _v1.z, 14, dt);

    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertDist = Math.sin(this.camPitch) * this.camDist;
    let desiredX = this.camTarget.x + Math.sin(this.camYaw) * horizDist;
    let desiredZ = this.camTarget.z + Math.cos(this.camYaw) * horizDist;
    let desiredY = this.camTarget.y + vertDist;

    // Terrain floor pull-in so camera never clips underground
    const groundAtCam = groundHeightAt(desiredX, desiredZ) + 0.85;
    if (desiredY < groundAtCam) {
      desiredY = groundAtCam;
    }

    this.camPosCurrent.x = THREE.MathUtils.damp(this.camPosCurrent.x, desiredX, 14, dt);
    this.camPosCurrent.y = THREE.MathUtils.damp(this.camPosCurrent.y, desiredY, 14, dt);
    this.camPosCurrent.z = THREE.MathUtils.damp(this.camPosCurrent.z, desiredZ, 14, dt);

    // Trauma-squared rotational/positional micro-shake
    this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9);
    const shake = this.camTrauma * this.camTrauma;
    const sx = (Math.random() * 2 - 1) * shake * 0.25;
    const sy = (Math.random() * 2 - 1) * shake * 0.25;

    this.camera.position.set(
      this.camPosCurrent.x + sx,
      this.camPosCurrent.y + sy,
      this.camPosCurrent.z
    );
    this.camera.lookAt(this.camTarget);
  }

  private emitHud(): void {
    let interactPrompt: string | null = null;
    let activeShrineProgress: HudSnapshot['activeShrineProgress'] = null;

    if (
      Math.hypot(this.playerX - SANCTUARY_POS.x, this.playerZ - SANCTUARY_POS.z) < 7.5 &&
      this.party.some((m) => m.hp < m.config.maxHp)
    ) {
      interactPrompt = 'Restore Party at Sanctuary';
    }

    for (const c of this.chests) {
      if (!c.opened && c.unlocked && Math.hypot(this.playerX - c.x, this.playerZ - c.z) < 3.6) {
        interactPrompt = 'Open Precious Chest';
      }
    }

    for (const s of this.shrines) {
      if (!s.purified && Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 6.5) {
        const guarded = this.hasActiveShrineGuardians(s.id);
        activeShrineProgress = {
          name: s.name,
          element: s.element,
          progress: guarded ? 0 : s.progress,
        };
        if (!guarded && !interactPrompt) {
          interactPrompt = `Purify ${s.name}`;
        }
      }
    }

    const bossEntity = this.enemies.find((e) => e.isBoss);
    const bossDist = bossEntity
      ? Math.hypot(bossEntity.x - this.playerX, bossEntity.z - this.playerZ)
      : 999;

    const minimapEntities: MinimapEntity[] = [
      { x: SANCTUARY_POS.x, z: SANCTUARY_POS.z, kind: 'sanctuary' },
      ...this.shrines.map((s) => ({
        x: s.x,
        z: s.z,
        kind: (s.purified ? 'shrine_done' : 'shrine') as MinimapEntity['kind'],
        element: s.element,
      })),
      ...this.anemoculi
        .filter((a) => !a.collected)
        .map((a) => ({ x: a.x, z: a.z, kind: 'anemoculus' as const })),
      ...this.enemies
        .filter((e) => e.aiState !== 'ko')
        .map((e) => ({
          x: e.x,
          z: e.z,
          kind: (e.isBoss ? 'boss' : 'enemy') as MinimapEntity['kind'],
        })),
    ];

    this.callbacks.onHudUpdate({
      phase: this.phase,
      victory: this.victory,
      activeSlot: this.activeSlot,
      party: this.party.map((m) => ({
        slot: m.config.slot,
        id: m.config.id,
        name: m.config.name,
        element: m.config.element,
        hp: m.hp,
        maxHp: m.config.maxHp,
        energy: Math.round(m.energy),
        burstCost: m.config.burstCost,
        skillCd: Number(m.skillCd.toFixed(1)),
        skillMaxCd: m.config.skillCooldown,
        burstCd: Number(m.burstCd.toFixed(1)),
        burstMaxCd: m.config.burstCooldown,
        skillName: m.config.skillName,
        burstName: m.config.burstName,
        accentHex: m.config.accentHex,
      })),
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      isGliding: this.isGliding,
      isSprinting: this.isSprinting,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.playerYaw,
      shrinesPurified: this.shrines.filter((s) => s.purified).length,
      totalShrines: this.shrines.length,
      anemoculiCollected: this.anemoculi.filter((a) => a.collected).length,
      totalAnemoculi: this.anemoculi.length,
      enemiesDefeated: this.enemiesDefeated,
      reactionsTriggered: this.reactionsTriggered,
      score: this.score,
      bestScore: this.bestScore,
      elapsedTime: Math.round(this.runTime),
      damageTaken: this.damageTaken,
      boss: {
        active: Boolean(bossEntity && bossEntity.aiState !== 'ko' && bossDist < 24),
        name: bossEntity?.name || 'Ruin Sentinel',
        hp: bossEntity?.hp || 0,
        maxHp: bossEntity?.maxHp || 2400,
        aura: bossEntity?.aura || null,
        defeated: Boolean(bossEntity && bossEntity.aiState === 'ko'),
      },
      interactPrompt,
      activeShrineProgress,
      minimapEntities,
      muted: soundEngine.isMuted(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.resizeObserver?.disconnect();
    this.moteTexture?.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
