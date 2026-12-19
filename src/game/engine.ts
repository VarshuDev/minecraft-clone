import * as THREE from "three";
import {
  BLOCK,
  BLOCK_DEFS,
  ITEMS,
  RECIPES,
  SMELTING_RECIPES,
  getFuelBurnTime,
  type BlockNum,
  type EnchantmentId,
  type GameModeId,
  type ItemDef,
  type ItemId,
} from "./blocks";
import { createBlockAtlas, type BlockAtlas } from "./textures";
import { buildChunkGeometries } from "./mesher";
import {
  CHUNK_SIZE,
  chunkCoord,
  chunkKey,
  InfiniteWorld,
  WORLD_HEIGHT,
} from "./world";
import { GameAudio } from "./audio";
import { MobManager, type MobEntity } from "./mobs";
import { EnderDragonBoss } from "./dragon";
import { PlayerCharacterModel } from "./playerModel";
import {
  loadSettings,
  saveWorldSave,
  type BrewingStandData,
  type FurnaceData,
  type GameSettings,
  type WorldSave,
} from "./storage";

export type CameraMode = "first_person" | "third_person_back" | "third_person_shoulder" | "third_person_front";

export interface MinecraftHudState {
  health: number; // 0..20 (10 hearts)
  maxHealth: number;
  hunger: number; // 0..20 (10 drumsticks)
  maxHunger: number;
  oxygen: number; // 0..20 (10 bubbles)
  maxOxygen: number;
  inWater: boolean;
  gameMode: GameModeId;
  hotbar: Array<{ item: ItemId; count: number; enchantments?: Record<string, number> } | null>;
  selectedSlot: number;
  heldItem: ItemId | null;
  heldDef: ItemDef | null;
  heldName: string;
  inventory: Record<string, number>;
  armorPoints: number; // 0..20 (10 armor shields)
  armor: {
    head: ItemId | null;
    chest: ItemId | null;
    legs: ItemId | null;
    feet: ItemId | null;
  };
  xp: number; // 0..100
  level: number;
  weather: "clear" | "rain" | "thunder";
  underwater: boolean;
  debug: {
    fps: number;
    x: number;
    y: number;
    z: number;
    chunkX: number;
    chunkZ: number;
    biome: string;
    facing: string;
    loadedChunks: number;
    dayTimeTicks: number;
    lightLevel: number;
    seed: number;
  };
  isF3Open: boolean;
  targetBlock: {
    name: string;
    x: number;
    y: number;
    z: number;
  } | null;
  targetMob: {
    name: string;
    health: number;
    maxHealth: number;
    isHostile: boolean;
  } | null;
  crosshairActive: boolean;
  hurtFlash: boolean;
  boss?: {
    name: string;
    health: number;
    maxHealth: number;
  } | null;
  isBlocking?: boolean;
  isGliding?: boolean;
  bowCharge?: number;
  dimension: "overworld" | "nether" | "the_end";
  cameraMode: CameraMode;
  cinematicMode: boolean;
  hudHidden: boolean;
  pointerLocked: boolean;
  isZooming: boolean;
  zoomFov: number;
  mineProgress: number;
  targetBlockTool: string | null;
  sprinting: boolean;
  sneaking: boolean;
  flying: boolean;
  yawDeg: number;
  entityCount: number;
  statusEffects?: Array<{ id: string; name: string; duration: number; icon: string; color: string }>;
}

export interface EngineCallbacks {
  onHud: (hud: MinecraftHudState) => void;
  onOpenCrafting: (isWorkstation: boolean) => void;
  onOpenChest?: (chestPosKey: string) => void;
  onOpenFurnace?: (furnacePosKey: string) => void;
  onOpenEnchanting?: (bookshelfCount: number) => void;
  onOpenBrewing?: (brewingPosKey: string) => void;
  onOpenTrading?: (villager: MobEntity) => void;
  onOpenChat?: (initialText?: string) => void;
  onChatMessage?: (msg: { id: string; text: string; type: "chat" | "system" | "command" | "error" }) => void;
  onNotification?: (msg: string) => void;
  onDeath: () => void;
  onPauseRequest: () => void;
  onWorldSaved?: () => void;
  onVictory?: () => void;
}

interface ChunkMeshRecord {
  opaqueMesh?: THREE.Mesh;
  waterMesh?: THREE.Mesh;
}

interface ShardParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  life: number;
  maxLife: number;
  size: number;
}

export class GameEngine {
  container: HTMLElement;
  callbacks: EngineCallbacks;

  // Scene & Three.js
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  audio: GameAudio;
  atlas: BlockAtlas;

  // World & Save
  save: WorldSave;
  world: InfiniteWorld;
  overworld: InfiniteWorld;
  netherWorld: InfiniteWorld;
  endWorld: InfiniteWorld;
  currentDimension: "overworld" | "nether" | "the_end" = "overworld";
  dragon: EnderDragonBoss | null = null;
  isShieldBlocking = false;
  isBowCharging = false;
  bowCharge = 0;
  isVictory = false;
  portalTimer = 0;
  portalCooldown = 0;
  lavaDamageTimer = 0;
  settings: GameSettings;
  chunkMeshes = new Map<string, ChunkMeshRecord>();
  dirtyChunks = new Set<string>();
  spawnedVillages = new Set<string>();

  // Lighting & Sky
  sunLight: THREE.DirectionalLight;
  moonLight: THREE.DirectionalLight;
  ambientLight: THREE.AmbientLight;
  skyMesh: THREE.Mesh;
  sunMesh: THREE.Mesh;
  moonMesh: THREE.Mesh;
  starsMesh: THREE.Points;
  cloudGroup: THREE.Group;
  cloudMat: THREE.MeshLambertMaterial;
  cloudOffset = 0;
  torchLights: THREE.PointLight[] = [];

  // Dropped 3D Item Entities
  droppedItems: Array<{
    mesh: THREE.Mesh;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    item: ItemId;
    count: number;
    age: number;
    pickupDelay: number;
  }> = [];

  // Camera & Tactile Feel
  hurtTilt = 0;
  currentFov = 75;
  ambientFxTimer = 0;
  sneakEyeOffset = 0;
  strafeTilt = 0;
  landingDip = 0;
  cameraShake = 0;
  smoothCamYaw = 0;
  smoothCamPitch = 0;
  cinematicMode = false;
  hudHidden = false;
  isZooming = false;
  zoomFov = 22;
  currentThirdPersonDist = 3.6;
  inputBlocked = false;
  vmSwayYaw = 0;
  vmSwayPitch = 0;
  vmEquipProgress = 1;
  lastAimYaw = 0;
  lastAimPitch = 0;
  prevVelY = 0;
  private lookTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;

  // Player state
  player = {
    pos: new THREE.Vector3(0.5, 34, 0.5),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    pitch: 0,
    health: 20,
    maxHealth: 20,
    hunger: 20,
    maxHunger: 20,
    saturation: 5,
    oxygen: 20,
    maxOxygen: 20,
    flying: false,
    onGround: false,
    inWater: false,
    headInWater: false,
    fallDistance: 0,
    sprinting: false,
    hotbar: [] as Array<{ item: ItemId; count: number; enchantments?: Record<string, number> } | null>,
    inventory: {} as Record<string, number>,
    armor: {
      head: null as ItemId | null,
      chest: null as ItemId | null,
      legs: null as ItemId | null,
      feet: null as ItemId | null,
    },
    xp: 0,
    level: 0,
    selectedSlot: 0,
  };

  mobManager: MobManager;
  hungerTimer = 0;
  statusEffects: Map<string, { duration: number; level: number; icon: string; name: string; color: string }> = new Map();
  poisonTimer = 0;
  isGliding = false;

  // Weather System
  weather: "clear" | "rain" | "thunder" = "clear";
  weatherTimer = 220;
  lightningFlashTimer = 0;
  precipPoints: THREE.Points | null = null;
  precipPositions: Float32Array | null = null;
  precipColors: Float32Array | null = null;

  // XP Orbs
  xpOrbs: Array<{
    mesh: THREE.Mesh;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    value: number;
    age: number;
  }> = [];
  xpChimeStreak = 0;
  xpStreakResetTimer = 0;

  // Viewmodel & Held Item
  viewmodelGroup: THREE.Group;
  heldItemMesh: THREE.Group | null = null;
  swingAnim = 0; // 0..1
  isMining = false;
  isPlacing = false;
  walkBob = 0;

  // Third-Person Camera & 3D Character Model
  cameraMode: CameraMode = "first_person";
  playerModel: PlayerCharacterModel;

  // Crops & Agriculture Simulation
  activeCrops: Set<string> = new Set();
  cropTimer = 0;

  // Enchanting Table Floating Spellbook & Glyphs
  spellbookMesh: THREE.Group | null = null;
  enchantGlyphTimer = 0;

  // Targeting & Mining
  targetBlock: { x: number; y: number; z: number; block: BlockNum } | null = null;
  targetMob: MobEntity | null = null;
  targetNormal = new THREE.Vector3(0, 1, 0);
  highlightBox: THREE.LineSegments;
  crackMesh: THREE.Mesh;
  mineProgress = 0; // 0..1
  mineHitTimer = 0;
  lastHurtTime = 0;
  hurtFlash = false;
  drownTimer = 0;

  // Input & Pointer Lock
  keys: Record<string, boolean> = {};
  isPointerLocked = false;
  isPaused = false;
  isDead = false;
  isF3Open = false;
  lastSpacePress = 0;
  lastWPress = 0;

  // Particles
  shards: ShardParticle[] = [];
  shardGeometry: THREE.BufferGeometry;
  shardPoints: THREE.Points;

  // Timers & Stats
  lastFrameTime = performance.now();
  fpsCounter = 60;
  frameCount = 0;
  lastFpsCalc = performance.now();
  autoSaveTimer = 0;
  animFrameId: number | null = null;

  // Disposed flag
  private isDisposed = false;

  constructor(container: HTMLElement, save: WorldSave, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = save;
    this.callbacks = callbacks;
    this.settings = loadSettings();

    // Init Audio
    this.audio = new GameAudio(this.settings.muted);

    // Init Three.js Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x78a7ff, 0.018);

    const aspect = container.clientWidth / container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.05, 300);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);

    // Create Block Atlas & Materials
    this.atlas = createBlockAtlas();

    // Create Infinite World (Overworld + Nether + The End)
    this.overworld = new InfiniteWorld(save.seed, save.edits, "overworld");
    this.netherWorld = new InfiniteWorld(save.seed, save.netherEdits, "nether");
    this.endWorld = new InfiniteWorld(save.seed ^ 0x7e11d055, save.endEdits, "the_end");
    this.currentDimension = save.dimension ?? "overworld";
    this.world = this.currentDimension === "nether" ? this.netherWorld : this.currentDimension === "the_end" ? this.endWorld : this.overworld;

    if (this.currentDimension === "the_end") {
      this.dragon = new EnderDragonBoss(this.endWorld, this.scene, this.audio, () => this.handleVictory());
    }

    // Mob Manager & Entities
    this.mobManager = new MobManager(this.world, this.scene, this.audio);

    // Restore Player State
    this.player.health = save.player?.health ?? 20;
    this.player.hunger = save.player?.hunger ?? 20;
    this.player.oxygen = save.player?.oxygen ?? 20;
    this.player.yaw = save.player?.yaw ?? 0;
    this.player.pitch = save.player?.pitch ?? 0;
    this.player.flying = save.gameMode === "creative" ? (save.player?.flying ?? false) : false;
    this.player.selectedSlot = save.player?.selectedSlot ?? 0;
    this.player.hotbar = save.player?.hotbar ? [...save.player.hotbar] : [];
    if (this.player.hotbar.length < 9) {
      while (this.player.hotbar.length < 9) this.player.hotbar.push(null);
    }
    this.player.inventory = save.player?.inventory ? { ...save.player.inventory } : {};
    if (save.player?.armor) {
      this.player.armor = { ...save.player.armor };
    }
    this.player.xp = save.player?.xp ?? 0;
    this.player.level = save.player?.level ?? 0;
    this.weather = save.weather ?? "clear";
    if (!this.save.chests) this.save.chests = {};
    if (!this.save.furnaces) this.save.furnaces = {};
    if (!this.save.brewingStands) this.save.brewingStands = {};

    // Initial position: find safe spawn if empty
    if (save.player?.pos && (save.player.pos[0] !== 0.5 || save.player.pos[2] !== 0.5)) {
      this.player.pos.set(save.player.pos[0], save.player.pos[1], save.player.pos[2]);
    } else {
      const sp = this.world.findSpawn();
      this.player.pos.set(sp.x, sp.y, sp.z);
    }

    // Sky, Sun, Moon, Clouds & Lights
    this.currentFov = this.settings.fov;
    this.currentThirdPersonDist = this.settings.thirdPersonDistance;
    this.smoothCamYaw = this.player.yaw;
    this.smoothCamPitch = this.player.pitch;
    this.lastAimYaw = this.player.yaw;
    this.lastAimPitch = this.player.pitch;
    const { sunLight, moonLight, ambientLight, skyMesh, sunMesh, moonMesh, starsMesh, cloudGroup, cloudMat } =
      this.initAtmosphere();
    this.sunLight = sunLight;
    this.moonLight = moonLight;
    this.ambientLight = ambientLight;
    this.skyMesh = skyMesh;
    this.sunMesh = sunMesh;
    this.moonMesh = moonMesh;
    this.starsMesh = starsMesh;
    this.cloudGroup = cloudGroup;
    this.cloudMat = cloudMat;

    // Highlight Outline
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
    this.highlightBox = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0x111111, linewidth: 2, transparent: true, opacity: 0.65 }),
    );
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);

    // Crack Overlay Box
    const crackGeo = new THREE.BoxGeometry(1.003, 1.003, 1.003);
    this.crackMesh = new THREE.Mesh(crackGeo, this.atlas.crackMaterials[0]);
    this.crackMesh.visible = false;
    this.scene.add(this.crackMesh);

    // Shard Particles System
    this.shardGeometry = new THREE.BufferGeometry();
    const particleMat = new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
    });
    this.shardPoints = new THREE.Points(this.shardGeometry, particleMat);
    this.scene.add(this.shardPoints);

    // First Person Viewmodel
    this.viewmodelGroup = new THREE.Group();
    this.camera.add(this.viewmodelGroup);
    this.rebuildViewmodel();

    // 3D Steve Character Model for Third-Person Mode
    this.playerModel = new PlayerCharacterModel();
    this.scene.add(this.playerModel.group);
    this.playerModel.group.visible = false;

    // Setup Torch / Glowstone Point Lights pool (up to 4 local dynamic lights)
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffc266, 0, 14, 1.6);
      this.scene.add(pl);
      this.torchLights.push(pl);
    }

    // Event Listeners
    this.setupInputs();

    // Setup Precipitation Particle System
    this.initPrecipitation();

    // Initial Chunk Load
    this.updateLoadedChunks(true);

    // Spawn a starter Wild Wolf nearby in the Overworld so players meet WolfCraft companions early
    if (this.currentDimension === "overworld") {
      const wx = Math.floor(this.player.pos.x + 3);
      const wz = Math.floor(this.player.pos.z - 6);
      const wy = this.world.getBiomeAt(wx, wz).height;
      if (wy > 21) {
        this.mobManager.spawnMob("wolf", wx + 0.5, wy + 1.05, wz + 0.5);
      }
    }

    // Start Loop
    this.loop = this.loop.bind(this);
    this.animFrameId = requestAnimationFrame(this.loop);
  }

  // --------------------------------------------------------------------------
  // ATMOSPHERE & LIGHTING
  // --------------------------------------------------------------------------
  private createCelestialTexture(kind: "sun" | "moon"): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    if (kind === "sun") {
      ctx.fillStyle = "#ffe066";
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = "#fff3bf";
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = "#fcc419";
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(0, 0, 1, 16);
      ctx.fillRect(15, 0, 1, 16);
    } else {
      ctx.fillStyle = "#dce3ef";
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = "#b9c4d6";
      ctx.fillRect(3, 3, 4, 4);
      ctx.fillRect(10, 5, 3, 3);
      ctx.fillRect(5, 10, 5, 3);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(2, 9, 2, 2);
      ctx.fillRect(9, 2, 3, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSunHaloTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d")!;
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 240, 175, 0.72)");
    grad.addColorStop(0.45, "rgba(255, 200, 90, 0.25)");
    grad.addColorStop(1, "rgba(255, 160, 40, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private initAtmosphere() {
    const ambientLight = new THREE.AmbientLight(0xdde8ff, 0.55);
    this.scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff5ea, 1.3);
    sunLight.castShadow = this.settings.shadows;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 120;
    const shadowD = 36;
    sunLight.shadow.camera.left = -shadowD;
    sunLight.shadow.camera.right = shadowD;
    sunLight.shadow.camera.top = shadowD;
    sunLight.shadow.camera.bottom = -shadowD;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    const moonLight = new THREE.DirectionalLight(0x5577aa, 0.25);
    moonLight.castShadow = false;
    this.scene.add(moonLight);

    // Gradient Sky Dome Mesh (zenith to bright misty horizon)
    const skyGeo = new THREE.SphereGeometry(220, 20, 16);
    const skyPos = skyGeo.attributes.position;
    const skyColors = new Float32Array(skyPos.count * 3);
    for (let i = 0; i < skyPos.count; i++) {
      const ny = THREE.MathUtils.clamp((skyPos.getY(i) + 30) / 230, 0, 1);
      // Darker zenith (0.72), lighter horizon (1.12)
      const factor = 1.12 - ny * 0.42;
      skyColors[i * 3] = factor;
      skyColors[i * 3 + 1] = factor;
      skyColors[i * 3 + 2] = Math.min(1.2, factor * 1.05);
    }
    skyGeo.setAttribute("color", new THREE.BufferAttribute(skyColors, 3));
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x78a7ff, vertexColors: true, side: THREE.BackSide, fog: false });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyMesh);

    // Volumetric Blocky Minecraft Clouds
    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      emissive: 0x556677,
      emissiveIntensity: 0.45,
      fog: false,
    });
    for (let i = 0; i < 42; i++) {
      const w = 10 + ((i * 7) % 16);
      const d = 8 + ((i * 11) % 14);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), cloudMat);
      const gx = (((i * 47) % 220) - 110);
      const gz = (((i * 73) % 220) - 110);
      slab.position.set(gx, 0, gz);
      cloudGroup.add(slab);
    }
    cloudGroup.position.set(0, 58, 0);
    this.scene.add(cloudGroup);

    // Sun Quad + Golden Corona Halo (Pixelated Minecraft Sun)
    const sunGeo = new THREE.PlaneGeometry(20, 20);
    const sunMat = new THREE.MeshBasicMaterial({
      map: this.createCelestialTexture("sun"),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
      fog: false,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    const haloMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 42),
      new THREE.MeshBasicMaterial({
        map: this.createSunHaloTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    haloMesh.position.z = -0.2;
    sunMesh.add(haloMesh);
    this.scene.add(sunMesh);

    // Moon Quad (Pixelated Cratered Moon)
    const moonGeo = new THREE.PlaneGeometry(16, 16);
    const moonMat = new THREE.MeshBasicMaterial({
      map: this.createCelestialTexture("moon"),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      fog: false,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.scene.add(moonMesh);

    // Stars
    const starCount = 340;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const r = 210;
      const sinPhi = Math.sin(phi);
      starPos[i * 3] = r * sinPhi * Math.cos(theta);
      starPos[i * 3 + 1] = Math.abs(r * Math.cos(phi)); // upper hemisphere
      starPos[i * 3 + 2] = r * sinPhi * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, transparent: true, opacity: 0, fog: false });
    const starsMesh = new THREE.Points(starGeo, starMat);
    this.scene.add(starsMesh);

    return { sunLight, moonLight, ambientLight, skyMesh, sunMesh, moonMesh, starsMesh, cloudGroup, cloudMat };
  }

  private updateDayNightCycle(dt: number) {
    if (this.currentDimension === "nether" || this.currentDimension === "the_end") {
      this.skyMesh.position.copy(this.player.pos);
      this.starsMesh.position.copy(this.player.pos);
      return;
    }

    // 24000 ticks per Minecraft day: 0 = 6am sunrise, 6000 = 12pm noon, 12000 = 6pm sunset, 18000 = midnight
    const tickSpeed = 20; // ticks per real second
    this.save.dayTime = (this.save.dayTime + dt * tickSpeed) % 24000;
    const cycle = this.save.dayTime / 24000;
    const angle = cycle * Math.PI * 2;

    const sunDistance = 140;
    const sx = Math.cos(angle) * sunDistance;
    const sy = Math.sin(angle) * sunDistance;
    const sz = 0;

    // Follow camera position so distant 3rd-person cameras never clip near the sky dome
    const px = this.camera.position.x || this.player.pos.x;
    const py = this.camera.position.y || this.player.pos.y;
    const pz = this.camera.position.z || this.player.pos.z;

    this.skyMesh.position.set(px, py, pz);
    this.starsMesh.position.set(px, py, pz);

    this.sunMesh.position.set(px + sx, py + sy, pz + sz);
    this.sunMesh.lookAt(px, py, pz);

    this.moonMesh.position.set(px - sx, py - sy, pz - sz);
    this.moonMesh.lookAt(px, py, pz);

    this.sunLight.position.set(px + sx, py + sy, pz + sz);
    this.sunLight.target.position.set(px, py, pz);
    this.sunLight.target.updateMatrixWorld();

    this.moonLight.position.set(px - sx, py - sy, pz - sz);
    this.moonLight.target.position.set(px, py, pz);
    this.moonLight.target.updateMatrixWorld();

    // Day / Night interpolation
    const isDay = sy > 0;
    const dayFactor = THREE.MathUtils.clamp((sy + 20) / 50, 0, 1);

    // Sky colors
    const daySky = new THREE.Color(0x78a7ff);
    const duskSky = new THREE.Color(0xcc6a3d);
    const nightSky = new THREE.Color(0x0a0f1d);
    const waterSky = new THREE.Color(0x112d4a);

    const currentSky = new THREE.Color();
    if (dayFactor > 0.5) {
      currentSky.copy(duskSky).lerp(daySky, (dayFactor - 0.5) * 2);
    } else {
      currentSky.copy(nightSky).lerp(duskSky, dayFactor * 2);
    }

    if (this.weather === "rain" || this.weather === "thunder") {
      const stormSky = new THREE.Color(0x323a48);
      currentSky.lerp(stormSky, this.weather === "thunder" ? 0.72 : 0.52);
    }

    if (this.player.headInWater) {
      currentSky.lerp(waterSky, 0.85);
    }

    if (this.lightningFlashTimer > 0) {
      currentSky.setHex(0xf4f7ff);
    }

    (this.skyMesh.material as THREE.MeshBasicMaterial).color.copy(currentSky);
    if (this.scene.fog) {
      this.scene.fog.color.copy(currentSky);
      (this.scene.fog as THREE.FogExp2).density = this.player.headInWater
        ? 0.08
        : this.weather === "thunder"
          ? 0.024
          : this.weather === "rain"
            ? 0.021
            : 0.016;
    }

    // Light intensities
    let sunInt = Math.max(0, dayFactor * 1.35);
    if (this.weather === "thunder") sunInt *= 0.2;
    else if (this.weather === "rain") sunInt *= 0.5;
    this.sunLight.intensity = sunInt;
    this.sunLight.color.set(isDay ? 0xfff5ea : 0xffa055);
    this.moonLight.intensity = Math.max(0, (1 - dayFactor) * 0.32);

    if (this.lightningFlashTimer > 0) {
      this.ambientLight.intensity = 2.4;
    } else {
      let amb = 0.18 + dayFactor * 0.42;
      if (this.weather === "thunder") amb *= 0.55;
      else if (this.weather === "rain") amb *= 0.75;
      if (this.statusEffects.has("night_vision")) amb = Math.max(amb, 0.95);
      this.ambientLight.intensity = amb;
    }

    // Stars opacity at night
    (this.starsMesh.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - dayFactor * 1.8);

    // Volumetric Cloud Drift & Tinting
    if (this.cloudGroup) {
      this.cloudGroup.visible = this.currentDimension === "overworld" && !this.player.headInWater;
      if (this.cloudGroup.visible) {
        this.cloudOffset = (this.cloudOffset + dt * 1.4) % 220;
        this.cloudGroup.position.set(
          Math.floor(px / 40) * 40 + (this.cloudOffset - 110),
          58,
          Math.floor(pz / 40) * 40,
        );
        const cloudCol = new THREE.Color(0xffffff);
        if (dayFactor < 0.7 && dayFactor > 0.2) {
          cloudCol.lerp(new THREE.Color(0xffb48a), 0.55);
        } else if (dayFactor <= 0.2) {
          cloudCol.setHex(0x3a4761);
        }
        if (this.weather === "rain" || this.weather === "thunder") {
          cloudCol.lerp(new THREE.Color(0x525c6e), 0.65);
        }
        this.cloudMat.color.copy(cloudCol);
      }
    }

    // Update nearby torch / glowstone point lights + held glowing item dynamic light
    let lightIdx = 0;
    const nowSec = performance.now() * 0.008;
    const heldId = this.getHeldItem()?.item;
    if (
      heldId === "block_torch" ||
      heldId === "block_glowstone" ||
      heldId === "block_end_rod" ||
      heldId === "blaze_rod" ||
      heldId === "blaze_powder" ||
      heldId === "eye_of_ender"
    ) {
      const hl = this.torchLights[lightIdx++];
      hl.position.set(px, py + 1.45, pz);
      hl.color.setHex(
        heldId === "eye_of_ender"
          ? 0x38d9a9
          : heldId === "block_end_rod"
            ? 0xf3e8ff
            : heldId === "block_glowstone"
              ? 0xffe066
              : 0xffb347,
      );
      hl.intensity = (heldId === "block_torch" ? 1.45 : 1.7) + Math.sin(nowSec * 1.3) * 0.1;
    }

    this.world.lightBlocks.forEach((info) => {
      if (lightIdx >= this.torchLights.length) return;
      const dx = px - info.x;
      const dy = py - info.y;
      const dz = pz - info.z;
      if (dx * dx + dy * dy + dz * dz < 18 * 18) {
        const pl = this.torchLights[lightIdx];
        pl.position.set(info.x, info.y, info.z);
        pl.color.setHex(info.color);
        pl.intensity = 1.55 + Math.sin(nowSec + lightIdx * 2.1) * 0.14;
        lightIdx++;
      }
    });
    while (lightIdx < this.torchLights.length) {
      this.torchLights[lightIdx++].intensity = 0;
    }
  }

  // --------------------------------------------------------------------------
  // WEATHER & PRECIPITATION
  // --------------------------------------------------------------------------
  private initPrecipitation() {
    const COUNT = 1200;
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(COUNT * 3);
    const colors = new Float32Array(COUNT * 3);

    for (let i = 0; i < COUNT; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 36;
      positions[i * 3 + 1] = Math.random() * 22;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 36;

      colors[i * 3 + 0] = 0.65;
      colors[i * 3 + 1] = 0.85;
      colors[i * 3 + 2] = 1.0;
    }

    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.precipPoints = new THREE.Points(geom, mat);
    this.precipPoints.visible = false;
    this.scene.add(this.precipPoints);
    this.precipPositions = positions;
    this.precipColors = colors;
  }

  private updateWeather(dt: number) {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      if (this.weather === "clear") {
        this.weather = Math.random() > 0.35 ? "rain" : "thunder";
        this.weatherTimer = 90 + Math.random() * 90;
        this.audio.startRain(this.weather === "thunder" ? 0.9 : 0.6);
        this.callbacks.onNotification?.(
          this.weather === "thunder" ? "A thunderstorm has started!" : "It started raining!",
        );
      } else {
        this.weather = "clear";
        this.weatherTimer = 240 + Math.random() * 180;
        this.audio.stopRain();
        this.callbacks.onNotification?.("The weather cleared up.");
      }
    }

    // Thunder strikes
    if (this.weather === "thunder") {
      if (Math.random() < 0.008) {
        this.lightningFlashTimer = 0.12;
        this.audio.thunderRumble();
      }
    }

    if (this.lightningFlashTimer > 0) {
      this.lightningFlashTimer -= dt;
    }

    this.updatePrecipitation(dt);
  }

  setWeather(w: "clear" | "rain" | "thunder") {
    this.weather = w;
    if (w === "clear") {
      this.audio.stopRain();
      this.weatherTimer = 240;
    } else {
      this.audio.startRain(w === "thunder" ? 0.9 : 0.6);
      this.weatherTimer = 120;
    }
  }

  private updatePrecipitation(dt: number) {
    if (!this.precipPoints || !this.precipPositions || !this.precipColors) return;

    if (this.weather === "clear" || this.currentDimension === "nether") {
      this.precipPoints.visible = false;
      return;
    }

    const wx = Math.floor(this.player.pos.x);
    const wz = Math.floor(this.player.pos.z);
    const biome = this.world.getBiomeAt(wx, wz);

    // Desert has no precipitation
    if (biome.name === "Desert") {
      this.precipPoints.visible = false;
      return;
    }

    this.precipPoints.visible = true;
    const isSnow = biome.name === "Snowy Peaks";
    const COUNT = this.precipPositions.length / 3;

    const fallSpeed = isSnow ? 2.8 : 25.0;
    const mat = this.precipPoints.material as THREE.PointsMaterial;
    mat.size = isSnow ? 0.24 : 0.16;

    const px = this.player.pos.x;
    const py = this.player.pos.y;
    const pz = this.player.pos.z;

    const t = performance.now() * 0.001;

    for (let i = 0; i < COUNT; i++) {
      let x = this.precipPositions[i * 3 + 0];
      let y = this.precipPositions[i * 3 + 1];
      let z = this.precipPositions[i * 3 + 2];

      y -= fallSpeed * dt;
      if (isSnow) {
        x += Math.sin(t + i) * 0.04;
        z += Math.cos(t * 0.7 + i) * 0.04;
      }

      // Wrap around player
      if (y < py - 2) {
        y = py + 18 + Math.random() * 4;
        x = px + (Math.random() - 0.5) * 36;
        z = pz + (Math.random() - 0.5) * 36;
      }
      if (Math.abs(x - px) > 18) x = px + (Math.random() - 0.5) * 36;
      if (Math.abs(z - pz) > 18) z = pz + (Math.random() - 0.5) * 36;

      this.precipPositions[i * 3 + 0] = x;
      this.precipPositions[i * 3 + 1] = y;
      this.precipPositions[i * 3 + 2] = z;

      // Color
      if (isSnow) {
        this.precipColors[i * 3 + 0] = 1.0;
        this.precipColors[i * 3 + 1] = 1.0;
        this.precipColors[i * 3 + 2] = 1.0;
      } else {
        this.precipColors[i * 3 + 0] = 0.65;
        this.precipColors[i * 3 + 1] = 0.85;
        this.precipColors[i * 3 + 2] = 1.0;
      }
    }

    this.precipPoints.geometry.attributes.position.needsUpdate = true;
    this.precipPoints.geometry.attributes.color.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // XP ORBS & LEVELING
  // --------------------------------------------------------------------------
  spawnXpOrbs(x: number, y: number, z: number, totalXp: number) {
    if (totalXp <= 0) return;
    const count = Math.min(6, Math.max(1, Math.ceil(totalXp / 2)));
    const perOrb = Math.max(1, Math.round(totalXp / count));

    for (let i = 0; i < count; i++) {
      const geom = new THREE.BoxGeometry(0.18, 0.18, 0.18);
      const mat = new THREE.MeshBasicMaterial({ color: 0x88ff20 });
      const mesh = new THREE.Mesh(geom, mat);
      const px = x + (Math.random() - 0.5) * 0.4;
      const py = y + 0.2 + Math.random() * 0.3;
      const pz = z + (Math.random() - 0.5) * 0.4;
      mesh.position.set(px, py, pz);
      this.scene.add(mesh);

      this.xpOrbs.push({
        mesh,
        pos: new THREE.Vector3(px, py, pz),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          2.5 + Math.random() * 2.0,
          (Math.random() - 0.5) * 2.2,
        ),
        value: perOrb,
        age: 0,
      });
    }
  }

  addXp(amount: number) {
    this.player.xp += amount;
    while (this.player.xp >= 100) {
      this.player.xp -= 100;
      this.player.level += 1;
      this.audio.levelUp();
      this.callbacks.onNotification?.(`LEVEL UP! You reached Level ${this.player.level}!`);
    }
  }

  private updateXpOrbs(dt: number) {
    if (this.xpStreakResetTimer > 0) {
      this.xpStreakResetTimer -= dt;
      if (this.xpStreakResetTimer <= 0) {
        this.xpChimeStreak = 0;
      }
    }

    const playerTarget = new THREE.Vector3(
      this.player.pos.x,
      this.player.pos.y + 0.8,
      this.player.pos.z,
    );

    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const orb = this.xpOrbs[i];
      orb.age += dt;

      // Spin & pulse color
      orb.mesh.rotation.x += dt * 3.5;
      orb.mesh.rotation.y += dt * 4.2;
      const hue = Math.sin(orb.age * 8) > 0 ? 0x88ff20 : 0xd4ff20;
      (orb.mesh.material as THREE.MeshBasicMaterial).color.setHex(hue);

      const dist = orb.pos.distanceTo(playerTarget);

      // Magnetize towards player if within 6 blocks
      if (dist < 6.0) {
        const pullDir = playerTarget.clone().sub(orb.pos).normalize();
        const pullSpeed = 9.0 * (1 - dist / 7.0);
        orb.vel.lerp(pullDir.multiplyScalar(pullSpeed), dt * 7.0);
      } else {
        // Gravity & drag
        orb.vel.y -= 12.0 * dt;
        orb.vel.x *= 0.94;
        orb.vel.z *= 0.94;
      }

      orb.pos.addScaledVector(orb.vel, dt);
      orb.mesh.position.copy(orb.pos);

      // Pickup condition
      if (dist < 0.75) {
        this.addXp(orb.value);
        this.audio.xpChime(this.xpChimeStreak++);
        this.xpStreakResetTimer = 1.2;

        this.scene.remove(orb.mesh);
        orb.mesh.geometry.dispose();
        (orb.mesh.material as THREE.Material).dispose();
        this.xpOrbs.splice(i, 1);
        continue;
      }

      // Despawn if older than 5 minutes
      if (orb.age > 300) {
        this.scene.remove(orb.mesh);
        orb.mesh.geometry.dispose();
        (orb.mesh.material as THREE.Material).dispose();
        this.xpOrbs.splice(i, 1);
      }
    }
  }

  // --------------------------------------------------------------------------
  // ARMOR & DEFENSE
  // --------------------------------------------------------------------------
  getArmorPoints(): number {
    let total = 0;
    const a = this.player.armor;
    if (!a) return 0;
    if (a.head) total += ITEMS[a.head]?.armor?.defense || 0;
    if (a.chest) total += ITEMS[a.chest]?.armor?.defense || 0;
    if (a.legs) total += ITEMS[a.legs]?.armor?.defense || 0;
    if (a.feet) total += ITEMS[a.feet]?.armor?.defense || 0;
    return Math.min(20, total);
  }

  equipArmor(item: ItemId): boolean {
    const def = ITEMS[item];
    if (!def || !def.armor) return false;
    const slot = def.armor.slot;
    const old = this.player.armor[slot];

    this.consumeItem(item, 1);
    this.player.armor[slot] = item;
    if (old) {
      this.addItem(old, 1);
    }
    this.audio.armorEquip();
    return true;
  }

  unequipArmor(slot: "head" | "chest" | "legs" | "feet") {
    const item = this.player.armor[slot];
    if (!item) return;
    this.player.armor[slot] = null;
    this.addItem(item, 1);
    this.audio.armorEquip();
  }

  // --------------------------------------------------------------------------
  // CHEST & FURNACE DATA HELPERS
  // --------------------------------------------------------------------------
  getChestSlots(posKey: string): Array<{ item: ItemId; count: number } | null> {
    if (!this.save.chests) this.save.chests = {};
    if (!this.save.chests[posKey]) {
      this.save.chests[posKey] = Array(27).fill(null);
    }
    return this.save.chests[posKey];
  }

  setChestSlots(posKey: string, slots: Array<{ item: ItemId; count: number } | null>) {
    if (!this.save.chests) this.save.chests = {};
    this.save.chests[posKey] = slots;
  }

  getFurnaceData(posKey: string): FurnaceData {
    if (!this.save.furnaces) this.save.furnaces = {};
    if (!this.save.furnaces[posKey]) {
      this.save.furnaces[posKey] = {
        input: null,
        fuel: null,
        output: null,
        burnTime: 0,
        maxBurnTime: 0,
        cookProgress: 0,
      };
    }
    return this.save.furnaces[posKey];
  }

  setFurnaceData(posKey: string, data: FurnaceData) {
    if (!this.save.furnaces) this.save.furnaces = {};
    this.save.furnaces[posKey] = data;
  }

  getBrewingData(posKey: string): BrewingStandData {
    if (!this.save.brewingStands) this.save.brewingStands = {};
    if (!this.save.brewingStands[posKey]) {
      this.save.brewingStands[posKey] = {
        bottles: [null, null, null],
        ingredient: null,
        fuel: 0,
        brewProgress: 0,
      };
    }
    return this.save.brewingStands[posKey];
  }

  setBrewingData(posKey: string, data: BrewingStandData) {
    if (!this.save.brewingStands) this.save.brewingStands = {};
    this.save.brewingStands[posKey] = data;
  }

  private updateBrewingStands(dt: number) {
    if (!this.save.brewingStands) return;
    for (const stand of Object.values(this.save.brewingStands)) {
      if (!stand) continue;
      if (!stand.ingredient || stand.ingredient.count <= 0) {
        stand.brewProgress = 0;
        continue;
      }
      if (stand.fuel <= 0 && this.save.gameMode !== "creative") {
        stand.brewProgress = 0;
        continue;
      }
      const hasBottles = stand.bottles.some((b) => b !== null && b.count > 0);
      if (!hasBottles) {
        stand.brewProgress = 0;
        continue;
      }
      const ing = stand.ingredient.item;
      let targetPotion: ItemId | null = null;
      if (ing === "nether_wart") targetPotion = "potion_awkward";
      else if (ing === "sugar") targetPotion = "potion_speed";
      else if (ing === "blaze_powder") targetPotion = "potion_strength";
      else if (ing === "spider_eye") targetPotion = "potion_poison";
      else if (ing === "apple") targetPotion = "potion_healing";
      else if (ing === "redstone_dust") targetPotion = "potion_night_vision";
      else if (ing === "feather") targetPotion = "potion_slow_falling";

      if (!targetPotion) {
        stand.brewProgress = 0;
        continue;
      }

      const canTransform = stand.bottles.some((b) => {
        if (!b) return false;
        if (ing === "nether_wart" && b.item === "potion_water") return true;
        if (ing !== "nether_wart" && (b.item === "potion_awkward" || b.item === "potion_water")) return true;
        return false;
      });

      if (!canTransform) {
        stand.brewProgress = 0;
        continue;
      }

      stand.brewProgress += dt * 0.25; // 4 seconds brewing cycle
      if (stand.brewProgress >= 1.0) {
        stand.brewProgress = 0;
        stand.bottles = stand.bottles.map((b) => {
          if (!b) return null;
          if (ing === "nether_wart" && b.item === "potion_water") {
            return { item: targetPotion!, count: 1 };
          }
          if (ing !== "nether_wart" && (b.item === "potion_awkward" || b.item === "potion_water")) {
            return { item: targetPotion!, count: 1 };
          }
          return b;
        });
        stand.ingredient.count -= 1;
        if (stand.ingredient.count <= 0) {
          stand.ingredient = null;
        }
        if (this.save.gameMode !== "creative" && stand.fuel > 0) {
          stand.fuel = Math.max(0, stand.fuel - 1);
        }
        this.audio.potionBrew();
      }
    }
  }

  drinkPotion(potionItem: ItemId) {
    this.audio.potionDrink();
    if (this.save.gameMode === "survival") {
      this.consumeHeldItem(1);
      this.addItem("glass_bottle", 1);
    }
    switch (potionItem) {
      case "potion_speed":
        this.statusEffects.set("speed", { duration: 180, level: 1, icon: "⚡", name: "Swiftness", color: "#67e8f9" });
        this.callbacks.onNotification?.("Applied Speed I (3:00)!");
        break;
      case "potion_strength":
        this.statusEffects.set("strength", { duration: 180, level: 1, icon: "⚔️", name: "Strength", color: "#f43f5e" });
        this.callbacks.onNotification?.("Applied Strength I (3:00)!");
        break;
      case "potion_healing":
        this.player.health = Math.min(this.player.maxHealth, this.player.health + 8);
        this.callbacks.onNotification?.("Restored 8 Health!");
        break;
      case "potion_poison":
        this.statusEffects.set("poison", { duration: 15, level: 1, icon: "☠️", name: "Poison", color: "#4ade80" });
        this.callbacks.onNotification?.("Inflicted with Poison (0:15)!");
        break;
      case "potion_night_vision":
        this.statusEffects.set("night_vision", { duration: 180, level: 1, icon: "👁️", name: "Night Vision", color: "#3b82f6" });
        this.callbacks.onNotification?.("Applied Night Vision (3:00)!");
        break;
      case "potion_fire_resistance":
        this.statusEffects.set("fire_resistance", { duration: 180, level: 1, icon: "🔥", name: "Fire Resistance", color: "#f97316" });
        this.callbacks.onNotification?.("Applied Fire Resistance (3:00)!");
        break;
      case "potion_slow_falling":
        this.statusEffects.set("slow_falling", { duration: 90, level: 1, icon: "🪶", name: "Slow Falling", color: "#fbcfe8" });
        this.callbacks.onNotification?.("Applied Slow Falling (1:30)!");
        break;
      case "potion_water":
        this.statusEffects.delete("poison");
        this.callbacks.onNotification?.("Refreshed with pure water!");
        break;
    }
  }

  private updateFurnaces(dt: number) {
    if (!this.save.furnaces) return;
    for (const [posKey, furnace] of Object.entries(this.save.furnaces)) {
      if (!furnace) continue;

      // 1. Burn fuel
      if (furnace.burnTime > 0) {
        furnace.burnTime = Math.max(0, furnace.burnTime - dt);
      }

      // 2. Can smelt?
      const recipe = furnace.input
        ? SMELTING_RECIPES.find((r) => r.input === furnace.input!.item)
        : null;

      const canAcceptOutput =
        recipe &&
        (!furnace.output ||
          (furnace.output.item === recipe.output && furnace.output.count < 64));

      // 3. Needs fuel and has fuel?
      if (furnace.burnTime <= 0 && canAcceptOutput && furnace.fuel && furnace.fuel.count > 0) {
        const fuelDuration = getFuelBurnTime(furnace.fuel.item);
        if (fuelDuration > 0) {
          furnace.burnTime = fuelDuration;
          furnace.maxBurnTime = fuelDuration;
          furnace.fuel.count -= 1;
          if (furnace.fuel.count <= 0) furnace.fuel = null;
        }
      }

      // 4. Cook item if burning and valid
      if (furnace.burnTime > 0 && canAcceptOutput && recipe) {
        furnace.cookProgress += dt / 6.0; // 6 seconds per item
        if (Math.random() < 0.04) this.audio.furnaceCrackle();

        if (furnace.cookProgress >= 1.0) {
          furnace.cookProgress = 0;
          furnace.input!.count -= 1;
          if (furnace.input!.count <= 0) furnace.input = null;

          if (!furnace.output) {
            furnace.output = { item: recipe.output, count: 1 };
          } else {
            furnace.output.count += 1;
          }

          // Spawn XP at furnace position
          const [fx, fy, fz] = posKey.split(",").map(Number);
          if (!isNaN(fx)) {
            this.spawnXpOrbs(fx + 0.5, fy + 0.5, fz + 0.5, Math.ceil(recipe.xp));
          }
        }
      } else if (!canAcceptOutput) {
        furnace.cookProgress = 0;
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHUNK MANAGEMENT
  // --------------------------------------------------------------------------
  private updateLoadedChunks(_forceImmediate = false) {
    const pcx = chunkCoord(this.player.pos.x);
    const pcz = chunkCoord(this.player.pos.z);
    const radius = this.settings.renderDistance;

    const neededKeys = new Set<string>();

    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = chunkKey(cx, cz);
        neededKeys.add(key);

        if (!this.chunkMeshes.has(key) || this.dirtyChunks.has(key)) {
          this.world.ensureChunk(cx, cz);
          this.buildAndAttachChunkMesh(cx, cz);
          this.dirtyChunks.delete(key);

          // Village Villager Natural Spawning & Iron Golem Guardian
          if (this.world.isVillageChunk(cx, cz) && !this.spawnedVillages.has(key)) {
            this.spawnedVillages.add(key);
            const villagerSpawns = this.world.getVillageVillagerSpawns(cx, cz);
            for (const sp of villagerSpawns) {
              this.mobManager.spawnMob("villager", sp.x, sp.y, sp.z, sp.profession);
            }
            if (villagerSpawns.length > 0) {
              const sp0 = villagerSpawns[0];
              this.mobManager.spawnMob("iron_golem", cx * 16 + 7.5, sp0.y, cz * 16 + 7.5);
            }
          }
        }
      }
    }

    // Unload chunks far away
    for (const [key, record] of this.chunkMeshes) {
      if (!neededKeys.has(key)) {
        if (record.opaqueMesh) {
          this.scene.remove(record.opaqueMesh);
          record.opaqueMesh.geometry.dispose();
        }
        if (record.waterMesh) {
          this.scene.remove(record.waterMesh);
          record.waterMesh.geometry.dispose();
        }
        this.chunkMeshes.delete(key);
      }
    }
  }

  private buildAndAttachChunkMesh(cx: number, cz: number) {
    const key = chunkKey(cx, cz);
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      if (existing.opaqueMesh) {
        this.scene.remove(existing.opaqueMesh);
        existing.opaqueMesh.geometry.dispose();
      }
      if (existing.waterMesh) {
        this.scene.remove(existing.waterMesh);
        existing.waterMesh.geometry.dispose();
      }
    }

    const { opaque, water } = buildChunkGeometries(this.world, this.atlas.tiles, cx, cz);

    let opaqueMesh: THREE.Mesh | undefined;
    if (opaque && opaque.getAttribute("position") && opaque.getAttribute("position").count > 0) {
      opaqueMesh = new THREE.Mesh(opaque, this.atlas.opaqueMaterial);
      opaqueMesh.castShadow = this.settings.shadows;
      opaqueMesh.receiveShadow = this.settings.shadows;
      this.scene.add(opaqueMesh);
    }

    let waterMesh: THREE.Mesh | undefined;
    if (water && water.getAttribute("position") && water.getAttribute("position").count > 0) {
      waterMesh = new THREE.Mesh(water, this.atlas.waterMaterial);
      this.scene.add(waterMesh);
    }

    this.chunkMeshes.set(key, { opaqueMesh, waterMesh });
  }

  markBlockDirty(wx: number, wyOrWz: number, maybeWz?: number) {
    const wz = typeof maybeWz === "number" ? maybeWz : wyOrWz;
    const cx = chunkCoord(wx);
    const cz = chunkCoord(wz);
    this.dirtyChunks.add(chunkKey(cx, cz));

    // Also mark neighbor chunks if on border
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    if (lx === 0) this.dirtyChunks.add(chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirtyChunks.add(chunkKey(cx + 1, cz));
    if (lz === 0) this.dirtyChunks.add(chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirtyChunks.add(chunkKey(cx, cz + 1));
  }

  // --------------------------------------------------------------------------
  // INPUTS & CONTROLS
  // --------------------------------------------------------------------------
  private setupInputs() {
    const dom = this.container;

    const onKeyDown = (e: KeyboardEvent) => {
      // Never intercept typing inside chat, search bars, or open modals
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (this.inputBlocked || isTyping || this.isPaused || this.isDead) {
        return;
      }

      this.keys[e.code] = true;

      // Number keys 1..9 for hotbar selection
      if (e.key >= "1" && e.key <= "9") {
        const slot = parseInt(e.key, 10) - 1;
        this.selectSlot(slot);
        return;
      }

      // 'E' for inventory / crafting modal
      if (e.code === "KeyE") {
        if (this.isPointerLocked) document.exitPointerLock();
        this.callbacks.onOpenCrafting(false);
        return;
      }

      // F1 Hide HUD (clean screenshot / immersion mode)
      if (e.code === "F1") {
        e.preventDefault();
        this.toggleHudHidden();
        return;
      }

      // F3 Debug toggle
      if (e.code === "F3" || (e.code === "KeyF" && e.altKey)) {
        e.preventDefault();
        this.isF3Open = !this.isF3Open;
        return;
      }

      // F5 Third-Person Camera Toggle (1P -> 3B -> 3S -> 3F)
      if (e.code === "F5") {
        e.preventDefault();
        this.toggleCameraMode();
        return;
      }

      // F6 Smooth Cinematic Camera inertia toggle
      if (e.code === "F6") {
        e.preventDefault();
        this.toggleCinematicMode();
        return;
      }

      // [ and ] adjust third-person camera distance
      if (e.code === "BracketLeft") {
        this.setThirdPersonDistance(this.settings.thirdPersonDistance - 0.4);
        this.callbacks.onNotification?.(`3P Distance: ${this.settings.thirdPersonDistance.toFixed(1)}`);
        return;
      }
      if (e.code === "BracketRight") {
        this.setThirdPersonDistance(this.settings.thirdPersonDistance + 0.4);
        this.callbacks.onNotification?.(`3P Distance: ${this.settings.thirdPersonDistance.toFixed(1)}`);
        return;
      }

      // Spyglass Zoom ('Z' always, or 'C' when not flying in creative)
      if (e.code === "KeyZ" || (e.code === "KeyC" && !this.player.flying)) {
        if (!this.isZooming) {
          this.isZooming = true;
          this.zoomFov = 22;
        }
        return;
      }

      // 'T' or '/' for In-Game Chat Console
      if ((e.code === "KeyT" || e.code === "Slash") && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (this.isPointerLocked) document.exitPointerLock();
        this.callbacks.onOpenChat?.(e.code === "Slash" ? "/" : "");
        return;
      }

      // Space double-tap in creative mode: toggle flying
      if (e.code === "Space" && this.save.gameMode === "creative") {
        const now = performance.now();
        if (now - this.lastSpacePress < 300) {
          this.player.flying = !this.player.flying;
          this.player.vel.y = 0;
        }
        this.lastSpacePress = now;
      }

      // 'F' key toggle flying in creative
      if (e.code === "KeyF" && this.save.gameMode === "creative" && !e.altKey) {
        this.player.flying = !this.player.flying;
        this.player.vel.y = 0;
      }

      // Double-tap W: toggle sprinting
      if (e.code === "KeyW") {
        const now = performance.now();
        if (now - this.lastWPress < 280) {
          this.player.sprinting = true;
        }
        this.lastWPress = now;
      }

      if (e.code === "ControlLeft" || e.code === "ControlRight") {
        this.player.sprinting = true;
      }

      // Escape key handles pause
      if (e.code === "Escape") {
        if (this.isPointerLocked) {
          document.exitPointerLock();
        } else {
          this.callbacks.onPauseRequest();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
      if (e.code === "KeyW" && !this.keys["KeyW"]) {
        this.player.sprinting = false;
      }
      if (e.code === "KeyZ" || e.code === "KeyC") {
        if (!this.keys["KeyZ"] && (!this.keys["KeyC"] || this.player.flying)) {
          this.isZooming = false;
        }
      }
    };

    const onBlur = () => {
      this.keys = {};
      this.isMining = false;
      this.isShieldBlocking = false;
      this.isBowCharging = false;
      this.isZooming = false;
      this.player.sprinting = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      this.audio.unlock();

      if (!this.isPointerLocked) {
        if (!this.isPaused && !this.isDead) {
          try {
            const p = dom.requestPointerLock() as unknown as Promise<void> | undefined;
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch {
            /* ignore pointerlock rejection */
          }
        }
        return;
      }

      if (e.button === 0) {
        // Left click: first check if melee attacking a mob using unified player-eye aim ray
        const { origin: rayOrigin, dir: rayDir } = this.getAimRay();
        const held = this.getHeldItem();
        const heldDef = held ? ITEMS[held.item] : null;
        let attackDmg = heldDef?.attackDamage ?? heldDef?.tool?.attackDamage ?? 1;
        if (held?.enchantments?.sharpness) {
          attackDmg += held.enchantments.sharpness * 1.25;
        }
        if (this.statusEffects.has("strength")) {
          attackDmg += 3;
        }
        const isCrit = !this.player.onGround && !this.player.inWater && this.player.vel.y < -0.5;
        if (isCrit) {
          attackDmg = Math.round(attackDmg * 1.5);
        }

        // Check if attacking Ender Dragon / Crystals
        if (this.currentDimension === "the_end" && this.dragon) {
          const hitDragon = this.dragon.checkRaycast(rayOrigin, rayDir, attackDmg);
          if (hitDragon) {
            if (isCrit) {
              this.audio.critHit();
              const p = rayOrigin.clone().addScaledVector(rayDir, 2.5);
              this.spawnBlockShards(p.x, p.y, p.z, ["#facc15", "#fef08a", "#ffffff"], 12);
            }
            this.swingAnim = 0.65;
            return;
          }
        }

        const hitMob = this.mobManager.attackRaycast(
          rayOrigin,
          rayDir,
          attackDmg,
          (drops, pos, xp) => {
            drops.forEach((d) => {
              if (pos) this.spawnDroppedItem(d.item, d.count, pos.x, pos.y + 0.8, pos.z);
              else this.addItem(d.item, d.count);
            });
            if (pos && xp) this.spawnXpOrbs(pos.x, pos.y, pos.z, xp);
          },
          held?.enchantments,
        );

        if (hitMob) {
          if (isCrit) {
            this.audio.critHit();
            const p = rayOrigin.clone().addScaledVector(rayDir, 2.0);
            this.spawnBlockShards(p.x, p.y, p.z, ["#facc15", "#fef08a", "#ffffff"], 10);
          }
          this.swingAnim = 0.65;
          return;
        }

        // Otherwise start mining block
        this.isMining = true;
        this.mineHitTimer = 0;
      } else if (e.button === 2) {
        // Right click: interact / place / shield block / bow charge
        e.preventDefault();
        const held = this.getHeldItem();
        if (held?.item === "shield") {
          this.isShieldBlocking = true;
          this.swingAnim = 0.2;
          return;
        }
        if (held?.item === "bow" && (this.save.gameMode === "creative" || this.hasItem("arrow"))) {
          this.isBowCharging = true;
          this.bowCharge = 0.15;
          return;
        }
        this.handleRightClick();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.isMining = false;
        this.mineProgress = 0;
        this.crackMesh.visible = false;
      } else if (e.button === 2) {
        this.isShieldBlocking = false;
        if (this.isBowCharging) {
          const charge = this.bowCharge;
          this.isBowCharging = false;
          this.bowCharge = 0;
          const held = this.getHeldItem();
          if (held?.item === "bow" && (this.save.gameMode === "creative" || this.hasItem("arrow"))) {
            if (this.save.gameMode === "survival") {
              this.consumeItem("arrow", 1);
            }
            const { origin: eyeOrigin, dir: rayDir } = this.getAimRay();
            const origin = eyeOrigin.clone().addScaledVector(rayDir, 0.4);
            const speed = 18 + charge * 22;
            this.mobManager.shootArrow(origin, rayDir, "player", speed);
            this.audio.bowShoot();
            this.swingAnim = 0.55;
          }
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!this.isPointerLocked || this.inputBlocked) return;

      const zoomScale = this.isZooming ? Math.max(0.2, this.zoomFov / this.settings.fov) : 1.0;
      const sens = 0.0022 * this.settings.mouseSensitivity * zoomScale;
      const ySign = this.settings.invertY ? -1 : 1;
      this.player.yaw -= e.movementX * sens;
      this.player.pitch -= e.movementY * sens * ySign;
      const maxPitch = Math.PI / 2 - 0.02;
      this.player.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.player.pitch));
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.isPointerLocked || this.inputBlocked) return;
      const dir = Math.sign(e.deltaY);
      if (this.isZooming) {
        this.zoomFov = THREE.MathUtils.clamp(this.zoomFov + dir * 3, 12, 42);
        return;
      }
      if (e.altKey && this.cameraMode !== "first_person") {
        this.setThirdPersonDistance(this.settings.thirdPersonDistance + dir * 0.4);
        return;
      }
      let next = this.player.selectedSlot + dir;
      if (next < 0) next = 8;
      if (next > 8) next = 0;
      this.selectSlot(next);
    };

    // Multi-touch drag-to-look (coexists cleanly with virtual joystick & action buttons)
    const onTouchStart = (e: TouchEvent) => {
      if (this.inputBlocked || this.isPaused || this.isDead) return;
      this.audio.unlock();
      if (this.lookTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      this.lookTouchId = t.identifier;
      this.lastTouchX = t.clientX;
      this.lastTouchY = t.clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (this.lookTouchId === null || this.inputBlocked || this.isPaused || this.isDead) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.lookTouchId) {
          const dx = t.clientX - this.lastTouchX;
          const dy = t.clientY - this.lastTouchY;
          this.lastTouchX = t.clientX;
          this.lastTouchY = t.clientY;
          const zoomScale = this.isZooming ? Math.max(0.25, this.zoomFov / this.settings.fov) : 1.0;
          const sens = 0.0046 * this.settings.mouseSensitivity * zoomScale;
          const ySign = this.settings.invertY ? -1 : 1;
          this.player.yaw -= dx * sens;
          this.player.pitch -= dy * sens * ySign;
          const maxPitch = Math.PI / 2 - 0.02;
          this.player.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.player.pitch));
          break;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.lookTouchId) {
          this.lookTouchId = null;
          break;
        }
      }
    };

    const onPointerLockChange = () => {
      this.isPointerLocked = document.pointerLockElement === dom;
      if (!this.isPointerLocked) {
        this.isMining = false;
        this.isShieldBlocking = false;
        this.isBowCharging = false;
        this.isZooming = false;
      }
    };

    const onContextMenu = (e: Event) => e.preventDefault();

    const onResize = () => {
      if (this.isDisposed) return;
      const w = dom.clientWidth;
      const h = dom.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    dom.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    dom.addEventListener("wheel", onWheel, { passive: true });
    dom.addEventListener("touchstart", onTouchStart, { passive: true });
    dom.addEventListener("touchmove", onTouchMove, { passive: true });
    dom.addEventListener("touchend", onTouchEnd, { passive: true });
    dom.addEventListener("touchcancel", onTouchEnd, { passive: true });
    document.addEventListener("pointerlockchange", onPointerLockChange);
    dom.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("resize", onResize);

    this.disposeListeners = () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      dom.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("touchend", onTouchEnd);
      dom.removeEventListener("touchcancel", onTouchEnd);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      dom.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("resize", onResize);
    };
  }

  private disposeListeners: () => void = () => {};

  getAimRay(): { origin: THREE.Vector3; dir: THREE.Vector3 } {
    const eyeY = this.player.pos.y + 1.62 + this.sneakEyeOffset;
    const origin = new THREE.Vector3(this.player.pos.x, eyeY, this.player.pos.z);
    const dir = new THREE.Vector3(
      -Math.sin(this.player.yaw) * Math.cos(this.player.pitch),
      Math.sin(this.player.pitch),
      -Math.cos(this.player.yaw) * Math.cos(this.player.pitch),
    ).normalize();
    return { origin, dir };
  }

  selectSlot(index: number) {
    if (index >= 0 && index < 9) {
      if (index !== this.player.selectedSlot) {
        this.vmEquipProgress = 0;
      }
      this.player.selectedSlot = index;
      this.audio.ui();
      this.rebuildViewmodel();
    }
  }

  setCameraMode(mode: CameraMode, notify = true) {
    this.cameraMode = mode;
    this.smoothCamYaw = this.player.yaw;
    this.smoothCamPitch = this.player.pitch;
    this.currentThirdPersonDist = mode === "first_person" ? 0 : this.settings.thirdPersonDistance;
    if (notify) {
      const label =
        mode === "first_person"
          ? "Camera: First Person"
          : mode === "third_person_back"
            ? "Camera: Third Person (Back)"
            : mode === "third_person_shoulder"
              ? "Camera: Over-the-Shoulder"
              : "Camera: Third Person (Front)";
      this.callbacks.onNotification?.(label);
    }
    this.audio.cameraSwitch();
  }

  toggleCameraMode() {
    const order: CameraMode[] = [
      "first_person",
      "third_person_back",
      "third_person_shoulder",
      "third_person_front",
    ];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next, true);
  }

  toggleCinematicMode() {
    this.cinematicMode = !this.cinematicMode;
    this.smoothCamYaw = this.player.yaw;
    this.smoothCamPitch = this.player.pitch;
    this.audio.ui();
    this.callbacks.onNotification?.(
      this.cinematicMode ? "Cinematic Smooth Camera: ON (F6)" : "Cinematic Smooth Camera: OFF",
    );
  }

  toggleHudHidden() {
    this.hudHidden = !this.hudHidden;
    this.audio.ui();
    if (!this.hudHidden) {
      this.callbacks.onNotification?.("HUD visible");
    }
  }

  setZooming(active: boolean) {
    this.isZooming = active;
    if (active) this.zoomFov = 22;
  }

  setInputBlocked(blocked: boolean) {
    this.inputBlocked = blocked;
    if (blocked) {
      this.keys = {};
      this.isMining = false;
      this.isShieldBlocking = false;
      this.isBowCharging = false;
      this.isZooming = false;
      this.player.sprinting = false;
      this.lookTouchId = null;
    }
  }

  requestPointerLock() {
    try {
      const p = this.container.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  private probeThirdPersonDistance(anchor: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    if (right.lengthSq() > 1e-4) right.normalize();
    else right.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const pad = 0.2;
    const offsets = [
      new THREE.Vector3(0, 0, 0),
      right.clone().multiplyScalar(pad),
      right.clone().multiplyScalar(-pad),
      up.clone().multiplyScalar(pad),
      up.clone().multiplyScalar(-pad),
    ];

    let safeDist = maxDist;
    const testP = new THREE.Vector3();
    for (let d = 0.35; d <= maxDist; d += 0.12) {
      let blocked = false;
      for (const off of offsets) {
        testP.copy(anchor).addScaledVector(dir, d).add(off);
        const blk = this.world.getBlock(Math.floor(testP.x), Math.floor(testP.y), Math.floor(testP.z));
        if (blk !== BLOCK.AIR && blk !== BLOCK.WATER && BLOCK_DEFS[blk]?.solid && !BLOCK_DEFS[blk]?.transparent) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        safeDist = Math.max(0.35, d - 0.18);
        break;
      }
    }
    return safeDist;
  }

  executeCommand(raw: string): { success: boolean; message: string } {
    const trimmed = raw.trim();
    if (!trimmed) return { success: false, message: "" };

    if (!trimmed.startsWith("/")) {
      const msg = `<Steve> ${trimmed}`;
      this.callbacks.onChatMessage?.({
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: msg,
        type: "chat",
      });
      this.audio.chatPop();
      return { success: true, message: msg };
    }

    const parts = trimmed.slice(1).split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    this.audio.chatPop();

    switch (cmd) {
      case "help":
      case "?": {
        const helpLines = [
          "--- Available Commands ---",
          "/gamemode <survival|creative> - Change game mode",
          "/time set <day|noon|night|midnight> - Set time of day",
          "/weather <clear|rain|thunder> - Set atmospheric weather",
          "/tp <x> <y> <z> - Teleport coordinates",
          "/give <item_id> [count] - Add items to inventory",
          "/heal - Full health & hunger recovery",
          "/kill - Slay the player",
          "/seed - Display world seed",
          "/clear - Clear inventory",
          "/xp <add|set> <amount> - Modify player XP or level",
          "/dimension <overworld|nether> - Travel between dimensions",
          "/spawn <mob> [profession] - Spawn any mob (villager, enderman, iron_golem, etc.)",
        ];
        helpLines.forEach((line) => {
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: line,
            type: "system",
          });
        });
        return { success: true, message: helpLines.join("\n") };
      }

      case "dimension": {
        const dim = args[0]?.toLowerCase();
        if (dim === "nether" || dim === "overworld") {
          this.teleportDimension(dim);
          const msg = `Teleported to dimension: ${dim.toUpperCase()}`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          return { success: true, message: msg };
        }
        const err = "Usage: /dimension <overworld|nether>";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }

      case "spawn": {
        const entity = args[0]?.toLowerCase();
        const validMobs = ["zombie", "skeleton", "creeper", "pig", "cow", "sheep", "pigman", "ghast", "villager", "enderman", "iron_golem"];
        if (entity && validMobs.includes(entity)) {
          const px = this.player.pos.x - Math.sin(this.player.yaw) * 2.5;
          const pz = this.player.pos.z - Math.cos(this.player.yaw) * 2.5;
          const prof = entity === "villager" ? ((args[1]?.toLowerCase() || "farmer") as any) : undefined;
          this.mobManager.spawnMob(entity as any, px, this.player.pos.y, pz, prof);
          const msg = `Spawned ${entity.toUpperCase()}${prof ? ` (${prof})` : ""} at ${px.toFixed(1)}, ${this.player.pos.y.toFixed(1)}, ${pz.toFixed(1)}`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          return { success: true, message: msg };
        }
        const err = "Usage: /spawn <zombie|skeleton|creeper|pig|cow|sheep|pigman|ghast|villager|enderman|iron_golem> [profession]";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }

      case "gamemode": {
        const modeArg = args[0]?.toLowerCase();
        let mode: GameModeId = "survival";
        if (modeArg === "creative" || modeArg === "1" || modeArg === "c") mode = "creative";
        else if (modeArg === "survival" || modeArg === "0" || modeArg === "s") mode = "survival";
        else {
          const err = "Usage: /gamemode <survival|creative>";
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        this.save.gameMode = mode;
        if (mode === "creative") {
          this.player.health = 20;
          this.player.hunger = 20;
        } else {
          this.player.flying = false;
        }
        const msg = `Set game mode to ${mode.toUpperCase()} Mode`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        this.callbacks.onNotification?.(msg);
        return { success: true, message: msg };
      }

      case "time": {
        if (args[0]?.toLowerCase() === "set") {
          const val = args[1]?.toLowerCase();
          let ticks = 6000;
          if (val === "day") ticks = 1000;
          else if (val === "noon") ticks = 6000;
          else if (val === "sunset" || val === "dusk") ticks = 12000;
          else if (val === "night") ticks = 13500;
          else if (val === "midnight") ticks = 18000;
          else if (!isNaN(Number(val))) ticks = parseInt(val, 10);
          else {
            const err = "Usage: /time set <day|noon|night|midnight|<ticks>>";
            this.callbacks.onChatMessage?.({
              id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              text: err,
              type: "error",
            });
            return { success: false, message: err };
          }
          this.save.dayTime = ticks % 24000;
          const msg = `Set the time to ${ticks}`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          this.callbacks.onNotification?.(msg);
          return { success: true, message: msg };
        }
        const err = "Usage: /time set <day|noon|night|midnight|<ticks>>";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }

      case "weather": {
        const type = args[0]?.toLowerCase();
        if (type === "clear" || type === "rain" || type === "thunder") {
          this.setWeather(type);
          const msg = `Set the weather to ${type}`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          this.callbacks.onNotification?.(msg);
          return { success: true, message: msg };
        }
        const err = "Usage: /weather <clear|rain|thunder>";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }

      case "tp":
      case "teleport": {
        if (args.length < 3) {
          const err = "Usage: /tp <x> <y> <z>";
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        const tx = parseFloat(args[0]);
        const ty = parseFloat(args[1]);
        const tz = parseFloat(args[2]);
        if (isNaN(tx) || isNaN(ty) || isNaN(tz)) {
          const err = "Invalid coordinates.";
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        this.player.pos.set(tx, ty, tz);
        this.player.vel.set(0, 0, 0);
        this.updateLoadedChunks(true);
        const msg = `Teleported Steve to ${tx.toFixed(1)}, ${ty.toFixed(1)}, ${tz.toFixed(1)}`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        this.callbacks.onNotification?.(msg);
        return { success: true, message: msg };
      }

      case "give": {
        const itemId = args[0] as ItemId;
        const count = args[1] ? Math.max(1, parseInt(args[1], 10)) : 1;
        if (!ITEMS[itemId]) {
          const err = `Unknown item '${args[0]}'. See /help or creative catalog.`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        this.addItem(itemId, count);
        const msg = `Gave ${count} [${ITEMS[itemId].name}] to Steve`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        this.callbacks.onNotification?.(msg);
        return { success: true, message: msg };
      }

      case "heal": {
        this.player.health = 20;
        this.player.hunger = 20;
        this.player.saturation = 20;
        const msg = "Healed Steve to full health and hunger!";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        this.callbacks.onNotification?.(msg);
        return { success: true, message: msg };
      }

      case "kill": {
        this.player.health = 0;
        this.isDead = true;
        this.audio.hurt();
        this.callbacks.onDeath();
        const msg = "Steve fell out of the world.";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "system",
        });
        return { success: true, message: msg };
      }

      case "seed": {
        const msg = `World Seed: ${this.save.seed}`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "system",
        });
        return { success: true, message: msg };
      }

      case "clear": {
        this.player.inventory = {};
        this.player.hotbar = Array(9).fill(null);
        this.rebuildViewmodel();
        const msg = "Cleared player inventory and hotbar.";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        return { success: true, message: msg };
      }

      case "summon": {
        const mobName = (args[0] || "wolf").toLowerCase() as MobEntity["type"];
        const valid: MobEntity["type"][] = [
          "wolf",
          "zombie",
          "skeleton",
          "creeper",
          "pig",
          "cow",
          "sheep",
          "villager",
          "iron_golem",
          "enderman",
          "spider",
          "blaze",
          "pigman",
          "ghast",
        ];
        if (!valid.includes(mobName)) {
          const err = `Unknown mob '${args[0]}'. Try: wolf, pig, cow, sheep, zombie, skeleton, creeper, villager, iron_golem`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        const fwd = this.getAimRay().dir.setY(0).normalize();
        const sx = this.player.pos.x + fwd.x * 3.5;
        const sz = this.player.pos.z + fwd.z * 3.5;
        this.mobManager.spawnMob(mobName, sx, this.player.pos.y + 0.5, sz);
        const msg = `Summoned ${mobName} ahead of Steve.`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          type: "command",
        });
        this.callbacks.onNotification?.(msg);
        return { success: true, message: msg };
      }

      case "xp": {
        const sub = args[0]?.toLowerCase();
        const amt = parseInt(args[1], 10);
        if (isNaN(amt)) {
          const err = "Usage: /xp <add|set> <amount>";
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: err,
            type: "error",
          });
          return { success: false, message: err };
        }
        if (sub === "add") {
          this.addXp(amt);
          const msg = `Added ${amt} XP to player.`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          return { success: true, message: msg };
        } else if (sub === "set") {
          this.player.level = Math.max(0, amt);
          this.player.xp = 0;
          const msg = `Set player level to ${amt}.`;
          this.callbacks.onChatMessage?.({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: msg,
            type: "command",
          });
          return { success: true, message: msg };
        }
        const err = "Usage: /xp <add|set> <amount>";
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }

      default: {
        const err = `Unknown command: /${cmd}. Type /help for available commands.`;
        this.callbacks.onChatMessage?.({
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: err,
          type: "error",
        });
        return { success: false, message: err };
      }
    }
  }

  // --------------------------------------------------------------------------
  // FIRST-PERSON VIEWMODEL
  // --------------------------------------------------------------------------
  rebuildViewmodel() {
    if (this.heldItemMesh) {
      this.viewmodelGroup.remove(this.heldItemMesh);
      this.heldItemMesh = null;
    }

    const held = this.getHeldItem();
    const group = new THREE.Group();

    if (!held) {
      // Empty Hand
      const armGeo = new THREE.BoxGeometry(0.14, 0.44, 0.14);
      const armMat = new THREE.MeshLambertMaterial({ color: 0xc8926b });
      const arm = new THREE.Mesh(armGeo, armMat);
      arm.position.set(0.28, -0.26, -0.42);
      arm.rotation.set(-0.25, -0.2, 0.1);
      group.add(arm);
    } else {
      const def = ITEMS[held.item];
      if ((def?.category === "tool" || def?.category === "weapon") && def.tool) {
        // 3D Tool Model (Pickaxe / Axe / Shovel)
        const toolGroup = new THREE.Group();
        const isEnchanted = !!(held?.enchantments && Object.keys(held.enchantments).length > 0);
        const makeMat = (col: number) =>
          new THREE.MeshLambertMaterial({
            color: col,
            emissive: isEnchanted ? new THREE.Color(0x7b1fa2) : new THREE.Color(0x000000),
            emissiveIntensity: isEnchanted ? 0.75 : 0,
          });

        // Wooden handle
        const handleGeo = new THREE.BoxGeometry(0.035, 0.44, 0.035);
        const handleMat = new THREE.MeshLambertMaterial({ color: 0x825329 });
        const handle = new THREE.Mesh(handleGeo, handleMat);
        handle.position.set(0, -0.04, 0);
        toolGroup.add(handle);

        if (def.tool.kind === "pickaxe") {
          // Central crosshead
          const headCenter = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.055, 0.045),
            makeMat(def.tool.headColor)
          );
          headCenter.position.set(0, 0.17, 0);
          toolGroup.add(headCenter);

          // Left curved tip
          const leftTip = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.05, 0.04),
            makeMat(def.tool.tipColor)
          );
          leftTip.position.set(-0.075, 0.155, 0);
          leftTip.rotation.z = 0.28;
          toolGroup.add(leftTip);

          // Right curved tip
          const rightTip = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.05, 0.04),
            makeMat(def.tool.tipColor)
          );
          rightTip.position.set(0.075, 0.155, 0);
          rightTip.rotation.z = -0.28;
          toolGroup.add(rightTip);
        } else if (def.tool.kind === "sword") {
          const blade = new THREE.Mesh(
            new THREE.BoxGeometry(0.065, 0.42, 0.025),
            makeMat(def.tool.headColor)
          );
          blade.position.set(0, 0.22, 0);
          toolGroup.add(blade);

          const tip = new THREE.Mesh(
            new THREE.BoxGeometry(0.075, 0.06, 0.03),
            makeMat(def.tool.tipColor)
          );
          tip.position.set(0, 0.44, 0);
          toolGroup.add(tip);

          const guard = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.045, 0.045),
            new THREE.MeshLambertMaterial({ color: 0x5a3d24 })
          );
          guard.position.set(0, 0.02, 0);
          toolGroup.add(guard);

          const pommel = new THREE.Mesh(
            new THREE.BoxGeometry(0.055, 0.05, 0.05),
            makeMat(def.tool.headColor)
          );
          pommel.position.set(0, -0.24, 0);
          toolGroup.add(pommel);
        } else if (def.tool.kind === "bow") {
          const bowCurved = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 0.46, 0.06),
            new THREE.MeshLambertMaterial({ color: 0x6e451f })
          );
          bowCurved.position.set(0, 0.05, 0);
          toolGroup.add(bowCurved);

          const stringMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.015, 0.48, 0.015),
            new THREE.MeshBasicMaterial({ color: 0xffffff })
          );
          stringMesh.position.set(0, 0.05, -0.06);
          toolGroup.add(stringMesh);
        } else if (def.tool.kind === "hoe") {
          const hoeHead = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.05, 0.04),
            makeMat(def.tool.headColor)
          );
          hoeHead.position.set(0.04, 0.18, 0);
          toolGroup.add(hoeHead);
        } else if (def.tool.kind === "axe") {
          const axeHead = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.15, 0.045),
            makeMat(def.tool.headColor)
          );
          axeHead.position.set(0.05, 0.16, 0);
          toolGroup.add(axeHead);
        } else {
          const shovelHead = new THREE.Mesh(
            new THREE.BoxGeometry(0.09, 0.16, 0.035),
            makeMat(def.tool.headColor)
          );
          shovelHead.position.set(0, 0.17, 0);
          toolGroup.add(shovelHead);
        }

        toolGroup.position.set(0.36, -0.25, -0.58);
        toolGroup.rotation.set(-0.34, -0.52, 0.24);
        group.add(toolGroup);
      } else if (def?.blockId !== undefined) {
        if (def.blockId === BLOCK.TORCH) {
          // 3D Torch
          const torchGroup = new THREE.Group();
          const stickGeo = new THREE.BoxGeometry(0.04, 0.28, 0.04);
          const stickMat = new THREE.MeshLambertMaterial({ color: 0x7a4e28 });
          const stick = new THREE.Mesh(stickGeo, stickMat);
          torchGroup.add(stick);

          const flameGeo = new THREE.BoxGeometry(0.06, 0.07, 0.06);
          const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
          const flame = new THREE.Mesh(flameGeo, flameMat);
          flame.position.set(0, 0.14, 0);
          torchGroup.add(flame);

          torchGroup.position.set(0.28, -0.2, -0.38);
          torchGroup.rotation.set(0.1, -0.3, 0.15);
          group.add(torchGroup);
        } else {
          // Mini 3D Block Cube
          const cubeGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
          const cubeMat = new THREE.MeshLambertMaterial({
            color: new THREE.Color(def.color || "#888888"),
          });
          const cube = new THREE.Mesh(cubeGeo, cubeMat);
          cube.position.set(0.29, -0.23, -0.42);
          cube.rotation.set(0.2, -0.5, 0.15);
          group.add(cube);
        }
      } else if (def?.food) {
        // 3D Food Item
        const foodGroup = new THREE.Group();
        if (held.item === "apple") {
          const apple = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshLambertMaterial({ color: 0xd92626 }));
          foodGroup.add(apple);
          const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.03), new THREE.MeshLambertMaterial({ color: 0x5a3d24 }));
          stem.position.set(0, 0.09, 0);
          foodGroup.add(stem);
        } else if (held.item === "bread") {
          const bread = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.13), new THREE.MeshLambertMaterial({ color: 0xba7c38 }));
          foodGroup.add(bread);
        } else {
          const meat = new THREE.Mesh(
            new THREE.BoxGeometry(0.19, 0.07, 0.14),
            new THREE.MeshLambertMaterial({ color: new THREE.Color(def.color || "#993333") })
          );
          foodGroup.add(meat);
        }
        foodGroup.position.set(0.28, -0.22, -0.38);
        foodGroup.rotation.set(0.2, -0.4, 0.2);
        group.add(foodGroup);
      } else if (held.item === "shield") {
        // 3D Wooden & Iron Shield
        const shieldGroup = new THREE.Group();
        const woodBoard = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.44, 0.045),
          new THREE.MeshLambertMaterial({ color: 0x8a5a3a }),
        );
        shieldGroup.add(woodBoard);
        const ironBoss = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.14, 0.065),
          new THREE.MeshLambertMaterial({ color: 0xb0b8c4 }),
        );
        shieldGroup.add(ironBoss);
        shieldGroup.position.set(0.24, -0.2, -0.38);
        shieldGroup.rotation.set(0.08, -0.45, 0.06);
        group.add(shieldGroup);
      } else if (held.item.startsWith("potion_") || held.item === "glass_bottle") {
        // 3D Glass Bottle / Potion Flask
        const flask = new THREE.Group();
        const liquidColor = def?.color || "#94a3b8";
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.13, 0.15, 0.13),
          new THREE.MeshLambertMaterial({
            color: new THREE.Color(liquidColor),
            emissive: held.item !== "glass_bottle" && held.item !== "potion_water" ? new THREE.Color(liquidColor) : new THREE.Color(0x000000),
            emissiveIntensity: 0.35,
            transparent: true,
            opacity: held.item === "glass_bottle" ? 0.55 : 0.9,
          }),
        );
        flask.add(body);
        const neck = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.07, 0.07),
          new THREE.MeshLambertMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.75 }),
        );
        neck.position.set(0, 0.1, 0);
        flask.add(neck);
        const cork = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.04, 0.06),
          new THREE.MeshLambertMaterial({ color: 0x78350f }),
        );
        cork.position.set(0, 0.14, 0);
        flask.add(cork);
        flask.position.set(0.28, -0.21, -0.38);
        flask.rotation.set(0.15, -0.4, 0.1);
        group.add(flask);
      } else if (held.item === "firework_rocket") {
        const rocket = new THREE.Group();
        const tube = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.24, 0.08),
          new THREE.MeshLambertMaterial({ color: 0xdc2626 }),
        );
        rocket.add(tube);
        const cone = new THREE.Mesh(
          new THREE.BoxGeometry(0.1, 0.08, 0.1),
          new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
        );
        cone.position.set(0, 0.15, 0);
        rocket.add(cone);
        rocket.position.set(0.28, -0.2, -0.38);
        rocket.rotation.set(0.25, -0.4, 0.15);
        group.add(rocket);
      } else if (held.item === "ender_pearl" || held.item === "eye_of_ender") {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 10, 10),
          new THREE.MeshLambertMaterial({
            color: new THREE.Color(def?.color || "#059669"),
            emissive: new THREE.Color(held.item === "eye_of_ender" ? 0x10b981 : 0x0f766e),
            emissiveIntensity: 0.5,
          }),
        );
        orb.position.set(0.28, -0.21, -0.38);
        group.add(orb);
      } else {
        // Material Item (Coal, Diamond, Ingot)
        const itemGeo = new THREE.BoxGeometry(0.14, 0.14, 0.04);
        const itemMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(def?.color || 0xdddddd) });
        const mesh = new THREE.Mesh(itemGeo, itemMat);
        mesh.position.set(0.28, -0.22, -0.38);
        mesh.rotation.set(0.3, -0.4, 0.2);
        group.add(mesh);
      }
    }

    this.heldItemMesh = group;
    this.viewmodelGroup.add(this.heldItemMesh);
  }

  // --------------------------------------------------------------------------
  // RAYCASTING & BLOCK TARGETING
  // --------------------------------------------------------------------------
  private updateTargeting() {
    const { origin: rayOrigin, dir: rayDir } = this.getAimRay();

    const maxDist = 5.2;
    const step = 0.04;
    let dist = 0;
    const current = rayOrigin.clone();

    let hit: { x: number; y: number; z: number; block: BlockNum } | null = null;
    let prevBlockX = Math.floor(current.x);
    let prevBlockY = Math.floor(current.y);
    let prevBlockZ = Math.floor(current.z);

    while (dist < maxDist) {
      current.addScaledVector(rayDir, step);
      dist += step;

      const bx = Math.floor(current.x);
      const by = Math.floor(current.y);
      const bz = Math.floor(current.z);

      if (bx !== prevBlockX || by !== prevBlockY || bz !== prevBlockZ) {
        const b = this.world.getBlock(bx, by, bz);
        if (b !== BLOCK.AIR && b !== BLOCK.WATER) {
          hit = { x: bx, y: by, z: bz, block: b };
          // Calculate normal from difference
          this.targetNormal.set(prevBlockX - bx, prevBlockY - by, prevBlockZ - bz);
          break;
        }
        prevBlockX = bx;
        prevBlockY = by;
        prevBlockZ = bz;
      }
    }

    if (hit) {
      this.targetBlock = hit;
      this.highlightBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      this.highlightBox.visible = true;

      this.crackMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.targetBlock = null;
      this.highlightBox.visible = false;
      this.crackMesh.visible = false;
      this.mineProgress = 0;
    }

    const lookedMob = this.mobManager.findLookedAtMob(rayOrigin, rayDir, 6.5);
    if (lookedMob && (!hit || rayOrigin.distanceTo(lookedMob.pos) <= dist)) {
      this.targetMob = lookedMob;
    } else {
      this.targetMob = null;
    }
  }

  // --------------------------------------------------------------------------
  // MINING & BREAKING
  // --------------------------------------------------------------------------
  private updateMining(dt: number) {
    if (!this.isMining || !this.targetBlock) {
      this.mineProgress = 0;
      this.crackMesh.visible = false;
      return;
    }

    const { x, y, z, block } = this.targetBlock;
    const def = BLOCK_DEFS[block];
    if (!def || def.unbreakable) {
      this.mineProgress = 0;
      this.crackMesh.visible = false;
      return;
    }

    // Creative mode: instant break
    if (this.save.gameMode === "creative") {
      this.breakTargetBlock(x, y, z, block);
      this.isMining = false;
      return;
    }

    // Tool speed multiplier
    const held = this.getHeldItem();
    let speed = 1.0;
    if (held) {
      const itemDef = ITEMS[held.item];
      if (itemDef?.tool) {
        if (itemDef.tool.kind === def.preferredTool) {
          speed = itemDef.tool.speed;
        } else {
          speed = 1.2;
        }
      }
      if (held.enchantments?.efficiency) {
        speed *= 1.0 + held.enchantments.efficiency * 0.35;
      }
    }

    // In water penalty if not on ground
    if (this.player.headInWater && !this.player.onGround) {
      speed *= 0.5;
    }

    const breakTime = Math.max(0.12, def.hardness / speed);
    this.mineProgress += dt / breakTime;

    // Play hit sound periodically
    this.mineHitTimer += dt;
    if (this.mineHitTimer > 0.24) {
      this.mineHitTimer = 0;
      this.audio.hitBlock(def.sound);
      this.spawnBlockShards(x, y, z, def.shards, 3);
    }

    // Update crack stages (0, 1, 2)
    const stage = Math.min(2, Math.floor(this.mineProgress * 3));
    this.crackMesh.material = this.atlas.crackMaterials[stage];
    this.crackMesh.visible = true;

    // Swing arm
    this.swingAnim = Math.sin(this.mineProgress * Math.PI * 8) * 0.45;

    if (this.mineProgress >= 1.0) {
      this.breakTargetBlock(x, y, z, block);
      this.mineProgress = 0;
      this.crackMesh.visible = false;
    }
  }

  private breakTargetBlock(x: number, y: number, z: number, block: BlockNum) {
    const def = BLOCK_DEFS[block];
    this.audio.breakBlock(def.sound);
    this.spawnBlockShards(x, y, z, def.shards, 16);

    // Remove block
    this.world.setBlock(x, y, z, BLOCK.AIR);
    this.markBlockDirty(x, y, z);
    this.activeCrops.delete(`${x},${y},${z}`);

    // Give drop in survival mode
    if (this.save.gameMode === "survival") {
      const held = this.getHeldItem();
      const isOre =
        block === BLOCK.COAL_ORE ||
        block === BLOCK.DIAMOND_ORE ||
        block === BLOCK.REDSTONE_ORE ||
        block === BLOCK.NETHER_QUARTZ_ORE ||
        block === BLOCK.LAPIS_ORE;
      let dropCount = 1;
      if (held?.enchantments?.fortune && isOre) {
        dropCount = 1 + Math.floor(Math.random() * (held.enchantments.fortune + 1));
      }

      if (block === BLOCK.WHEAT_3) {
        this.spawnDroppedItem("wheat", 1, x + 0.5, y + 0.5, z + 0.5);
        this.spawnDroppedItem("seeds", 1 + Math.floor(Math.random() * 3), x + 0.5, y + 0.5, z + 0.5);
        this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 1);
      } else if (def.drop) {
        this.spawnDroppedItem(def.drop, dropCount, x + 0.5, y + 0.5, z + 0.5);
      }
      if (block === BLOCK.COAL_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 1);
      else if (block === BLOCK.IRON_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 2);
      else if (block === BLOCK.GOLD_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 3);
      else if (block === BLOCK.DIAMOND_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 5);
      else if (block === BLOCK.REDSTONE_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 4);
      else if (block === BLOCK.NETHER_QUARTZ_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 3);
      else if (block === BLOCK.LAPIS_ORE) this.spawnXpOrbs(x + 0.5, y + 0.5, z + 0.5, 4);
    }

    // Recheck targeting
    this.updateTargeting();
  }

  // --------------------------------------------------------------------------
  // RIGHT CLICK / PLACEMENT / INTERACTION
  // --------------------------------------------------------------------------
  private handleRightClick() {
    const held = this.getHeldItem();
    const heldDef = held ? ITEMS[held.item] : null;

    // 1) Bow Shooting
    if (held?.item === "bow") {
      const hasArrow = this.save.gameMode === "creative" || this.hasItem("arrow");
      if (hasArrow) {
        if (this.save.gameMode === "survival") {
          this.consumeItem("arrow", 1);
        }
        const { origin: eyeOrigin, dir: rayDir } = this.getAimRay();
        const origin = eyeOrigin.clone().addScaledVector(rayDir, 0.4);
        this.mobManager.shootArrow(origin, rayDir, "player");
        this.audio.bowShoot();
        this.swingAnim = 0.55;
        return;
      }
    }

    // 1.5) Ender Pearl Throwing
    if (held?.item === "ender_pearl") {
      if (this.save.gameMode === "survival") {
        this.consumeHeldItem(1);
      }
      const { origin: eyeOrigin, dir: rayDir } = this.getAimRay();
      const origin = eyeOrigin.clone().addScaledVector(rayDir, 0.4);
      this.mobManager.shootEnderPearl(origin, rayDir);
      this.audio.jump();
      this.swingAnim = 0.5;
      return;
    }

    // 1.8) Eye of Ender
    if (held?.item === "eye_of_ender") {
      if (this.targetBlock && this.targetBlock.block === BLOCK.END_PORTAL_FRAME) {
        const { x, y, z } = this.targetBlock;
        this.world.setBlock(x, y, z, BLOCK.END_PORTAL_FRAME_EYE);
        this.markBlockDirty(x, y, z);
        this.audio.breakBlock("glass");
        this.spawnBlockShards(x, y + 1, z, ["#059669", "#10b981", "#34d399"], 14);
        if (this.save.gameMode === "survival") {
          this.consumeHeldItem(1);
        }
        this.checkAndActivateEndPortal(x, y, z);
        this.swingAnim = 0.5;
        return;
      } else {
        if (this.save.gameMode === "survival") {
          this.consumeHeldItem(1);
        }
        this.throwEyeOfEnder();
        this.swingAnim = 0.5;
        return;
      }
    }

    // 2) Food consumption
    if (heldDef?.food) {
      if (this.player.hunger < 20 || heldDef.food.alwaysEdible) {
        this.player.hunger = Math.min(20, this.player.hunger + heldDef.food.nutrition);
        this.player.saturation = Math.min(20, this.player.saturation + heldDef.food.saturation);
        this.audio.eatChomp();
        this.swingAnim = 0.55;
        if (this.save.gameMode === "survival") {
          this.consumeHeldItem(1);
        }
        return;
      }
    }

    // 2.2) Potion Drinking
    if (held?.item && held.item.startsWith("potion_")) {
      this.drinkPotion(held.item);
      this.swingAnim = 0.55;
      return;
    }

    // 2.3) Water Bottle filling
    if (held?.item === "glass_bottle" && this.targetBlock && this.targetBlock.block === BLOCK.WATER) {
      if (this.save.gameMode === "survival") {
        this.consumeHeldItem(1);
        this.addItem("potion_water", 1);
      }
      this.audio.splash();
      this.callbacks.onNotification?.("Filled Water Bottle!");
      this.swingAnim = 0.5;
      return;
    }

    // 2.4) Firework Rocket Boost while gliding
    if (held?.item === "firework_rocket" && this.isGliding) {
      if (this.save.gameMode === "survival") {
        this.consumeHeldItem(1);
      }
      const { dir: rayDir } = this.getAimRay();
      this.player.vel.addScaledVector(rayDir, 16);
      this.cameraShake = Math.max(this.cameraShake, 0.08);
      this.audio.fireworkLaunch();
      this.spawnBlockShards(this.player.pos.x, this.player.pos.y, this.player.pos.z, ["#ef4444", "#3b82f6", "#eab308", "#10b981"], 24);
      this.swingAnim = 0.5;
      return;
    }

    // 2.5) Armor Equipping from hotbar
    if (heldDef?.armor) {
      if (this.equipArmor(heldDef.id)) {
        this.swingAnim = 0.45;
        return;
      }
    }

    // 2.7) Mob interaction (Villager Trading & Wolf Taming / Commands)
    const { origin, dir: rayDir } = this.getAimRay();
    const clickedMob = this.mobManager.interactRaycast(origin, rayDir);
    if (clickedMob?.type === "wolf") {
      if (!clickedMob.tamed && held?.item === "bone") {
        if (this.save.gameMode === "survival") {
          this.consumeHeldItem(1);
        }
        this.swingAnim = 0.45;
        if (this.mobManager.tameWolf(clickedMob)) {
          this.spawnBlockShards(clickedMob.pos.x - 0.5, clickedMob.pos.y + 0.7, clickedMob.pos.z - 0.5, ["#ef4444", "#fca5a5", "#ffffff"], 12);
          this.callbacks.onNotification?.("You tamed a loyal Wolf! Right-click to Sit / Follow.");
        } else {
          this.spawnBlockShards(clickedMob.pos.x - 0.5, clickedMob.pos.y + 0.7, clickedMob.pos.z - 0.5, ["#374151", "#6b7280"], 6);
          this.audio.wolfBark();
        }
        return;
      }
      if (clickedMob.tamed) {
        if (
          (held?.item === "raw_porkchop" ||
            held?.item === "cooked_porkchop" ||
            held?.item === "raw_beef" ||
            held?.item === "cooked_beef") &&
          clickedMob.health < clickedMob.maxHealth
        ) {
          if (this.save.gameMode === "survival") this.consumeHeldItem(1);
          clickedMob.health = Math.min(clickedMob.maxHealth, clickedMob.health + 6);
          this.audio.eatChomp();
          this.spawnBlockShards(clickedMob.pos.x - 0.5, clickedMob.pos.y + 0.7, clickedMob.pos.z - 0.5, ["#ef4444", "#f87171"], 8);
          this.swingAnim = 0.4;
          return;
        }
        clickedMob.sitting = !clickedMob.sitting;
        this.audio.wolfBark();
        this.callbacks.onNotification?.(clickedMob.sitting ? "Wolf is sitting." : "Wolf is following you!");
        this.swingAnim = 0.35;
        return;
      }
    }
    if (clickedMob?.type === "villager") {
      if (this.isPointerLocked) document.exitPointerLock();
      this.audio.villagerHrmm();
      const toPlayer = this.player.pos.clone().sub(clickedMob.pos);
      clickedMob.yaw = Math.atan2(toPlayer.x, toPlayer.z);
      this.callbacks.onOpenTrading?.(clickedMob);
      return;
    }

    if (!this.targetBlock) return;
    const { x, y, z, block } = this.targetBlock;

    // 3) Workstation check: Crafting Table opens crafting UI
    if (block === BLOCK.CRAFTING_TABLE) {
      if (this.isPointerLocked) document.exitPointerLock();
      this.callbacks.onOpenCrafting(true);
      return;
    }

    // 3.5) Dragon Egg teleportation
    if (block === BLOCK.DRAGON_EGG) {
      const dx = (Math.random() > 0.5 ? 1 : -1) * (2 + Math.floor(Math.random() * 3));
      const dz = (Math.random() > 0.5 ? 1 : -1) * (2 + Math.floor(Math.random() * 3));
      this.world.setBlock(x, y, z, BLOCK.AIR);
      this.markBlockDirty(x, y, z);
      this.world.setBlock(x + dx, y, z + dz, BLOCK.DRAGON_EGG);
      this.markBlockDirty(x + dx, y, z + dz);
      this.audio.portalTravel();
      this.spawnBlockShards(x, y + 0.5, z, ["#581c87", "#7e22ce", "#c084fc"], 16);
      this.swingAnim = 0.45;
      return;
    }

    // 4) Chest check: opens Chest modal
    if (block === BLOCK.CHEST) {
      if (this.isPointerLocked) document.exitPointerLock();
      this.audio.chestToggle(true);
      this.callbacks.onOpenChest?.(`${x},${y},${z}`);
      return;
    }

    // 5) Furnace check: opens Furnace modal
    if (block === BLOCK.FURNACE) {
      if (this.isPointerLocked) document.exitPointerLock();
      this.callbacks.onOpenFurnace?.(`${x},${y},${z}`);
      return;
    }

    // 5.5) Enchanting Table check: opens Enchanting modal
    if (block === BLOCK.ENCHANTING_TABLE) {
      if (this.isPointerLocked) document.exitPointerLock();
      let bookshelfCount = 0;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = -1; dy <= 1; dy++) {
            if (dx === 0 && dz === 0) continue;
            if (this.world.getBlock(x + dx, y + dy, z + dz) === BLOCK.BOOKSHELF) {
              bookshelfCount++;
            }
          }
        }
      }
      bookshelfCount = Math.min(15, bookshelfCount);
      this.audio.spellBookOpen();
      this.callbacks.onOpenEnchanting?.(bookshelfCount);
      return;
    }

    // 5.6) Brewing Stand check: opens Brewing modal
    if (block === BLOCK.BREWING_STAND) {
      if (this.isPointerLocked) document.exitPointerLock();
      this.callbacks.onOpenBrewing?.(`${x},${y},${z}`);
      return;
    }

    // 6) Bed check: sleep through the night
    if (block === BLOCK.BED) {
      const isNight = this.save.dayTime > 12500 && this.save.dayTime < 23500;
      if (isNight) {
        this.audio.sleepChime();
        this.save.dayTime = 0; // Morning sunrise!
        this.save.player.spawnPos = [x, y + 1, z];
        this.callbacks.onNotification?.("You slept through the night. Respawn point set!");
      } else {
        this.callbacks.onNotification?.("You can only sleep at night!");
      }
      return;
    }

    // 7) Door toggle (supports opening/closing both halves of a 2-block door!)
    if (block === BLOCK.WOOD_DOOR || block === BLOCK.WOOD_DOOR_OPEN) {
      this.toggleDoorAt(x, y, z);
      this.swingAnim = 0.5;
      return;
    }

    // 7.5) Lever toggle
    if (block === BLOCK.LEVER) {
      this.toggleLever(x, y, z);
      return;
    }

    // 8) Hoe tilling on Grass or Dirt -> Farmland
    if (heldDef?.tool?.kind === "hoe" && (block === BLOCK.GRASS || block === BLOCK.DIRT)) {
      this.world.setBlock(x, y, z, BLOCK.FARMLAND);
      this.markBlockDirty(x, y, z);
      this.audio.place("grass");
      this.swingAnim = 0.55;
      return;
    }

    // 9) Seeds on Farmland
    if (held?.item === "seeds" && (block === BLOCK.FARMLAND || block === BLOCK.FARMLAND_MOIST)) {
      if (this.world.getBlock(x, y + 1, z) === BLOCK.AIR) {
        this.world.setBlock(x, y + 1, z, BLOCK.WHEAT_0);
        this.markBlockDirty(x, y + 1, z);
        this.activeCrops.add(`${x},${y + 1},${z}`);
        this.audio.place("grass");
        if (this.save.gameMode === "survival") {
          this.consumeHeldItem(1);
        }
        this.swingAnim = 0.5;
        return;
      }
    }

    // 9.5) Bone Meal on Crops
    if (
      held?.item === "bone_meal" &&
      (block === BLOCK.WHEAT_0 || block === BLOCK.WHEAT_1 || block === BLOCK.WHEAT_2)
    ) {
      const nextCrop = (block === BLOCK.WHEAT_2 ? BLOCK.WHEAT_3 : block + 1) as BlockNum;
      this.world.setBlock(x, y, z, nextCrop);
      this.markBlockDirty(x, y, z);
      this.audio.boneMealSparkle();
      this.spawnSparkleParticles(x + 0.5, y + 0.5, z + 0.5);
      if (this.save.gameMode === "survival") {
        this.consumeHeldItem(1);
      }
      this.swingAnim = 0.5;
      return;
    }

    // 9.8) Flint and Steel
    if (held?.item === "flint_and_steel") {
      this.audio.flintAndSteel();
      this.spawnSparkleParticles(x + 0.5, y + 1.2, z + 0.5);
      this.swingAnim = 0.55;
      const ignited = this.tryIgniteNetherPortal(x, y, z);
      if (ignited) {
        this.callbacks.onNotification?.("Nether Portal activated!");
      }
      return;
    }

    // 10) TNT check: right click ignites TNT
    if (block === BLOCK.TNT) {
      this.detonateTNT(x, y, z);
      return;
    }

    // 11) Block Placement
    if (!held) return;

    const itemDef = ITEMS[held.item];
    if (itemDef?.blockId === undefined) return;

    const placeBlockId = itemDef.blockId;
    const nx = this.targetNormal.x;
    const ny = this.targetNormal.y;
    const nz = this.targetNormal.z;
    const px = x + nx;
    const py = y + ny;
    const pz = z + nz;

    if (py < 0 || py >= WORLD_HEIGHT) return;

    // Ensure placement doesn't intersect player AABB (unless torch/wire/lever)
    const isPassableFixture =
      placeBlockId === BLOCK.TORCH ||
      placeBlockId === BLOCK.REDSTONE_WIRE ||
      placeBlockId === BLOCK.LEVER ||
      placeBlockId === BLOCK.REDSTONE_TORCH;

    if (!isPassableFixture) {
      const pBox = new THREE.Box3(
        new THREE.Vector3(this.player.pos.x - 0.3, this.player.pos.y, this.player.pos.z - 0.3),
        new THREE.Vector3(this.player.pos.x + 0.3, this.player.pos.y + 1.8, this.player.pos.z + 0.3),
      );
      const bBox = new THREE.Box3(new THREE.Vector3(px, py, pz), new THREE.Vector3(px + 1, py + 1, pz + 1));
      if (pBox.intersectsBox(bBox)) return;
    }

    // Place block
    this.world.setBlock(px, py, pz, placeBlockId);
    this.markBlockDirty(px, py, pz);

    // Fluid interactions: Water + Lava
    if (placeBlockId === BLOCK.WATER) {
      const neighbors = [
        [px + 1, py, pz], [px - 1, py, pz],
        [px, py + 1, pz], [px, py - 1, pz],
        [px, py, pz + 1], [px, py, pz - 1],
      ];
      for (const [nbx, nby, nbz] of neighbors) {
        if (this.world.getBlock(nbx, nby, nbz) === BLOCK.LAVA) {
          this.world.setBlock(nbx, nby, nbz, BLOCK.OBSIDIAN);
          this.markBlockDirty(nbx, nby, nbz);
          this.audio.steamHiss();
          this.spawnSparkleParticles(nbx + 0.5, nby + 0.8, nbz + 0.5);
        }
      }
    } else if (placeBlockId === BLOCK.LAVA) {
      const neighbors = [
        [px + 1, py, pz], [px - 1, py, pz],
        [px, py + 1, pz], [px, py - 1, pz],
        [px, py, pz + 1], [px, py, pz - 1],
      ];
      for (const [nbx, nby, nbz] of neighbors) {
        if (this.world.getBlock(nbx, nby, nbz) === BLOCK.WATER) {
          this.world.setBlock(px, py, pz, BLOCK.OBSIDIAN);
          this.markBlockDirty(px, py, pz);
          this.audio.steamHiss();
          this.spawnSparkleParticles(px + 0.5, py + 0.8, pz + 0.5);
          break;
        }
      }
    }

    const placeDef = BLOCK_DEFS[placeBlockId];
    this.audio.place(placeDef.sound);

    // Decrement item in survival mode
    if (this.save.gameMode === "survival") {
      this.consumeHeldItem(1);
    }

    // Swing arm
    this.swingAnim = 0.55;

    // Update targeting
    this.updateTargeting();
  }

  private detonateTNT(x: number, y: number, z: number) {
    this.world.setBlock(x, y, z, BLOCK.AIR);
    this.markBlockDirty(x, y, z);

    // Explosion after short fuse
    setTimeout(() => {
      this.audio.explode();
      const radius = 2.8;
      const rx = Math.ceil(radius);

      for (let dx = -rx; dx <= rx; dx++) {
        for (let dy = -rx; dy <= rx; dy++) {
          for (let dz = -rx; dz <= rx; dz++) {
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist <= radius) {
              const bx = x + dx;
              const by = y + dy;
              const bz = z + dz;
              const b = this.world.getBlock(bx, by, bz);
              if (b !== BLOCK.AIR && b !== BLOCK.BEDROCK) {
                const bDef = BLOCK_DEFS[b];
                this.spawnBlockShards(bx, by, bz, bDef.shards, 4);
                this.world.setBlock(bx, by, bz, BLOCK.AIR);
                this.markBlockDirty(bx, by, bz);
              }
            }
          }
        }
      }

      // Check player damage & camera shake from explosion
      const playerDist = this.player.pos.distanceTo(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5));
      if (playerDist < 16.0) {
        const shakeAmt = Math.max(0.05, (1 - playerDist / 16.0) * 0.45);
        this.cameraShake = Math.min(0.6, this.cameraShake + shakeAmt);
      }
      if (playerDist < 6.0) {
        const damage = Math.round((1 - playerDist / 6.0) * 14);
        this.applyDamage(damage);
        // Knockback
        const dir = this.player.pos.clone().sub(new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5)).normalize();
        this.player.vel.addScaledVector(dir, 8.5);
      }
    }, 1200);
  }

  private toggleLever(x: number, y: number, z: number) {
    this.audio.leverToggle(true);
    this.swingAnim = 0.45;

    const neighbors = [
      [x + 1, y, z], [x - 1, y, z],
      [x, y + 1, z], [x, y - 1, z],
      [x, y, z + 1], [x, y, z - 1],
    ];

    let poweredAny = false;
    for (const [nx, ny, nz] of neighbors) {
      const nb = this.world.getBlock(nx, ny, nz);
      if (nb === BLOCK.REDSTONE_LAMP) {
        this.world.setBlock(nx, ny, nz, BLOCK.REDSTONE_LAMP_LIT);
        this.markBlockDirty(nx, ny, nz);
        poweredAny = true;
      } else if (nb === BLOCK.REDSTONE_LAMP_LIT) {
        this.world.setBlock(nx, ny, nz, BLOCK.REDSTONE_LAMP);
        this.markBlockDirty(nx, ny, nz);
        poweredAny = true;
      } else if (nb === BLOCK.TNT) {
        this.detonateTNT(nx, ny, nz);
        poweredAny = true;
      } else if (nb === BLOCK.WOOD_DOOR || nb === BLOCK.WOOD_DOOR_OPEN) {
        this.toggleDoorAt(nx, ny, nz);
        poweredAny = true;
      } else if (nb === BLOCK.REDSTONE_WIRE) {
        this.propagateRedstone(nx, ny, nz);
        poweredAny = true;
      }
    }

    if (!poweredAny) {
      this.callbacks.onNotification?.("Lever flipped! Connect Redstone Wire, Lamp, Door, or TNT.");
    }
  }

  private propagateRedstone(x: number, y: number, z: number) {
    const queue = [[x, y, z]];
    const visited = new Set<string>();
    visited.add(`${x},${y},${z}`);

    while (queue.length > 0 && visited.size < 20) {
      const [cx, cy, cz] = queue.shift()!;
      const neighbors = [
        [cx + 1, cy, cz], [cx - 1, cy, cz],
        [cx, cy, cz + 1], [cx, cy, cz - 1],
        [cx, cy + 1, cz], [cx, cy - 1, cz],
      ];
      for (const [nx, ny, nz] of neighbors) {
        const key = `${nx},${ny},${nz}`;
        if (visited.has(key)) continue;
        visited.add(key);

        const blk = this.world.getBlock(nx, ny, nz);
        if (blk === BLOCK.REDSTONE_WIRE) {
          queue.push([nx, ny, nz]);
        } else if (blk === BLOCK.REDSTONE_LAMP) {
          this.world.setBlock(nx, ny, nz, BLOCK.REDSTONE_LAMP_LIT);
          this.markBlockDirty(nx, ny, nz);
        } else if (blk === BLOCK.REDSTONE_LAMP_LIT) {
          this.world.setBlock(nx, ny, nz, BLOCK.REDSTONE_LAMP);
          this.markBlockDirty(nx, ny, nz);
        } else if (blk === BLOCK.TNT) {
          this.detonateTNT(nx, ny, nz);
        } else if (blk === BLOCK.WOOD_DOOR || blk === BLOCK.WOOD_DOOR_OPEN) {
          this.toggleDoorAt(nx, ny, nz);
        }
      }
    }
  }

  private toggleDoorAt(x: number, y: number, z: number) {
    const cur = this.world.getBlock(x, y, z);
    if (cur !== BLOCK.WOOD_DOOR && cur !== BLOCK.WOOD_DOOR_OPEN) return;
    const opening = cur === BLOCK.WOOD_DOOR;
    const nextBlock = opening ? BLOCK.WOOD_DOOR_OPEN : BLOCK.WOOD_DOOR;
    this.world.setBlock(x, y, z, nextBlock);
    this.markBlockDirty(x, y, z);
    for (const dy of [-1, 1]) {
      const adj = this.world.getBlock(x, y + dy, z);
      if (adj === BLOCK.WOOD_DOOR || adj === BLOCK.WOOD_DOOR_OPEN) {
        this.world.setBlock(x, y + dy, z, nextBlock);
        this.markBlockDirty(x, y + dy, z);
      }
    }
    this.audio.doorToggle(opening);
  }

  tryIgniteNetherPortal(clickedX: number, clickedY: number, clickedZ: number): boolean {
    const candidates = [
      [clickedX, clickedY + 1, clickedZ],
      [clickedX, clickedY, clickedZ],
      [clickedX + this.targetNormal.x, clickedY + this.targetNormal.y, clickedZ + this.targetNormal.z],
    ];

    for (const [px, py, pz] of candidates) {
      // Check X-axis frame (width along X, height along Y)
      for (let ox = -1; ox <= 0; ox++) {
        for (let oy = 0; oy >= -2; oy--) {
          const ix = px + ox;
          const iy = py + oy;
          const iz = pz;

          const b0 = this.world.getBlock(ix, iy - 1, iz);
          const b1 = this.world.getBlock(ix + 1, iy - 1, iz);
          const t0 = this.world.getBlock(ix, iy + 3, iz);
          const t1 = this.world.getBlock(ix + 1, iy + 3, iz);
          const l0 = this.world.getBlock(ix - 1, iy, iz);
          const l1 = this.world.getBlock(ix - 1, iy + 1, iz);
          const l2 = this.world.getBlock(ix - 1, iy + 2, iz);
          const r0 = this.world.getBlock(ix + 2, iy, iz);
          const r1 = this.world.getBlock(ix + 2, iy + 1, iz);
          const r2 = this.world.getBlock(ix + 2, iy + 2, iz);

          if (
            b0 === BLOCK.OBSIDIAN && b1 === BLOCK.OBSIDIAN &&
            t0 === BLOCK.OBSIDIAN && t1 === BLOCK.OBSIDIAN &&
            l0 === BLOCK.OBSIDIAN && l1 === BLOCK.OBSIDIAN && l2 === BLOCK.OBSIDIAN &&
            r0 === BLOCK.OBSIDIAN && r1 === BLOCK.OBSIDIAN && r2 === BLOCK.OBSIDIAN
          ) {
            for (let dx = 0; dx < 2; dx++) {
              for (let dy = 0; dy < 3; dy++) {
                this.world.setBlock(ix + dx, iy + dy, iz, BLOCK.NETHER_PORTAL);
                this.markBlockDirty(ix + dx, iy + dy, iz);
              }
            }
            this.audio.portalTravel();
            return true;
          }

          // Check Z-axis frame (width along Z, height along Y)
          const bZ0 = this.world.getBlock(ix, iy - 1, iz);
          const bZ1 = this.world.getBlock(ix, iy - 1, iz + 1);
          const tZ0 = this.world.getBlock(ix, iy + 3, iz);
          const tZ1 = this.world.getBlock(ix, iy + 3, iz + 1);
          const lZ0 = this.world.getBlock(ix, iy, iz - 1);
          const lZ1 = this.world.getBlock(ix, iy + 1, iz - 1);
          const lZ2 = this.world.getBlock(ix, iy + 2, iz - 1);
          const rZ0 = this.world.getBlock(ix, iy, iz + 2);
          const rZ1 = this.world.getBlock(ix, iy + 1, iz + 2);
          const rZ2 = this.world.getBlock(ix, iy + 2, iz + 2);

          if (
            bZ0 === BLOCK.OBSIDIAN && bZ1 === BLOCK.OBSIDIAN &&
            tZ0 === BLOCK.OBSIDIAN && tZ1 === BLOCK.OBSIDIAN &&
            lZ0 === BLOCK.OBSIDIAN && lZ1 === BLOCK.OBSIDIAN && lZ2 === BLOCK.OBSIDIAN &&
            rZ0 === BLOCK.OBSIDIAN && rZ1 === BLOCK.OBSIDIAN && rZ2 === BLOCK.OBSIDIAN
          ) {
            for (let dz = 0; dz < 2; dz++) {
              for (let dy = 0; dy < 3; dy++) {
                this.world.setBlock(ix, iy + dy, iz + dz, BLOCK.NETHER_PORTAL);
                this.markBlockDirty(ix, iy + dy, iz + dz);
              }
            }
            this.audio.portalTravel();
            return true;
          }
        }
      }
    }
    return false;
  }

  buildPortalFrame(world: InfiniteWorld, x: number, y: number, z: number) {
    for (let dx = -1; dx <= 2; dx++) {
      for (let dy = -1; dy <= 3; dy++) {
        const isBorder = dx === -1 || dx === 2 || dy === -1 || dy === 3;
        const targetBlock = isBorder ? BLOCK.OBSIDIAN : BLOCK.NETHER_PORTAL;
        world.setBlock(x + dx, y + dy, z, targetBlock);
      }
    }
    for (let dx = -2; dx <= 3; dx++) {
      for (let dy = 0; dy <= 3; dy++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dz !== 0 || dx < -1 || dx > 2 || dy > 2) {
            const cur = world.getBlock(x + dx, y + dy, z + dz);
            if (cur !== BLOCK.OBSIDIAN && cur !== BLOCK.NETHER_PORTAL) {
              world.setBlock(x + dx, y + dy, z + dz, BLOCK.AIR);
            }
          }
        }
      }
    }
    for (let dx = -2; dx <= 3; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        world.setBlock(x + dx, y - 1, z + dz, BLOCK.OBSIDIAN);
      }
    }
  }

  checkAndActivateEndPortal(startX: number, startY: number, startZ: number) {
    // Scan within 4 blocks for an End Portal Frame ring
    for (let cx = startX - 3; cx <= startX + 3; cx++) {
      for (let cz = startZ - 3; cz <= startZ + 3; cz++) {
        // Test if (cx, startY, cz) is center of a 3x3 portal with 12 frames around it
        let frameCount = 0;
        const coords = [
          [cx - 1, cz - 2], [cx, cz - 2], [cx + 1, cz - 2], // North
          [cx - 1, cz + 2], [cx, cz + 2], [cx + 1, cz + 2], // South
          [cx - 2, cz - 1], [cx - 2, cz], [cx - 2, cz + 1], // West
          [cx + 2, cz - 1], [cx + 2, cz], [cx + 2, cz + 1], // East
        ];
        for (const [fx, fz] of coords) {
          if (this.world.getBlock(fx, startY, fz) === BLOCK.END_PORTAL_FRAME_EYE) {
            frameCount++;
          }
        }
        if (frameCount === 12) {
          // All 12 eyes filled! Fill 3x3 center with END_PORTAL blocks
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
              this.world.setBlock(cx + dx, startY, cz + dz, BLOCK.END_PORTAL);
              this.markBlockDirty(cx + dx, startY, cz + dz);
            }
          }
          this.audio.endPortalActivate();
          this.callbacks.onNotification?.("The End Portal is open! Leap in to face the Dragon!");
          this.spawnBlockShards(cx, startY + 1, cz, ["#020617", "#38bdf8", "#818cf8", "#c084fc"], 36);
          return;
        }
      }
    }
  }

  throwEyeOfEnder() {
    this.audio.endermanTeleport();
    this.callbacks.onNotification?.("The Eye of Ender floats toward the Stronghold...");

    // Target stronghold at chunk (3, 3) -> world (55, 14, 55)
    const target = new THREE.Vector3(55, 14, 55);
    const toStronghold = target.clone().sub(this.player.pos);
    const dist = toStronghold.length();

    if (dist < 12) {
      this.callbacks.onNotification?.("The Stronghold is directly below you!");
      return;
    }

    const dir = new THREE.Vector3(toStronghold.x, 0, toStronghold.z).normalize();
    const eyeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshLambertMaterial({ color: 0x059669, emissive: 0x10b981 }),
    );
    eyeMesh.position.copy(this.player.pos).add(new THREE.Vector3(0, 1.2, 0));
    this.scene.add(eyeMesh);

    let progress = 0;
    const interval = setInterval(() => {
      progress += 0.05;
      eyeMesh.position.x += dir.x * 0.45;
      eyeMesh.position.z += dir.z * 0.45;
      eyeMesh.position.y += Math.sin(progress * Math.PI) * 0.18;

      if (progress >= 1.0) {
        clearInterval(interval);
        this.scene.remove(eyeMesh);
        if (Math.random() < 0.2) {
          this.spawnBlockShards(eyeMesh.position.x, eyeMesh.position.y, eyeMesh.position.z, ["#059669", "#10b981"], 8);
        } else {
          // Drops on ground
          this.addItem("eye_of_ender", 1);
        }
      }
    }, 50);
  }

  teleportDimension(targetDimension: "overworld" | "nether" | "the_end") {
    if (this.currentDimension === targetDimension) return;

    for (const record of this.chunkMeshes.values()) {
      if (record.opaqueMesh) {
        this.scene.remove(record.opaqueMesh);
        record.opaqueMesh.geometry.dispose();
      }
      if (record.waterMesh) {
        this.scene.remove(record.waterMesh);
        record.waterMesh.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();
    this.dirtyChunks.clear();

    if (this.currentDimension === "the_end" && this.dragon) {
      this.dragon.dispose();
      this.dragon = null;
    }

    this.currentDimension = targetDimension;
    this.world = this.currentDimension === "nether" ? this.netherWorld : this.currentDimension === "the_end" ? this.endWorld : this.overworld;
    this.mobManager.world = this.world;
    this.mobManager.mobs.forEach((m) => this.scene.remove(m.group));
    this.mobManager.mobs = [];

    let destX: number;
    let destY: number;
    let destZ: number;

    if (this.currentDimension === "nether") {
      destX = Math.round(this.player.pos.x / 8);
      destZ = Math.round(this.player.pos.z / 8);
      destY = 26;
      this.buildPortalFrame(this.netherWorld, destX, destY, destZ);
      this.callbacks.onNotification?.("Entering the Nether Dimension...");
    } else if (this.currentDimension === "the_end") {
      destX = 20;
      destY = 34;
      destZ = 0;
      this.dragon = new EnderDragonBoss(this.endWorld, this.scene, this.audio, () => this.handleVictory());
      this.callbacks.onNotification?.("Entering The End Dimension. Slay the Ender Dragon!");
    } else {
      destX = Math.round(this.player.pos.x);
      destZ = Math.round(this.player.pos.z);
      if (destX > 150 || destZ > 150 || destX < -150 || destZ < -150) {
        const spawn = this.overworld.findSpawn();
        destX = spawn.x;
        destY = spawn.y;
        destZ = spawn.z;
      } else {
        destY = 34;
      }
      this.callbacks.onNotification?.("Returning to the Overworld...");
    }

    this.player.pos.set(destX + 0.5, destY + 0.1, destZ + 0.5);
    this.player.vel.set(0, 0, 0);
    this.portalCooldown = 4.5;
    this.portalTimer = 0;

    this.updateAtmosphereForDimension();
    this.audio.portalTravel();
    this.updateLoadedChunks(true);
  }

  updateAtmosphereForDimension() {
    if (this.currentDimension === "nether") {
      this.scene.fog = new THREE.FogExp2(0x380b0b, 0.035);
      this.scene.background = new THREE.Color(0x280606);
      (this.skyMesh.material as THREE.MeshBasicMaterial).color.setHex(0x280606);
      this.sunMesh.visible = false;
      this.moonMesh.visible = false;
      this.starsMesh.visible = false;
      if (this.cloudGroup) this.cloudGroup.visible = false;
      this.ambientLight.color.setHex(0xff5533);
      this.ambientLight.intensity = 0.85;
      this.sunLight.color.setHex(0xdd2211);
      this.sunLight.intensity = 0.35;
      if (this.weather !== "clear") {
        this.audio.stopRain();
      }
    } else if (this.currentDimension === "the_end") {
      this.scene.fog = new THREE.FogExp2(0x130a21, 0.022);
      this.scene.background = new THREE.Color(0x090514);
      (this.skyMesh.material as THREE.MeshBasicMaterial).color.setHex(0x070312);
      this.sunMesh.visible = false;
      this.moonMesh.visible = false;
      this.starsMesh.visible = true;
      (this.starsMesh.material as THREE.PointsMaterial).opacity = 0.85;
      if (this.cloudGroup) this.cloudGroup.visible = false;
      this.ambientLight.color.setHex(0xb584b5);
      this.ambientLight.intensity = 0.55;
      this.sunLight.color.setHex(0x8b5cf6);
      this.sunLight.intensity = 0.35;
      if (this.weather !== "clear") {
        this.audio.stopRain();
      }
    } else {
      this.scene.fog = new THREE.FogExp2(0x78a7ff, 0.018);
      this.sunMesh.visible = true;
      this.moonMesh.visible = true;
      this.starsMesh.visible = true;
      if (this.cloudGroup) this.cloudGroup.visible = true;
      this.ambientLight.color.setHex(0xffffff);
      this.ambientLight.intensity = 0.45;
      this.updateDayNightCycle(0);
    }
  }

  handleVictory() {
    this.isVictory = true;
    if (this.isPointerLocked) document.exitPointerLock();
    const chestKey = "0,35,0";
    if (!this.save.chests) this.save.chests = {};
    this.save.chests[chestKey] = [
      { item: "elytra", count: 1 },
      { item: "firework_rocket", count: 64 },
      { item: "dragon_egg", count: 1 },
      { item: "diamond", count: 16 },
      null, null, null, null, null,
    ];
    this.world.setBlock(0, 35, 0, BLOCK.CHEST);
    this.markBlockDirty(0, 35, 0);
    this.callbacks.onVictory?.();
    this.callbacks.onNotification?.("Victory! You have slain the Ender Dragon! Elytra unlocked!");
  }

  spawnSparkleParticles(x: number, y: number, z: number) {
    const greenSparkles = ["#88ff20", "#44ee11", "#aaff44", "#ffffff"];
    this.spawnBlockShards(x - 0.5, y - 0.5, z - 0.5, greenSparkles, 14);
  }

  private updateCrops(dt: number) {
    this.cropTimer += dt;
    if (this.cropTimer < 2.5) return;
    this.cropTimer = 0;

    const cropPositions = Array.from(this.activeCrops);
    for (const posKey of cropPositions) {
      const [x, y, z] = posKey.split(",").map(Number);
      const blk = this.world.getBlock(x, y, z);
      const def = BLOCK_DEFS[blk];

      if (!def?.isCrop) {
        this.activeCrops.delete(posKey);
        continue;
      }

      // Check block below
      const soil = this.world.getBlock(x, y - 1, z);
      if (soil !== BLOCK.FARMLAND && soil !== BLOCK.FARMLAND_MOIST) {
        this.breakTargetBlock(x, y, z, blk);
        this.activeCrops.delete(posKey);
        continue;
      }

      // Check hydration of soil: within 4 horizontal blocks of WATER
      let hasWater = false;
      for (let dx = -4; dx <= 4 && !hasWater; dx++) {
        for (let dz = -4; dz <= 4 && !hasWater; dz++) {
          if (this.world.getBlock(x + dx, y - 1, z + dz) === BLOCK.WATER) {
            hasWater = true;
          }
        }
      }

      if (hasWater && soil === BLOCK.FARMLAND) {
        this.world.setBlock(x, y - 1, z, BLOCK.FARMLAND_MOIST);
        this.markBlockDirty(x, y - 1, z);
      } else if (!hasWater && soil === BLOCK.FARMLAND_MOIST) {
        this.world.setBlock(x, y - 1, z, BLOCK.FARMLAND);
        this.markBlockDirty(x, y - 1, z);
      }

      // Growth chance: faster if soil is moist
      const growthChance = hasWater ? 0.45 : 0.18;
      if (Math.random() < growthChance && blk !== BLOCK.WHEAT_3) {
        const nextCrop = (blk === BLOCK.WHEAT_0 ? BLOCK.WHEAT_1 : blk === BLOCK.WHEAT_1 ? BLOCK.WHEAT_2 : BLOCK.WHEAT_3) as BlockNum;
        this.world.setBlock(x, y, z, nextCrop);
        this.markBlockDirty(x, y, z);
      }
    }
  }

  private updateEnchantingTables(dt: number, now: number) {
    const px = Math.floor(this.player.pos.x);
    const py = Math.floor(this.player.pos.y);
    const pz = Math.floor(this.player.pos.z);
    const radius = 7;

    let nearestTable: { x: number; y: number; z: number; dist: number } | null = null;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dy = -3; dy <= 3; dy++) {
          const bx = px + dx;
          const by = py + dy;
          const bz = pz + dz;
          if (by >= 0 && by < WORLD_HEIGHT && this.world.getBlock(bx, by, bz) === BLOCK.ENCHANTING_TABLE) {
            const dist = Math.hypot(dx, dy, dz);
            if (!nearestTable || dist < nearestTable.dist) {
              nearestTable = { x: bx, y: by, z: bz, dist };
            }
          }
        }
      }
    }

    if (nearestTable) {
      if (!this.spellbookMesh) {
        this.spellbookMesh = this.createSpellbookMesh();
        this.scene.add(this.spellbookMesh);
      }
      this.spellbookMesh.visible = true;
      const bob = Math.sin(now * 0.003) * 0.035;
      this.spellbookMesh.position.set(nearestTable.x + 0.5, nearestTable.y + 0.88 + bob, nearestTable.z + 0.5);

      const angle = Math.atan2(this.player.pos.x - (nearestTable.x + 0.5), this.player.pos.z - (nearestTable.z + 0.5));
      this.spellbookMesh.rotation.y = angle;

      // Spawn drifting runic glyph particles
      this.enchantGlyphTimer += dt;
      if (this.enchantGlyphTimer >= 0.35) {
        this.enchantGlyphTimer = 0;
        const glyphColors = ["#40c4ff", "#80d8ff", "#a7ffeb", "#b388ff", "#ffd54f"];
        const randCol = glyphColors[Math.floor(Math.random() * glyphColors.length)];
        const rx = (Math.random() - 0.5) * 1.6;
        const rz = (Math.random() - 0.5) * 1.6;
        this.shards.push({
          pos: new THREE.Vector3(nearestTable.x + 0.5 + rx, nearestTable.y + 0.8 + Math.random() * 0.4, nearestTable.z + 0.5 + rz),
          vel: new THREE.Vector3(-rx * 0.6, 0.4 + Math.random() * 0.3, -rz * 0.6),
          color: new THREE.Color(randCol),
          life: 0,
          maxLife: 0.9,
          size: 0.1,
        });
      }
    } else {
      if (this.spellbookMesh) {
        this.spellbookMesh.visible = false;
      }
    }
  }

  private createSpellbookMesh(): THREE.Group {
    const bookGroup = new THREE.Group();
    const coverMat = new THREE.MeshLambertMaterial({ color: 0x6e1022 });
    const pageMat = new THREE.MeshLambertMaterial({ color: 0xfaf4e6 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd700 });

    const leftWing = new THREE.Group();
    const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.26), coverMat);
    leftCover.position.set(-0.09, 0, 0);
    leftWing.add(leftCover);

    const leftPages = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.24), pageMat);
    leftPages.position.set(-0.08, 0.025, 0);
    leftWing.add(leftPages);

    leftWing.rotation.z = 0.38;
    bookGroup.add(leftWing);

    const rightWing = new THREE.Group();
    const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.26), coverMat);
    rightCover.position.set(0.09, 0, 0);
    rightWing.add(rightCover);

    const rightPages = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.24), pageMat);
    rightPages.position.set(0.08, 0.025, 0);
    rightWing.add(rightPages);

    rightWing.rotation.z = -0.38;
    bookGroup.add(rightWing);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.27), goldMat);
    spine.position.set(0, -0.015, 0);
    bookGroup.add(spine);

    return bookGroup;
  }

  // --------------------------------------------------------------------------
  // INVENTORY & ITEM MANAGEMENT
  // --------------------------------------------------------------------------
  getHeldItem(): { item: ItemId; count: number; enchantments?: Record<string, number> } | null {
    return this.player.hotbar[this.player.selectedSlot] ?? null;
  }

  consumeHeldItem(count = 1) {
    const slot = this.player.selectedSlot;
    const current = this.player.hotbar[slot];
    if (!current) return;
    current.count -= count;
    if (current.count <= 0) {
      this.player.hotbar[slot] = null;
    }
    this.rebuildViewmodel();
  }

  addItem(item: ItemId, count = 1) {
    // 1) First check existing stack in hotbar
    for (let i = 0; i < 9; i++) {
      const slot = this.player.hotbar[i];
      if (slot && slot.item === item && slot.count < 64) {
        const space = 64 - slot.count;
        const add = Math.min(space, count);
        slot.count += add;
        count -= add;
        if (count <= 0) {
          this.rebuildViewmodel();
          return;
        }
      }
    }

    // 2) Check empty slot in hotbar
    for (let i = 0; i < 9; i++) {
      if (!this.player.hotbar[i]) {
        const add = Math.min(64, count);
        this.player.hotbar[i] = { item, count: add };
        count -= add;
        if (count <= 0) {
          this.rebuildViewmodel();
          return;
        }
      }
    }

    // 3) Add to general inventory map
    this.player.inventory[item] = (this.player.inventory[item] || 0) + count;
    this.rebuildViewmodel();
  }

  hasItem(item: ItemId, count = 1): boolean {
    let total = this.player.inventory[item] || 0;
    for (const slot of this.player.hotbar) {
      if (slot && slot.item === item) total += slot.count;
    }
    return total >= count;
  }

  consumeItem(item: ItemId, count = 1) {
    let remaining = count;
    if (this.player.inventory[item]) {
      const take = Math.min(this.player.inventory[item], remaining);
      this.player.inventory[item] -= take;
      remaining -= take;
      if (this.player.inventory[item] <= 0) {
        delete this.player.inventory[item];
      }
    }
    if (remaining > 0) {
      for (let i = 0; i < 9; i++) {
        const slot = this.player.hotbar[i];
        if (slot && slot.item === item) {
          const take = Math.min(slot.count, remaining);
          slot.count -= take;
          remaining -= take;
          if (slot.count <= 0) {
            this.player.hotbar[i] = null;
          }
          if (remaining <= 0) break;
        }
      }
    }
    this.rebuildViewmodel();
  }

  addItemWithEnchantments(item: ItemId, count = 1, enchantments?: Record<string, number>) {
    if (!enchantments || Object.keys(enchantments).length === 0) {
      this.addItem(item, count);
      return;
    }
    for (let i = 0; i < 9; i++) {
      if (!this.player.hotbar[i]) {
        this.player.hotbar[i] = { item, count: 1, enchantments };
        this.rebuildViewmodel();
        return;
      }
    }
    this.player.inventory[item] = (this.player.inventory[item] || 0) + 1;
    this.rebuildViewmodel();
  }

  moveInventoryToHotbar(item: ItemId, targetSlot?: number) {
    const have = this.player.inventory[item] || 0;
    if (have <= 0) return;

    const take = Math.min(64, have);

    // 1. Try stacking onto existing hotbar slot if no specific slot requested
    if (targetSlot === undefined) {
      for (let i = 0; i < 9; i++) {
        const s = this.player.hotbar[i];
        if (s && s.item === item && s.count < 64 && (!s.enchantments || Object.keys(s.enchantments).length === 0)) {
          const add = Math.min(64 - s.count, take);
          s.count += add;
          this.player.inventory[item] -= add;
          if (this.player.inventory[item] <= 0) delete this.player.inventory[item];
          this.audio.ui();
          this.rebuildViewmodel();
          return;
        }
      }
    }

    // 2. Find target or first empty slot
    let slotIdx = targetSlot ?? this.player.hotbar.findIndex((s) => s === null);
    if (slotIdx < 0 || slotIdx >= 9) {
      slotIdx = this.player.selectedSlot;
    }

    const displaced = this.player.hotbar[slotIdx];
    this.player.hotbar[slotIdx] = { item, count: take };
    this.player.inventory[item] -= take;
    if (this.player.inventory[item] <= 0) delete this.player.inventory[item];

    if (displaced) {
      this.player.inventory[displaced.item] = (this.player.inventory[displaced.item] || 0) + displaced.count;
    }

    this.audio.ui();
    this.rebuildViewmodel();
  }

  moveHotbarToInventory(slotIndex: number) {
    if (slotIndex < 0 || slotIndex >= 9) return;
    const slot = this.player.hotbar[slotIndex];
    if (!slot) return;
    this.player.inventory[slot.item] = (this.player.inventory[slot.item] || 0) + slot.count;
    this.player.hotbar[slotIndex] = null;
    this.audio.ui();
    this.rebuildViewmodel();
  }

  swapHotbarSlots(a: number, b: number) {
    if (a < 0 || a >= 9 || b < 0 || b >= 9 || a === b) return;
    const tmp = this.player.hotbar[a];
    this.player.hotbar[a] = this.player.hotbar[b];
    this.player.hotbar[b] = tmp;
    this.audio.ui();
    this.rebuildViewmodel();
  }

  executeTrade(villagerId: string, tradeIndex: number): boolean {
    const villager = this.mobManager.mobs.find((m) => m.id === villagerId);
    if (!villager || !villager.trades || !villager.trades[tradeIndex]) return false;

    const trade = villager.trades[tradeIndex];
    if (trade.uses >= trade.maxUses) {
      this.audio.villagerNo();
      this.callbacks.onNotification?.("This trade is locked (max uses reached)!");
      return false;
    }

    if (!this.hasItem(trade.in1.item, trade.in1.count)) {
      this.audio.villagerNo();
      this.callbacks.onNotification?.(`Missing ${ITEMS[trade.in1.item]?.name || trade.in1.item}!`);
      return false;
    }
    if (trade.in2 && !this.hasItem(trade.in2.item, trade.in2.count)) {
      this.audio.villagerNo();
      this.callbacks.onNotification?.(`Missing ${ITEMS[trade.in2.item]?.name || trade.in2.item}!`);
      return false;
    }

    this.consumeItem(trade.in1.item, trade.in1.count);
    if (trade.in2) this.consumeItem(trade.in2.item, trade.in2.count);

    this.addItemWithEnchantments(trade.out.item, trade.out.count, trade.out.enchantments);
    trade.uses++;

    this.audio.villagerTrade();
    this.audio.villagerYes();
    this.addXp(trade.xpReward);

    // Green emerald particles around villager
    const pos = villager.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const speed = 0.8 + Math.random() * 0.8;
      this.shards.push({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4)),
        vel: new THREE.Vector3(Math.cos(angle) * speed, 1.2 + Math.random() * 0.8, Math.sin(angle) * speed),
        color: new THREE.Color(Math.random() > 0.4 ? 0x10b981 : 0x34d399),
        life: 0.9,
        maxLife: 0.9,
        size: 0.08,
      });
    }

    this.callbacks.onNotification?.(`Traded for ${trade.out.count}x ${ITEMS[trade.out.item]?.name || trade.out.item}!`);
    return true;
  }

  // --------------------------------------------------------------------------
  // PLAYER PHYSICS, COLLISION & SURVIVAL
  // --------------------------------------------------------------------------
  private updatePlayerPhysics(dt: number) {
    const p = this.player;

    // Movement Vectors based on Yaw
    const forward = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)).normalize();
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)).normalize();

    let moveX = 0;
    let moveZ = 0;
    if (this.keys["KeyW"]) moveZ += 1;
    if (this.keys["KeyS"]) moveZ -= 1;
    if (this.keys["KeyD"]) moveX += 1;
    if (this.keys["KeyA"]) moveX -= 1;

    const moveDir = new THREE.Vector3();
    if (moveZ !== 0 || moveX !== 0) {
      moveDir.addScaledVector(forward, moveZ).addScaledVector(right, moveX).normalize();
    }

    // Check Water Status
    const feetBlock = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y + 0.1), Math.floor(p.pos.z));
    const headBlock = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y + 1.62), Math.floor(p.pos.z));
    const wasInWater = p.inWater;
    p.inWater = feetBlock === BLOCK.WATER;
    p.headInWater = headBlock === BLOCK.WATER;

    if (!wasInWater && p.inWater) {
      this.audio.splash();
      this.spawnBlockShards(Math.floor(p.pos.x), Math.floor(p.pos.y) + 0.6, Math.floor(p.pos.z), ["#60a5fa", "#bae6fd", "#ffffff"], 10);
    }
    if (wasInWater && !p.inWater) {
      this.audio.splash();
      this.spawnBlockShards(Math.floor(p.pos.x), Math.floor(p.pos.y) + 0.4, Math.floor(p.pos.z), ["#bae6fd", "#ffffff"], 6);
    }

    // Check End Portal standing
    const inEndPortal = feetBlock === BLOCK.END_PORTAL || headBlock === BLOCK.END_PORTAL;
    if (inEndPortal && this.portalCooldown <= 0) {
      this.portalCooldown = 4.0;
      if (this.currentDimension === "the_end") {
        this.teleportDimension("overworld");
        this.handleVictory();
      } else {
        this.teleportDimension("the_end");
      }
      return;
    }

    // Check Nether Portal standing
    const inPortal = feetBlock === BLOCK.NETHER_PORTAL || headBlock === BLOCK.NETHER_PORTAL;
    if (this.portalCooldown > 0) {
      this.portalCooldown -= dt;
    }
    if (inPortal && this.portalCooldown <= 0) {
      this.portalTimer += dt;
      if (this.portalTimer >= 2.0) {
        this.portalTimer = 0;
        const targetDim = this.currentDimension === "overworld" ? "nether" : "overworld";
        this.teleportDimension(targetDim);
        return;
      }
    } else if (!inPortal) {
      this.portalTimer = Math.max(0, this.portalTimer - dt * 2.0);
    }

    // Check Lava Status
    const inLava = feetBlock === BLOCK.LAVA || headBlock === BLOCK.LAVA;
    if (inLava) {
      if (this.save.gameMode === "survival" && !this.statusEffects.has("fire_resistance")) {
        this.lavaDamageTimer += dt;
        if (this.lavaDamageTimer >= 0.55) {
          this.lavaDamageTimer = 0;
          this.applyDamage(3);
          this.audio.hurt();
        }
      }
    } else {
      this.lavaDamageTimer = 0;
    }

    // Check Soul Sand underneath
    const groundBlock = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y - 0.2), Math.floor(p.pos.z));
    const onSoulSand = groundBlock === BLOCK.SOUL_SAND && p.onGround;

    // Creative Flight Mode
    if (p.flying) {
      const flySpeed = (p.sprinting ? 18 : 10) * dt;
      p.pos.addScaledVector(moveDir, flySpeed);
      if (this.keys["Space"]) p.pos.y += flySpeed;
      if (this.keys["ShiftLeft"] || this.keys["KeyC"]) p.pos.y -= flySpeed;
      p.vel.set(0, 0, 0);
      p.fallDistance = 0;
      return;
    }

    // Elytra Gliding Toggle & Mechanics
    const hasElytra = this.player.armor.chest === "elytra" || this.hasItem("elytra");
    if (hasElytra && !p.onGround && !p.inWater && !inLava && !p.flying) {
      if (this.keys["Space"] && !this.isGliding && p.vel.y < -0.5) {
        this.isGliding = true;
        this.callbacks.onNotification?.("Gliding with Elytra!");
      }
    }
    if (p.onGround || p.inWater || inLava || p.flying) {
      this.isGliding = false;
    }

    if (this.isGliding) {
      p.fallDistance = 0;
      const lookDir = this.getAimRay().dir;
      const curSpeed = p.vel.length();
      const targetSpeed = THREE.MathUtils.clamp(curSpeed - lookDir.y * 12.0 * dt, 6.0, 24.0);
      p.vel.copy(lookDir.clone().multiplyScalar(targetSpeed));
      p.vel.y = Math.max(-14, p.vel.y - 1.5 * dt);
      if (Math.random() < 0.08) {
        this.audio.elytraWhoosh(targetSpeed / 24);
      }
      this.moveWithCollision(dt);
      return;
    }

    // Walking / Sprinting / Sneaking Speeds
    const isSneaking = (!!this.keys["ShiftLeft"] || !!this.keys["ShiftRight"]) && p.onGround && !p.flying && !p.inWater;
    if (p.hunger <= 6 || isSneaking) {
      p.sprinting = false;
    }
    let baseSpeed = p.inWater ? 2.8 : inLava ? 1.8 : onSoulSand ? 2.2 : p.sprinting ? 6.8 : 4.4;
    if (isSneaking) baseSpeed *= 0.44;
    if (this.statusEffects.has("speed")) baseSpeed *= 1.4;
    if (this.isShieldBlocking) baseSpeed *= 0.65;
    const accel = p.onGround ? 28 : p.inWater ? 12 : 7;
    const targetVelX = moveDir.x * baseSpeed;
    const targetVelZ = moveDir.z * baseSpeed;

    p.vel.x += (targetVelX - p.vel.x) * THREE.MathUtils.clamp(accel * dt, 0, 1);
    p.vel.z += (targetVelZ - p.vel.z) * THREE.MathUtils.clamp(accel * dt, 0, 1);

    const hSpeed = Math.hypot(p.vel.x, p.vel.z);
    if (p.sprinting && hSpeed > 0.5) {
      p.hunger = Math.max(0, p.hunger - 0.08 * dt);
    }

    // Check Ladder
    const ladderBlock = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y + 0.6), Math.floor(p.pos.z));
    const onLadder = ladderBlock === BLOCK.LADDER;

    // Gravity & Vertical Movement
    if (onLadder) {
      p.fallDistance = 0;
      if (this.keys["KeyW"] || this.keys["Space"]) {
        p.vel.y = 3.2;
      } else if (this.keys["KeyS"] || this.keys["ShiftLeft"]) {
        p.vel.y = -2.8;
      } else {
        p.vel.y = 0;
      }
    } else if (p.inWater) {
      // Water Buoyancy
      const waterGravity = -4.5;
      p.vel.y += waterGravity * dt;
      p.vel.y *= 0.88; // water drag
      if (this.keys["Space"]) {
        p.vel.y = 3.2; // swimming up
      }
      if (this.keys["ShiftLeft"]) {
        p.vel.y = -3.0; // diving down
      }
      p.fallDistance = 0;
    } else if (inLava) {
      // Lava viscous buoyancy
      p.vel.y += -3.5 * dt;
      p.vel.y *= 0.76;
      if (this.keys["Space"]) p.vel.y = 2.4;
      p.fallDistance = 0;
    } else {
      // Normal Air Gravity
      const gravity = -24.0;
      p.vel.y += gravity * dt;

      // Slow Falling effect
      if (this.statusEffects.has("slow_falling") && p.vel.y < -2.2) {
        p.vel.y = -2.2;
        p.fallDistance = 0;
      }

      // Jump
      if (this.keys["Space"] && p.onGround) {
        p.vel.y = 8.4;
        p.onGround = false;
        this.audio.jump();
      }

      // Fall Distance Tracking
      if (p.vel.y < 0 && !this.statusEffects.has("slow_falling")) {
        p.fallDistance += -p.vel.y * dt;
      }
    }

    // Apply Velocity with AABB Voxel Collision
    this.moveWithCollision(dt);

    // Head bobbing & footsteps while moving on ground
    if (p.onGround && hSpeed > 0.6) {
      this.walkBob += dt * hSpeed * 2.2;
      if (Math.sin(this.walkBob) < -0.95) {
        const underBlk = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y - 0.25), Math.floor(p.pos.z));
        this.audio.step(p.inWater, BLOCK_DEFS[underBlk]?.sound || "grass");
      }
    }

    // Oxygen & Drowning Mechanics
    if (this.save.gameMode === "survival") {
      if (p.headInWater) {
        p.oxygen = Math.max(0, p.oxygen - dt * 2.0);
        if (p.oxygen <= 0) {
          this.drownTimer += dt;
          if (this.drownTimer >= 1.4) {
            this.drownTimer = 0;
            this.applyDamage(2); // Drowning damage
          }
        }
      } else {
        p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 6.0);
        this.drownTimer = 0;
      }
    }
  }

  private moveWithCollision(dt: number) {
    const p = this.player;
    const radius = 0.3;
    const height = 1.78;

    // Separate axes resolution: Y, then X, then Z
    // 1) Y movement
    const dy = p.vel.y * dt;
    const targetY = p.pos.y + dy;

    if (dy < 0) {
      // Moving down: check ground
      const minX = Math.floor(p.pos.x - radius);
      const maxX = Math.floor(p.pos.x + radius);
      const minZ = Math.floor(p.pos.z - radius);
      const maxZ = Math.floor(p.pos.z + radius);
      const checkY = Math.floor(targetY);

      let landed = false;
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const b = this.world.getBlock(x, checkY, z);
          if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) {
            landed = true;
            break;
          }
        }
        if (landed) break;
      }

      if (landed) {
        // Tactile landing camera dip proportional to impact speed
        if (!p.onGround && p.vel.y < -3.5) {
          this.landingDip = Math.min(0.28, -p.vel.y * 0.016);
          if (p.vel.y < -11) {
            this.cameraShake = Math.min(0.35, this.cameraShake + 0.14);
          }
        }
        // Fall damage calculation on landing
        if (this.save.gameMode === "survival" && p.fallDistance > 3.4) {
          const damage = Math.floor((p.fallDistance - 3.4) * 1.5);
          if (damage > 0) {
            this.applyDamage(damage);
          }
        }
        p.fallDistance = 0;
        p.pos.y = checkY + 1.0;
        p.vel.y = 0;
        p.onGround = true;
      } else {
        p.pos.y = targetY;
        p.onGround = false;
      }
    } else if (dy > 0) {
      // Moving up: check ceiling
      const minX = Math.floor(p.pos.x - radius);
      const maxX = Math.floor(p.pos.x + radius);
      const minZ = Math.floor(p.pos.z - radius);
      const maxZ = Math.floor(p.pos.z + radius);
      const checkY = Math.floor(targetY + height);

      let hitCeil = false;
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const b = this.world.getBlock(x, checkY, z);
          if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) {
            hitCeil = true;
            break;
          }
        }
        if (hitCeil) break;
      }

      if (hitCeil) {
        p.pos.y = checkY - height - 0.001;
        p.vel.y = 0;
      } else {
        p.pos.y = targetY;
      }
    }

    const sneakClamp = !!this.keys["ShiftLeft"] && p.onGround && !p.inWater;

    // 2) X movement with stepping & sneak edge guard
    const dx = p.vel.x * dt;
    if (dx !== 0) {
      const nextX = p.pos.x + dx;
      if (!this.checkPlayerCollisionAt(nextX, p.pos.y, p.pos.z, radius, height)) {
        if (!sneakClamp || this.hasSolidSupportAt(nextX, p.pos.y, p.pos.z, radius)) {
          p.pos.x = nextX;
        } else {
          p.vel.x = 0;
        }
      } else if (p.onGround && !this.checkPlayerCollisionAt(nextX, p.pos.y + 0.55, p.pos.z, radius, height)) {
        // Step up
        p.pos.x = nextX;
        p.pos.y += 0.55;
      } else {
        p.vel.x = 0;
      }
    }

    // 3) Z movement with stepping & sneak edge guard
    const dz = p.vel.z * dt;
    if (dz !== 0) {
      const nextZ = p.pos.z + dz;
      if (!this.checkPlayerCollisionAt(p.pos.x, p.pos.y, nextZ, radius, height)) {
        if (!sneakClamp || this.hasSolidSupportAt(p.pos.x, p.pos.y, nextZ, radius)) {
          p.pos.z = nextZ;
        } else {
          p.vel.z = 0;
        }
      } else if (p.onGround && !this.checkPlayerCollisionAt(p.pos.x, p.pos.y + 0.55, nextZ, radius, height)) {
        // Step up
        p.pos.z = nextZ;
        p.pos.y += 0.55;
      } else {
        p.vel.z = 0;
      }
    }

    // Void fall check
    if (p.pos.y < -12) {
      if (this.save.gameMode === "survival") {
        this.applyDamage(20); // Fatal void damage
      } else {
        p.pos.set(0.5, 34, 0.5);
        p.vel.set(0, 0, 0);
      }
    }
  }

  private hasSolidSupportAt(px: number, py: number, pz: number, radius: number): boolean {
    const checkY = Math.floor(py - 0.15);
    const minX = Math.floor(px - radius);
    const maxX = Math.floor(px + radius);
    const minZ = Math.floor(pz - radius);
    const maxZ = Math.floor(pz + radius);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const b = this.world.getBlock(x, checkY, z);
        if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) return true;
      }
    }
    return false;
  }

  private checkPlayerCollisionAt(px: number, py: number, pz: number, radius: number, height: number): boolean {
    const minX = Math.floor(px - radius);
    const maxX = Math.floor(px + radius);
    const minY = Math.floor(py);
    const maxY = Math.floor(py + height);
    const minZ = Math.floor(pz - radius);
    const maxZ = Math.floor(pz + radius);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const b = this.world.getBlock(x, y, z);
          if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) {
            return true;
          }
        }
      }
    }
    return false;
  }

  applyDamage(amount: number, isFire = false) {
    if (this.save.gameMode === "creative" || this.isDead) return;
    if (isFire && this.statusEffects.has("fire_resistance")) return;

    // Shield blocking
    if (this.isShieldBlocking) {
      this.audio.shieldBlock();
      this.callbacks.onNotification?.("Blocked attack with Shield!");
      this.spawnBlockShards(this.player.pos.x, this.player.pos.y + 1.0, this.player.pos.z, ["#e5e7eb", "#9ca3af", "#f59e0b"], 8);
      return;
    }

    // Apply Armor reduction (up to 80% reduction for 20 armor points) + Protection enchantment
    const armorPoints = this.getArmorPoints();
    let protBonus = 0;
    if (this.save.player.armorEnchantments) {
      for (const slotKey of ["head", "chest", "legs", "feet"] as const) {
        const prot = this.save.player.armorEnchantments[slotKey]?.protection;
        if (prot) protBonus += prot * 0.04;
      }
    }
    const reduction = Math.min(0.88, armorPoints * 0.04 + protBonus);
    const finalAmount = Math.max(1, Math.round(amount * (1 - reduction)));

    this.player.health = Math.max(0, this.player.health - finalAmount);
    this.audio.hurt();
    this.hurtFlash = true;
    this.hurtTilt = (Math.random() > 0.5 ? 1 : -1) * 0.12;
    this.cameraShake = Math.min(0.45, this.cameraShake + 0.16);
    this.lastHurtTime = performance.now();

    if (this.player.health <= 0) {
      this.isDead = true;
      if (this.isPointerLocked) document.exitPointerLock();
      this.callbacks.onDeath();
    }
  }

  enchantItem(
    slotIndex: number,
    enchantmentId: EnchantmentId,
    level: number,
    xpLevelCost: number,
    lapisCost: number,
  ): boolean {
    if (this.player.level < xpLevelCost && this.save.gameMode !== "creative") {
      this.callbacks.onNotification?.("Not enough XP levels to enchant!");
      return false;
    }
    if (!this.hasItem("item_lapis", lapisCost) && this.save.gameMode !== "creative") {
      this.callbacks.onNotification?.(`Requires ${lapisCost} Lapis Lazuli!`);
      return false;
    }

    if (this.save.gameMode !== "creative") {
      this.consumeItem("item_lapis", lapisCost);
      this.player.level = Math.max(0, this.player.level - xpLevelCost);
    }

    const slot = this.player.hotbar[slotIndex];
    if (slot) {
      slot.enchantments = { ...(slot.enchantments || {}), [enchantmentId]: level };
    }

    this.audio.enchant();
    const eyeY = this.player.pos.y + 1.2;
    this.spawnBlockShards(this.player.pos.x, eyeY, this.player.pos.z, ["#aa33ff", "#40c4ff", "#ffd700", "#ffffff"], 24);
    this.rebuildViewmodel();
    this.saveCurrentWorld();
    return true;
  }

  respawn() {
    this.isDead = false;
    this.player.health = this.player.maxHealth;
    this.player.hunger = this.player.maxHunger;
    this.player.oxygen = this.player.maxOxygen;
    if (this.save.player?.spawnPos) {
      this.player.pos.set(this.save.player.spawnPos[0], this.save.player.spawnPos[1], this.save.player.spawnPos[2]);
    } else {
      const sp = this.world.findSpawn();
      this.player.pos.set(sp.x, sp.y, sp.z);
    }
    this.player.vel.set(0, 0, 0);
    this.player.fallDistance = 0;
    this.updateLoadedChunks(true);
    try {
      const p = this.container.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  // --------------------------------------------------------------------------
  // DROPPED 3D ITEM ENTITIES
  // --------------------------------------------------------------------------
  spawnDroppedItem(item: ItemId, count: number, x: number, y: number, z: number) {
    if (count <= 0) return;
    if (this.droppedItems.length >= 56) {
      const oldest = this.droppedItems.shift();
      if (oldest) {
        this.addItem(oldest.item, oldest.count);
        this.scene.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }

    const def = ITEMS[item];
    const isBlock = def?.blockId !== undefined;
    const size = isBlock ? 0.28 : 0.22;
    const geo = isBlock
      ? new THREE.BoxGeometry(size, size, size)
      : new THREE.BoxGeometry(size, size, 0.07);
    const mat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(def?.color || "#cccccc"),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    this.droppedItems.push({
      mesh,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3((Math.random() - 0.5) * 3.4, 3.6 + Math.random() * 1.4, (Math.random() - 0.5) * 3.4),
      item,
      count,
      age: 0,
      pickupDelay: 0.28,
    });
  }

  private updateDroppedItems(dt: number) {
    const target = this.player.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
    const nowSec = performance.now() * 0.004;

    for (let i = this.droppedItems.length - 1; i >= 0; i--) {
      const drop = this.droppedItems[i];
      drop.age += dt;
      drop.pickupDelay = Math.max(0, drop.pickupDelay - dt);

      if (drop.age > 120 || drop.pos.y < -15) {
        this.scene.remove(drop.mesh);
        drop.mesh.geometry.dispose();
        (drop.mesh.material as THREE.Material).dispose();
        this.droppedItems.splice(i, 1);
        continue;
      }

      const dist = drop.pos.distanceTo(target);
      if (drop.pickupDelay <= 0 && dist < 2.6) {
        const pullDir = target.clone().sub(drop.pos).normalize();
        drop.pos.addScaledVector(pullDir, 9.5 * dt);
        if (dist < 0.85) {
          this.addItem(drop.item, drop.count);
          this.audio.itemPickup();
          this.scene.remove(drop.mesh);
          drop.mesh.geometry.dispose();
          (drop.mesh.material as THREE.Material).dispose();
          this.droppedItems.splice(i, 1);
          continue;
        }
      } else {
        // Gravity + voxel floor settle
        drop.vel.y -= 18.0 * dt;
        const nextPos = drop.pos.clone().addScaledVector(drop.vel, dt);
        const under = this.world.getBlock(Math.floor(nextPos.x), Math.floor(nextPos.y - 0.14), Math.floor(nextPos.z));
        if (under !== BLOCK.AIR && under !== BLOCK.WATER && BLOCK_DEFS[under]?.solid && drop.vel.y <= 0) {
          nextPos.y = Math.floor(nextPos.y - 0.14) + 1.18;
          drop.vel.y = 0;
          drop.vel.x *= 0.72;
          drop.vel.z *= 0.72;
        }
        drop.pos.copy(nextPos);
      }

      drop.mesh.position.set(
        drop.pos.x,
        drop.pos.y + Math.sin(nowSec + i) * 0.06,
        drop.pos.z,
      );
      drop.mesh.rotation.y += dt * 2.2;
    }
  }

  // --------------------------------------------------------------------------
  // PARTICLE SYSTEM
  // --------------------------------------------------------------------------
  private spawnBlockShards(bx: number, by: number, bz: number, hexPalette: string[], count = 8) {
    if (!hexPalette || hexPalette.length === 0) return;
    for (let i = 0; i < count; i++) {
      const hex = hexPalette[Math.floor(Math.random() * hexPalette.length)];
      this.shards.push({
        pos: new THREE.Vector3(bx + 0.2 + Math.random() * 0.6, by + 0.2 + Math.random() * 0.6, bz + 0.2 + Math.random() * 0.6),
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3 + 1, (Math.random() - 0.5) * 4),
        color: new THREE.Color(hex),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        size: 0.08 + Math.random() * 0.08,
      });
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const p = this.shards[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.shards.splice(i, 1);
        continue;
      }
      p.vel.y -= 16.0 * dt; // gravity
      p.pos.addScaledVector(p.vel, dt);
    }

    const count = this.shards.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const s = this.shards[i];
      positions[i * 3] = s.pos.x;
      positions[i * 3 + 1] = s.pos.y;
      positions[i * 3 + 2] = s.pos.z;
      colors[i * 3] = s.color.r;
      colors[i * 3 + 1] = s.color.g;
      colors[i * 3 + 2] = s.color.b;
    }

    this.shardGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.shardGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }

  // --------------------------------------------------------------------------
  // MAIN LOOP
  // --------------------------------------------------------------------------
  private loop(now: number) {
    if (this.isDisposed) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.1);
    this.lastFrameTime = now;

    // FPS calculation
    this.frameCount++;
    if (now - this.lastFpsCalc > 500) {
      this.fpsCounter = Math.round((this.frameCount * 1000) / (now - this.lastFpsCalc));
      this.frameCount = 0;
      this.lastFpsCalc = now;
    }

    if (!this.isPaused && !this.isDead) {
      // 1) Update Player Physics
      this.updatePlayerPhysics(dt);

      // 2) Update Camera Transform, YXZ Orientation, Smooth Modes, Collisions & Tactile Juice
      const isSneakingNow =
        (!!this.keys["ShiftLeft"] || !!this.keys["ShiftRight"]) &&
        this.player.onGround &&
        !this.player.flying &&
        !this.player.inWater;
      const targetSneak = isSneakingNow ? -0.26 : 0;
      this.sneakEyeOffset = THREE.MathUtils.lerp(this.sneakEyeOffset, targetSneak, Math.min(1, dt * 14));

      // Recover landing impact dip & trauma shake smoothly
      this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, Math.min(1, dt * 11));
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.45);
      const shakeMag = this.cameraShake * this.cameraShake * 0.45;
      const shakeX = shakeMag > 0.0005 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
      const shakeY = shakeMag > 0.0005 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
      const shakeRoll = shakeMag > 0.0005 ? (Math.random() - 0.5) * shakeMag * 0.5 : 0;

      // Subtle strafe banking roll (only when moving laterally on desktop/mobile)
      const strafeInput = (this.keys["KeyA"] ? 1 : 0) - (this.keys["KeyD"] ? 1 : 0);
      const targetStrafeTilt = this.cameraMode === "first_person" && !this.isZooming ? strafeInput * 0.018 : 0;
      this.strafeTilt = THREE.MathUtils.lerp(this.strafeTilt, targetStrafeTilt, Math.min(1, dt * 9));

      // Head bobbing respecting View Bobbing toggle
      const bobY =
        this.settings.viewBobbing && this.player.onGround
          ? Math.sin(this.walkBob) * (this.player.sprinting ? 0.055 : 0.036)
          : 0;
      const eyeY = this.player.pos.y + 1.62 + this.sneakEyeOffset - this.landingDip + bobY;
      const eyePos = new THREE.Vector3(this.player.pos.x, eyeY, this.player.pos.z);

      // Smooth Cinematic Camera inertia (F6)
      if (this.cinematicMode) {
        const smooth = Math.min(1, dt * 4.5);
        this.smoothCamYaw = THREE.MathUtils.lerp(this.smoothCamYaw, this.player.yaw, smooth);
        this.smoothCamPitch = THREE.MathUtils.lerp(this.smoothCamPitch, this.player.pitch, smooth);
      } else {
        this.smoothCamYaw = this.player.yaw;
        this.smoothCamPitch = this.player.pitch;
      }

      this.hurtTilt = THREE.MathUtils.lerp(this.hurtTilt, 0, Math.min(1, dt * 10));
      if (this.isBowCharging) {
        if (this.getHeldItem()?.item !== "bow") {
          this.isBowCharging = false;
          this.bowCharge = 0;
        } else {
          this.bowCharge = Math.min(1, this.bowCharge + dt * 1.15);
        }
      }

      // Dynamic FOV (Zoom overrides with silky spring, respects dynamicFov setting)
      const hSpeedNow = Math.hypot(this.player.vel.x, this.player.vel.z);
      let targetFov = this.settings.fov;
      if (this.isZooming) {
        targetFov = this.zoomFov;
      } else {
        if (this.settings.dynamicFov) {
          if (this.isGliding) targetFov += 12;
          else if (this.player.sprinting && hSpeedNow > 4.2) targetFov += 8;
          else if (this.statusEffects.has("speed") && hSpeedNow > 3.5) targetFov += 6;
          if (this.player.headInWater) targetFov -= 6;
        }
        if (this.isBowCharging) targetFov -= this.bowCharge * 12;
      }
      if (Math.abs(this.currentFov - targetFov) > 0.04) {
        const fovRate = this.isZooming ? 12 : 8;
        this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * fovRate));
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      this.camera.rotation.order = "YXZ";
      if (this.cameraMode === "first_person") {
        this.camera.position.set(eyePos.x + shakeX, eyePos.y + shakeY, eyePos.z);
        this.camera.rotation.set(
          this.smoothCamPitch,
          this.smoothCamYaw,
          this.hurtTilt + this.strafeTilt + shakeRoll,
          "YXZ",
        );
        this.viewmodelGroup.visible = !this.isZooming && !this.hudHidden;
        this.playerModel.group.visible = false;
      } else {
        this.viewmodelGroup.visible = false;
        this.playerModel.group.visible = true;

        this.playerModel.group.position.copy(this.player.pos);
        this.playerModel.group.rotation.set(0, this.player.yaw, 0, "YXZ");

        this.playerModel.updateArmor(this.player.armor);
        const held = this.getHeldItem();
        this.playerModel.updateHeldItem(held?.item ?? null);

        const isMoving = hSpeedNow > 0.15 && this.player.onGround;
        this.playerModel.animate(isMoving, this.walkBob, this.swingAnim, this.player.pitch, this.isGliding, isSneakingNow);

        const forward = new THREE.Vector3(
          -Math.sin(this.smoothCamYaw) * Math.cos(this.smoothCamPitch),
          Math.sin(this.smoothCamPitch),
          -Math.cos(this.smoothCamYaw) * Math.cos(this.smoothCamPitch),
        ).normalize();
        const right = new THREE.Vector3(Math.cos(this.smoothCamYaw), 0, -Math.sin(this.smoothCamYaw)).normalize();

        // Anchor point (over-the-shoulder offsets cleanly to player's right!)
        const anchor = eyePos.clone();
        let desiredDist = this.settings.thirdPersonDistance;
        let camDir = forward.clone().negate();

        if (this.cameraMode === "third_person_shoulder") {
          anchor.addScaledVector(right, 0.72);
          anchor.y += 0.14;
          desiredDist = Math.max(2.1, this.settings.thirdPersonDistance * 0.72);
          camDir = forward.clone().negate();
        } else if (this.cameraMode === "third_person_front") {
          camDir = forward.clone();
        }

        // 5-point near-plane probe: pull in instantly on walls, ease back out smoothly!
        const safeDist = this.probeThirdPersonDistance(anchor, camDir, desiredDist);
        if (safeDist < this.currentThirdPersonDist) {
          this.currentThirdPersonDist = safeDist;
        } else {
          this.currentThirdPersonDist = THREE.MathUtils.lerp(
            this.currentThirdPersonDist,
            safeDist,
            Math.min(1, dt * 7),
          );
        }

        const camPos = anchor.clone().addScaledVector(camDir, this.currentThirdPersonDist);
        this.camera.position.set(camPos.x + shakeX, camPos.y + shakeY, camPos.z);

        if (this.cameraMode === "third_person_front") {
          this.camera.rotation.set(
            -this.smoothCamPitch,
            this.smoothCamYaw + Math.PI,
            this.hurtTilt * 0.6 + shakeRoll,
            "YXZ",
          );
        } else {
          this.camera.rotation.set(
            this.smoothCamPitch,
            this.smoothCamYaw,
            this.hurtTilt * 0.6 + shakeRoll,
            "YXZ",
          );
        }
      }

      // 3) Update Atmosphere & Lights
      this.updateDayNightCycle(dt);

      // 4) Update Target Block Raycasting
      this.updateTargeting();

      // 5) Update Mining Process
      this.updateMining(dt);

      // 6) Dynamic Chunk Loading
      this.updateLoadedChunks();

      // 7) Particles, Water Shimmer, Sprint Footsteps & Torch/Bubble Ambience
      this.atlas.waterMaterial.opacity = 0.69 + Math.sin(now * 0.0025) * 0.045;
      this.ambientFxTimer += dt;
      if (this.ambientFxTimer > 0.22) {
        this.ambientFxTimer = 0;
        const px = this.player.pos.x;
        const py = this.player.pos.y;
        const pz = this.player.pos.z;
        if (this.player.headInWater) {
          this.spawnBlockShards(
            px - 0.5 + (Math.random() - 0.5) * 1.2,
            py + 0.5,
            pz - 0.5 + (Math.random() - 0.5) * 1.2,
            ["#e0f2fe", "#bae6fd", "#ffffff"],
            2,
          );
        } else {
          if (this.player.sprinting && this.player.onGround && Math.hypot(this.player.vel.x, this.player.vel.z) > 4.2) {
            const underBlk = this.world.getBlock(Math.floor(px), Math.floor(py - 0.25), Math.floor(pz));
            const underDef = BLOCK_DEFS[underBlk];
            if (underDef?.shards?.length) {
              this.spawnBlockShards(px - 0.5, py - 0.2, pz - 0.5, underDef.shards, 2);
            }
          }
          let emitted = 0;
          this.world.lightBlocks.forEach((info) => {
            if (emitted >= 2) return;
            const dx = px - info.x;
            const dy = py - info.y;
            const dz = pz - info.z;
            if (Math.random() < 0.35 && dx * dx + dy * dy + dz * dz < 14 * 14) {
              this.spawnBlockShards(info.x - 0.5, info.y + 0.25, info.z - 0.5, ["#ff922b", "#ffe066", "#555555"], 1);
              emitted++;
            }
          });
        }
      }
      this.updateParticles(dt);

      // 8) Viewmodel Mouse-Lag Inertia, Equip Raise, Walk Sway, Swing & Shield Raise
      const dyaw = this.player.yaw - this.lastAimYaw;
      const dpitch = this.player.pitch - this.lastAimPitch;
      this.lastAimYaw = this.player.yaw;
      this.lastAimPitch = this.player.pitch;
      this.vmSwayYaw = THREE.MathUtils.lerp(this.vmSwayYaw, THREE.MathUtils.clamp(dyaw * 0.65, -0.08, 0.08), Math.min(1, dt * 10));
      this.vmSwayPitch = THREE.MathUtils.lerp(this.vmSwayPitch, THREE.MathUtils.clamp(dpitch * 0.65, -0.06, 0.06), Math.min(1, dt * 10));
      this.vmEquipProgress = Math.min(1, this.vmEquipProgress + dt * 5.2);
      const equipDrop = (1 - this.vmEquipProgress) * (1 - this.vmEquipProgress) * 0.26;

      const idleBreath = Math.sin(now * 0.003) * 0.008;
      const bobActive = this.settings.viewBobbing && this.player.onGround;
      const walkSwayX = bobActive ? Math.sin(this.walkBob * 0.8) * (this.player.sprinting ? 0.025 : 0.017) : 0;
      const walkSwayY = bobActive ? Math.abs(Math.cos(this.walkBob * 0.8)) * (this.player.sprinting ? 0.03 : 0.02) : 0;
      const lagX = this.vmSwayYaw * 0.55;
      const lagY = -this.vmSwayPitch * 0.45;

      if (this.isShieldBlocking) {
        this.viewmodelGroup.position.set(-0.18 + lagX * 0.3, 0.08 + idleBreath + lagY * 0.3, 0.06);
        this.viewmodelGroup.rotation.set(0.05, 0.35, 0.12);
      } else if (this.isBowCharging) {
        const pull = this.bowCharge;
        const shake = pull > 0.85 ? (Math.random() - 0.5) * 0.004 : 0;
        this.viewmodelGroup.position.set(-0.04 + shake, 0.03 + pull * 0.04 + shake, pull * 0.14);
        this.viewmodelGroup.rotation.set(0.08 * pull, 0.15 * pull, -0.06 * pull);
      } else if (this.swingAnim > 0) {
        this.viewmodelGroup.position.set(walkSwayX + lagX, -walkSwayY - equipDrop + lagY, 0);
        this.swingAnim = Math.max(0, this.swingAnim - dt * 3.5);
        this.viewmodelGroup.rotation.x = -Math.sin(this.swingAnim * Math.PI) * 0.45;
        this.viewmodelGroup.rotation.y = Math.sin(this.swingAnim * Math.PI) * 0.25;
      } else {
        this.viewmodelGroup.position.set(walkSwayX + lagX, -walkSwayY + idleBreath - equipDrop + lagY, 0);
        this.viewmodelGroup.rotation.x = THREE.MathUtils.lerp(this.viewmodelGroup.rotation.x, -this.vmSwayPitch * 0.35, Math.min(1, dt * 12));
        this.viewmodelGroup.rotation.y = THREE.MathUtils.lerp(this.viewmodelGroup.rotation.y, this.vmSwayYaw * 0.35, Math.min(1, dt * 12));
      }

      // Hurt vignette flash decay
      if (this.hurtFlash && now - this.lastHurtTime > 300) {
        this.hurtFlash = false;
      }

      // 9) Mobs & Entity AI
      const isDay = this.save.dayTime < 12000 || this.save.dayTime > 23000;
      const playerLookDir = this.getAimRay().dir;
      this.mobManager.update(
        dt,
        this.player.pos,
        isDay,
        (dmg, isFire) => this.applyDamage(dmg, isFire),
        (drops, pos, xp) => {
          drops.forEach((d) => {
            if (pos) this.spawnDroppedItem(d.item, d.count, pos.x, pos.y + 0.8, pos.z);
            else this.addItem(d.item, d.count);
          });
          if (pos && xp) this.spawnXpOrbs(pos.x, pos.y, pos.z, xp);
        },
        (ex, ey, ez) => this.detonateTNT(ex, ey, ez),
        playerLookDir,
        (hitPos) => {
          this.player.pos.set(hitPos.x, hitPos.y + 0.1, hitPos.z);
          this.player.vel.set(0, 0, 0);
          this.spawnBlockShards(hitPos.x, hitPos.y + 0.6, hitPos.z, ["#8b5cf6", "#a855f7", "#c084fc", "#ffffff"], 24);
          this.audio.portalTravel();
          if (this.save.gameMode === "survival") {
            this.applyDamage(5); // 2.5 hearts fall damage from pearl
          }
          this.callbacks.onNotification?.("Teleported via Ender Pearl!");
        },
        (arrowPos, dmg) => {
          if (this.currentDimension === "the_end" && this.dragon) {
            return this.dragon.checkArrowHit(arrowPos, dmg);
          }
          return false;
        },
      );

      // 9.5) Ender Dragon Boss Simulation
      if (this.currentDimension === "the_end" && this.dragon) {
        this.dragon.update(dt, this.player.pos, (dmg) => this.applyDamage(dmg));
      }

      // 10) Weather, XP Orbs, Dropped Items, Furnace & Crop Simulation
      this.updateWeather(dt);
      this.updateXpOrbs(dt);
      this.updateDroppedItems(dt);
      this.updateFurnaces(dt);
      this.updateBrewingStands(dt);
      this.updateCrops(dt);
      this.updateEnchantingTables(dt, now);

      // Status effects tick
      if (this.statusEffects.size > 0) {
        for (const [key, effect] of this.statusEffects.entries()) {
          effect.duration -= dt;
          if (effect.duration <= 0) {
            this.statusEffects.delete(key);
            this.callbacks.onNotification?.(`Effect ${effect.name} wore off.`);
          }
        }
        if (this.statusEffects.has("poison") && this.save.gameMode === "survival") {
          this.poisonTimer += dt;
          if (this.poisonTimer >= 2.0) {
            this.poisonTimer = 0;
            if (this.player.health > 1) {
              this.player.health = Math.max(1, this.player.health - 1);
              this.audio.hurt();
              this.hurtFlash = true;
            }
          }
        }
      }

      // 11) Procedural Ambient Music Update
      this.audio.updateAmbient(dt);

      // 12) Hunger & Natural Regeneration
      if (this.save.gameMode === "survival") {
        this.hungerTimer += dt;
        if (this.hungerTimer >= 4.0) {
          this.hungerTimer = 0;
          if (this.player.hunger >= 18 && this.player.health < this.player.maxHealth) {
            this.player.health = Math.min(this.player.maxHealth, this.player.health + 1);
            this.player.hunger = Math.max(0, this.player.hunger - 0.5);
          } else if (this.player.hunger <= 0) {
            this.applyDamage(1);
          }
        }
      }

      // Auto-save every 15 seconds
      this.autoSaveTimer += dt;
      if (this.autoSaveTimer > 15) {
        this.autoSaveTimer = 0;
        this.saveCurrentWorld();
      }
    }

    // Render Scene
    this.renderer.render(this.scene, this.camera);

    // Emit HUD state to React UI
    this.emitHudState();
  }

  private emitHudState() {
    const held = this.getHeldItem();
    const heldDef = held ? ITEMS[held.item] : null;
    const heldName = heldDef ? heldDef.name : "";

    const wx = Math.floor(this.player.pos.x);
    const wz = Math.floor(this.player.pos.z);
    const biome = this.currentDimension === "nether" ? "Nether Wastes" : this.currentDimension === "the_end" ? "The End" : this.world.getBiomeAt(wx, wz).name;

    const boss =
      this.currentDimension === "the_end" && this.dragon && this.dragon.alive
        ? {
            name: "Ender Dragon",
            health: Math.round(this.dragon.health),
            maxHealth: this.dragon.maxHealth,
          }
        : null;

    // Compass facing
    let facing = "South";
    const deg = THREE.MathUtils.radToDeg(this.player.yaw) % 360;
    const normDeg = (deg + 360) % 360;
    if (normDeg >= 315 || normDeg < 45) facing = "South (+Z)";
    else if (normDeg >= 45 && normDeg < 135) facing = "West (-X)";
    else if (normDeg >= 135 && normDeg < 225) facing = "North (-Z)";
    else facing = "East (+X)";

    this.callbacks.onHud({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      hunger: Math.round(this.player.hunger),
      maxHunger: 20,
      oxygen: this.player.oxygen,
      maxOxygen: this.player.maxOxygen,
      inWater: this.player.inWater,
      gameMode: this.save.gameMode,
      hotbar: this.player.hotbar,
      selectedSlot: this.player.selectedSlot,
      heldItem: held ? held.item : null,
      heldDef,
      heldName,
      inventory: this.player.inventory,
      armorPoints: this.getArmorPoints(),
      armor: this.player.armor,
      xp: Math.round(this.player.xp),
      level: this.player.level,
      weather: this.weather,
      underwater: this.player.headInWater,
      debug: {
        fps: this.fpsCounter,
        x: Math.round(this.player.pos.x * 10) / 10,
        y: Math.round(this.player.pos.y * 10) / 10,
        z: Math.round(this.player.pos.z * 10) / 10,
        chunkX: chunkCoord(wx),
        chunkZ: chunkCoord(wz),
        biome,
        facing,
        loadedChunks: this.chunkMeshes.size,
        dayTimeTicks: Math.round(this.save.dayTime),
        lightLevel: 15,
        seed: this.world.seed,
      },
      isF3Open: this.isF3Open,
      targetBlock: this.targetBlock
        ? {
            name: BLOCK_DEFS[this.targetBlock.block]?.name || "Block",
            x: this.targetBlock.x,
            y: this.targetBlock.y,
            z: this.targetBlock.z,
          }
        : null,
      targetMob: this.targetMob && !this.targetMob.dead
        ? {
            name: this.targetMob.type
              .split("_")
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(" "),
            health: this.targetMob.health,
            maxHealth: this.targetMob.maxHealth,
            isHostile: this.targetMob.isHostile,
          }
        : null,
      crosshairActive: this.targetBlock !== null || (this.targetMob !== null && !this.targetMob.dead),
      hurtFlash: this.hurtFlash,
      boss,
      isBlocking: this.isShieldBlocking,
      isGliding: this.isGliding,
      bowCharge: this.isBowCharging ? this.bowCharge : 0,
      dimension: this.currentDimension,
      cameraMode: this.cameraMode,
      cinematicMode: this.cinematicMode,
      hudHidden: this.hudHidden,
      pointerLocked: this.isPointerLocked,
      isZooming: this.isZooming,
      zoomFov: Math.round(this.zoomFov),
      mineProgress: this.isMining ? Math.min(1, Math.max(0, this.mineProgress)) : 0,
      targetBlockTool: this.targetBlock ? BLOCK_DEFS[this.targetBlock.block]?.preferredTool ?? null : null,
      sprinting: this.player.sprinting,
      sneaking: (!!this.keys["ShiftLeft"] || !!this.keys["ShiftRight"]) && this.player.onGround && !this.player.flying && !this.player.inWater,
      flying: this.player.flying,
      yawDeg: Math.round(normDeg),
      entityCount: this.mobManager.mobs.length + this.droppedItems.length,
      statusEffects: Array.from(this.statusEffects.entries()).map(([id, eff]) => ({
        id,
        name: eff.name,
        duration: Math.ceil(eff.duration),
        icon: eff.icon,
        color: eff.color,
      })),
    });
  }

  saveCurrentWorld() {
    this.save.player = {
      pos: [this.player.pos.x, this.player.pos.y, this.player.pos.z],
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      health: this.player.health,
      hunger: this.player.hunger,
      oxygen: this.player.oxygen,
      hotbar: this.player.hotbar,
      inventory: this.player.inventory,
      armor: this.player.armor,
      xp: this.player.xp,
      level: this.player.level,
      selectedSlot: this.player.selectedSlot,
      flying: this.player.flying,
      spawnPos: this.save.player?.spawnPos,
    };
    this.save.weather = this.weather;
    this.save.dimension = this.currentDimension;
    this.save.edits = this.overworld.exportEdits();
    this.save.netherEdits = this.netherWorld.exportEdits();
    this.save.endEdits = this.endWorld.exportEdits();
    saveWorldSave(this.save);
    if (this.callbacks.onWorldSaved) {
      this.callbacks.onWorldSaved();
    }
  }

  setGameMode(mode: GameModeId) {
    this.save.gameMode = mode;
    if (mode === "survival") {
      this.player.flying = false;
    }
    this.saveCurrentWorld();
  }

  setRenderDistance(distance: number) {
    this.settings.renderDistance = Math.max(2, Math.min(5, distance));
    this.updateLoadedChunks(true);
  }

  setShadows(enabled: boolean) {
    this.settings.shadows = enabled;
    this.renderer.shadowMap.enabled = enabled;
    this.sunLight.castShadow = enabled;
    for (const record of this.chunkMeshes.values()) {
      if (record.opaqueMesh) {
        record.opaqueMesh.castShadow = enabled;
        record.opaqueMesh.receiveShadow = enabled;
      }
    }
  }

  setMuted(muted: boolean) {
    this.settings.muted = muted;
    this.audio.setMuted(muted);
  }

  setFov(fov: number) {
    this.settings.fov = Math.max(60, Math.min(110, fov));
    if (!this.isZooming) {
      this.currentFov = this.settings.fov;
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  setMouseSensitivity(sensitivity: number) {
    this.settings.mouseSensitivity = Math.max(0.3, Math.min(2.5, sensitivity));
  }

  setInvertY(invert: boolean) {
    this.settings.invertY = invert;
  }

  setViewBobbing(enabled: boolean) {
    this.settings.viewBobbing = enabled;
  }

  setDynamicFov(enabled: boolean) {
    this.settings.dynamicFov = enabled;
  }

  setThirdPersonDistance(distance: number) {
    this.settings.thirdPersonDistance = Math.max(2.0, Math.min(6.5, distance));
  }

  setPaused(paused: boolean) {
    this.isPaused = paused;
    if (paused && this.isPointerLocked) {
      document.exitPointerLock();
    }
  }

  craftRecipe(recipeId: string): boolean {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;

    // Check if player has all inputs in inventory or hotbar
    const counts: Record<string, number> = { ...this.player.inventory };
    this.player.hotbar.forEach((slot) => {
      if (slot) {
        counts[slot.item] = (counts[slot.item] || 0) + slot.count;
      }
    });

    for (const input of recipe.inputs) {
      if ((counts[input.item] || 0) < input.count) return false;
    }

    // Deduct inputs
    for (const input of recipe.inputs) {
      let needed = input.count;

      // Deduct from general inventory first
      if (this.player.inventory[input.item]) {
        const take = Math.min(this.player.inventory[input.item], needed);
        this.player.inventory[input.item] -= take;
        needed -= take;
        if (this.player.inventory[input.item] <= 0) {
          delete this.player.inventory[input.item];
        }
      }

      // Deduct from hotbar
      if (needed > 0) {
        for (let i = 0; i < 9; i++) {
          const slot = this.player.hotbar[i];
          if (slot && slot.item === input.item) {
            const take = Math.min(slot.count, needed);
            slot.count -= take;
            needed -= take;
            if (slot.count <= 0) {
              this.player.hotbar[i] = null;
            }
            if (needed <= 0) break;
          }
        }
      }
    }

    // Add crafted output
    this.addItem(recipe.out, recipe.count);
    this.audio.craft();
    return true;
  }

  dispose() {
    this.isDisposed = true;
    if (this.animFrameId !== null) cancelAnimationFrame(this.animFrameId);
    this.disposeListeners();
    this.saveCurrentWorld();

    this.audio.dispose();
    this.atlas.dispose();
    this.mobManager.dispose();
    this.playerModel.dispose();
    if (this.dragon) {
      this.dragon.dispose();
      this.dragon = null;
    }

    if (this.precipPoints) {
      this.scene.remove(this.precipPoints);
      this.precipPoints.geometry.dispose();
      (this.precipPoints.material as THREE.Material).dispose();
      this.precipPoints = null;
    }

    this.xpOrbs.forEach((orb) => {
      this.scene.remove(orb.mesh);
      orb.mesh.geometry.dispose();
      (orb.mesh.material as THREE.Material).dispose();
    });
    this.xpOrbs = [];

    this.droppedItems.forEach((drop) => {
      this.scene.remove(drop.mesh);
      drop.mesh.geometry.dispose();
      (drop.mesh.material as THREE.Material).dispose();
    });
    this.droppedItems = [];

    if (this.cloudGroup) {
      this.scene.remove(this.cloudGroup);
      this.cloudMat.dispose();
    }

    for (const record of this.chunkMeshes.values()) {
      if (record.opaqueMesh) {
        this.scene.remove(record.opaqueMesh);
        record.opaqueMesh.geometry.dispose();
      }
      if (record.waterMesh) {
        this.scene.remove(record.waterMesh);
        record.waterMesh.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();

    if (this.spellbookMesh) {
      this.scene.remove(this.spellbookMesh);
      this.spellbookMesh = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
