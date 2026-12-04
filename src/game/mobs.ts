import * as THREE from "three";
import { type InfiniteWorld } from "./world";
import { BLOCK, BLOCK_DEFS, type ItemId, type VillagerProfession, type VillagerTrade, getVillagerTrades } from "./blocks";
import { type GameAudio } from "./audio";

export type MobType = "zombie" | "skeleton" | "creeper" | "pig" | "cow" | "sheep" | "wolf" | "pigman" | "ghast" | "villager" | "enderman" | "iron_golem" | "spider" | "blaze";

export interface MobEntity {
  id: string;
  type: MobType;
  profession?: VillagerProfession;
  trades?: VillagerTrade[];
  tamed?: boolean;
  sitting?: boolean;
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  isHostile: boolean;
  onGround: boolean;
  hurtTimer: number; // >0 means flashing red
  burnTimer?: number;
  burnTickTimer?: number;
  dead: boolean;
  deathTimer: number;

  // AI & State
  state: "idle" | "wander" | "chase" | "flee" | "fuse";
  stateTimer: number;
  targetPos: THREE.Vector3 | null;
  attackCooldown: number;
  fuseTimer: number; // for creepers

  // Limb references for procedural walking animation
  limbs: {
    head: THREE.Object3D;
    body: THREE.Object3D;
    leftArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    leftLeg?: THREE.Object3D;
    rightLeg?: THREE.Object3D;
    legFL?: THREE.Object3D;
    legFR?: THREE.Object3D;
    legBL?: THREE.Object3D;
    legBR?: THREE.Object3D;
    tentacles?: THREE.Object3D[];
    spiderLegs?: THREE.Object3D[];
    blazeRods?: THREE.Object3D[];
    tail?: THREE.Object3D;
    collar?: THREE.Object3D;
  };
  originalColors: Map<THREE.Mesh, THREE.Color>;
}

export interface FireballEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

export interface ArrowEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  shooter: "player" | "skeleton";
  stuck: boolean;
  stuckTimer: number;
}

export interface EnderPearlEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

export class MobManager {
  world: InfiniteWorld;
  audio: GameAudio;
  scene: THREE.Scene;

  mobs: MobEntity[] = [];
  arrows: ArrowEntity[] = [];
  pearls: EnderPearlEntity[] = [];
  fireballs: FireballEntity[] = [];
  spawnTimer = 0;
  private mobTextures: THREE.Texture[] = [];

  private makeMobMat(palette: string[], seed: number, size = 16): THREE.MeshLambertMaterial {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    let s = seed >>> 0;
    const rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mobTextures.push(tex);
    return new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff });
  }

  // Shared Materials (textured Minecraft pixel grain!)
  private matZombieSkin = this.makeMobMat(["#55943f", "#4a8436", "#60a248", "#3e702d"], 201);
  private matZombieShirt = this.makeMobMat(["#3b899c", "#327687", "#4499ad", "#2c6675"], 202);
  private matZombiePants = this.makeMobMat(["#2b3875", "#243063", "#324187"], 203);

  private matBone = this.makeMobMat(["#d9d7ce", "#cccbc2", "#e5e3da", "#bebcb3"], 204);
  private matBoneDark = new THREE.MeshLambertMaterial({ color: 0x282624 });

  private matCreeperGreen = this.makeMobMat(["#489635", "#3c8529", "#5bb342", "#68c74c", "#2d6b1e"], 205);
  private matCreeperFace = new THREE.MeshLambertMaterial({ color: 0x1f3619 });

  private matPigPink = this.makeMobMat(["#f5a4a4", "#eb9696", "#fab2b2", "#df8a8a"], 206);
  private matPigSnout = new THREE.MeshLambertMaterial({ color: 0xdc7c7c });

  private matCowHide = this.makeMobMat(["#423832", "#382f2a", "#4d413a", "#e6e4df"], 207);
  private matCowWhite = this.makeMobMat(["#e6e4df", "#dcd9d2", "#f0eee9"], 208);
  private matCowHorns = new THREE.MeshLambertMaterial({ color: 0x8a847b });

  private matSheepWool = this.makeMobMat(["#f0efe8", "#e5e3da", "#faf9f2", "#d9d7cc"], 209);
  private matSheepSkin = new THREE.MeshLambertMaterial({ color: 0xd4a390 });

  private matWoodBow = new THREE.MeshLambertMaterial({ color: 0x6e451f });

  private matPigmanSkin = new THREE.MeshLambertMaterial({ color: 0xdf8a8a });
  private matPigmanRot = new THREE.MeshLambertMaterial({ color: 0x4a7e37 });
  private matPigmanPants = new THREE.MeshLambertMaterial({ color: 0x47362b });
  private matGoldSword = new THREE.MeshLambertMaterial({ color: 0xffd43b });
  private matGhastWhite = new THREE.MeshLambertMaterial({ color: 0xf0f0f0 });
  private matGhastEyes = new THREE.MeshLambertMaterial({ color: 0xcc2222 });

  private matVillagerSkin = this.makeMobMat(["#bd8b72", "#b38068", "#c7947b"], 210);
  private matVillagerRobe = this.makeMobMat(["#5a3d28", "#4d3320", "#66462f"], 211);
  private matVillagerApron = new THREE.MeshLambertMaterial({ color: 0x2e2b2a });
  private matVillagerSash = new THREE.MeshLambertMaterial({ color: 0x3d7034 });
  private matVillagerHat = new THREE.MeshLambertMaterial({ color: 0x8b2222 });
  private matVillagerStraw = new THREE.MeshLambertMaterial({ color: 0xd4af37 });
  private matVillagerEye = new THREE.MeshLambertMaterial({ color: 0x224c28 });
  private matVillagerWhite = new THREE.MeshLambertMaterial({ color: 0xf5f5f5 });
  private matVillagerBrow = new THREE.MeshLambertMaterial({ color: 0x3e2718 });

  private matEndermanSkin = this.makeMobMat(["#121212", "#1a1a20", "#0c0c0f", "#22182c"], 212);
  private matEndermanEyes = new THREE.MeshLambertMaterial({ color: 0xd946ef, emissive: 0x86198f });
  private matGolemIron = this.makeMobMat(["#d4d4d8", "#c4c4ca", "#e2e2e8", "#b5b5bd"], 213);
  private matGolemTorso = new THREE.MeshLambertMaterial({ color: 0xa1a1aa });
  private matGolemVines = new THREE.MeshLambertMaterial({ color: 0x4d7c0f });
  private matGolemEyes = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
  private matGolemNose = new THREE.MeshLambertMaterial({ color: 0x92400e });
  private matPearl = new THREE.MeshLambertMaterial({ color: 0x0f766e, emissive: 0x115e59 });
  private matSpiderBody = this.makeMobMat(["#27272a", "#1f1f23", "#323236"], 214);
  private matSpiderAbdomen = this.makeMobMat(["#18181b", "#121215", "#242429"], 215);
  private matSpiderEyes = new THREE.MeshLambertMaterial({ color: 0xef4444, emissive: 0x991b1b });
  private matSpiderLegs = new THREE.MeshLambertMaterial({ color: 0x3f3f46 });
  private matBlazeCore = new THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xd97706 });
  private matBlazeSmoke = new THREE.MeshLambertMaterial({ color: 0x451a03 });
  private matBlazeRod = new THREE.MeshLambertMaterial({ color: 0xfbbf24, emissive: 0xb45309 });
  private matFireball = new THREE.MeshLambertMaterial({ color: 0xff6b00, emissive: 0xff4500 });
  private matWolfFur = this.makeMobMat(["#d1d5db", "#c5cad3", "#e2e5ea", "#b8bfc9"], 216);
  private matWolfMane = this.makeMobMat(["#9ca3af", "#8b929e", "#aeb5c0", "#767d89"], 217);
  private matWolfDark = new THREE.MeshLambertMaterial({ color: 0x262626 });
  private matWolfCollar = new THREE.MeshLambertMaterial({ color: 0xdc2626 });

  constructor(world: InfiniteWorld, scene: THREE.Scene, audio: GameAudio) {
    this.world = world;
    this.scene = scene;
    this.audio = audio;
  }

  // --------------------------------------------------------------------------
  // SPAWNING
  // --------------------------------------------------------------------------
  spawnMob(type: MobType, x: number, y: number, z: number, profession?: VillagerProfession): MobEntity {
    const group = new THREE.Group();
    const originalColors = new Map<THREE.Mesh, THREE.Color>();
    let limbs: MobEntity["limbs"];
    let maxHealth = 20;
    let isHostile = true;
    let trades: VillagerTrade[] | undefined;

    switch (type) {
      case "zombie":
        limbs = this.buildZombieModel(group, originalColors);
        maxHealth = 20;
        break;
      case "skeleton":
        limbs = this.buildSkeletonModel(group, originalColors);
        maxHealth = 16;
        break;
      case "creeper":
        limbs = this.buildCreeperModel(group, originalColors);
        maxHealth = 16;
        break;
      case "pig":
        limbs = this.buildPigModel(group, originalColors);
        maxHealth = 10;
        isHostile = false;
        break;
      case "cow":
        limbs = this.buildCowModel(group, originalColors);
        maxHealth = 12;
        isHostile = false;
        break;
      case "sheep":
        limbs = this.buildSheepModel(group, originalColors);
        maxHealth = 8;
        isHostile = false;
        break;
      case "pigman":
        limbs = this.buildPigmanModel(group, originalColors);
        maxHealth = 20;
        isHostile = false; // Neutral until provoked
        break;
      case "ghast":
        limbs = this.buildGhastModel(group, originalColors);
        maxHealth = 12;
        isHostile = true;
        break;
      case "villager":
        profession = profession || (["farmer", "weaponsmith", "librarian", "cleric"][Math.floor(Math.random() * 4)] as VillagerProfession);
        trades = getVillagerTrades(profession);
        limbs = this.buildVillagerModel(group, originalColors, profession);
        maxHealth = 20;
        isHostile = false;
        break;
      case "enderman":
        limbs = this.buildEndermanModel(group, originalColors);
        maxHealth = 40;
        isHostile = false; // Neutral until stare/attacked
        break;
      case "iron_golem":
        limbs = this.buildIronGolemModel(group, originalColors);
        maxHealth = 100;
        isHostile = false; // Friendly to player, hostile to monsters
        break;
      case "spider":
        limbs = this.buildSpiderModel(group, originalColors);
        maxHealth = 16;
        isHostile = true;
        break;
      case "blaze":
        limbs = this.buildBlazeModel(group, originalColors);
        maxHealth = 20;
        isHostile = true;
        break;
      case "wolf":
        limbs = this.buildWolfModel(group, originalColors);
        maxHealth = 8;
        isHostile = false;
        break;
    }

    group.position.set(x, y, z);
    this.scene.add(group);

    const mob: MobEntity = {
      id: `mob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      profession,
      trades,
      group,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(0, 0, 0),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      health: maxHealth,
      maxHealth,
      isHostile,
      onGround: true,
      hurtTimer: 0,
      dead: false,
      deathTimer: 0,
      state: "wander",
      stateTimer: Math.random() * 4,
      targetPos: null,
      attackCooldown: 0,
      fuseTimer: 0,
      limbs,
      originalColors,
    };

    this.mobs.push(mob);
    return mob;
  }

  // --------------------------------------------------------------------------
  // 3D VOXEL MODELS
  // --------------------------------------------------------------------------
  private registerMesh(mesh: THREE.Mesh, map: Map<THREE.Mesh, THREE.Color>) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mesh.material instanceof THREE.MeshLambertMaterial) {
      map.set(mesh, mesh.material.color.clone());
    }
  }

  private buildZombieModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), this.matZombieSkin);
    head.position.set(0, 1.62, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Torso (Shirt)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.24), this.matZombieShirt);
    body.position.set(0, 1.08, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Outstretched Arms (Zombie pose)
    const armGeo = new THREE.BoxGeometry(0.18, 0.64, 0.18);
    const leftArm = new THREE.Mesh(armGeo, this.matZombieSkin);
    leftArm.position.set(-0.32, 1.34, 0.32);
    leftArm.rotation.x = -Math.PI / 2; // outstretched forward!
    this.registerMesh(leftArm, colors);
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, this.matZombieSkin);
    rightArm.position.set(0.32, 1.34, 0.32);
    rightArm.rotation.x = -Math.PI / 2;
    this.registerMesh(rightArm, colors);
    group.add(rightArm);

    // Legs (Blue pants)
    const legGeo = new THREE.BoxGeometry(0.2, 0.72, 0.2);
    const leftLeg = new THREE.Mesh(legGeo, this.matZombiePants);
    leftLeg.position.set(-0.12, 0.36, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matZombiePants);
    rightLeg.position.set(0.12, 0.36, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    return { head, body, leftArm, rightArm, leftLeg, rightLeg };
  }

  private buildPigmanModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Head: half pink, half rotten green
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), this.matPigmanSkin);
    head.position.set(0, 1.62, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Snout
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.1), this.matPigSnout);
    snout.position.set(0, 1.55, 0.25);
    this.registerMesh(snout, colors);
    group.add(snout);

    // Torso: leather vest / rotten flesh
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.24), this.matPigmanRot);
    body.position.set(0, 1.08, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.18, 0.64, 0.18);
    const leftArm = new THREE.Mesh(armGeo, this.matPigmanSkin);
    leftArm.position.set(-0.32, 1.34, 0.32);
    leftArm.rotation.x = -Math.PI / 2;
    this.registerMesh(leftArm, colors);
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, this.matPigmanRot);
    rightArm.position.set(0.32, 1.34, 0.32);
    rightArm.rotation.x = -Math.PI / 2;
    this.registerMesh(rightArm, colors);
    group.add(rightArm);

    // Golden Sword held in right hand!
    const swordBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), this.matGoldSword);
    swordBlade.position.set(0.32, 1.65, 0.45);
    swordBlade.rotation.x = -Math.PI / 3;
    this.registerMesh(swordBlade, colors);
    group.add(swordBlade);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.2, 0.72, 0.2);
    const leftLeg = new THREE.Mesh(legGeo, this.matPigmanPants);
    leftLeg.position.set(-0.12, 0.36, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matPigmanPants);
    rightLeg.position.set(0.12, 0.36, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    return { head, body, leftArm, rightArm, leftLeg, rightLeg };
  }

  private buildGhastModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // 1.5x1.5x1.5 White Floating Ghost
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), this.matGhastWhite);
    body.position.set(0, 1.6, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Red crying eyes
    const eyeGeo = new THREE.BoxGeometry(0.22, 0.22, 0.04);
    const leftEye = new THREE.Mesh(eyeGeo, this.matGhastEyes);
    leftEye.position.set(-0.35, 1.7, 0.78);
    this.registerMesh(leftEye, colors);
    group.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, this.matGhastEyes);
    rightEye.position.set(0.35, 1.7, 0.78);
    this.registerMesh(rightEye, colors);
    group.add(rightEye);

    // 9 Dangling Tentacles below body
    const tentacles: THREE.Object3D[] = [];
    const tentGeo = new THREE.BoxGeometry(0.14, 0.85, 0.14);
    for (let tx = -1; tx <= 1; tx++) {
      for (let tz = -1; tz <= 1; tz++) {
        const tent = new THREE.Mesh(tentGeo, this.matGhastWhite);
        tent.position.set(tx * 0.45, 0.45, tz * 0.45);
        this.registerMesh(tent, colors);
        group.add(tent);
        tentacles.push(tent);
      }
    }

    return { head: body, body, tentacles };
  }

  private buildSkeletonModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Skull
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), this.matBone);
    head.position.set(0, 1.62, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Torso (Ribcage)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.68, 0.2), this.matBone);
    body.position.set(0, 1.08, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Bone limbs
    const armGeo = new THREE.BoxGeometry(0.12, 0.64, 0.12);
    const leftArm = new THREE.Mesh(armGeo, this.matBone);
    leftArm.position.set(-0.28, 1.34, 0.28);
    leftArm.rotation.x = -Math.PI / 3;
    this.registerMesh(leftArm, colors);
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, this.matBone);
    rightArm.position.set(0.28, 1.34, 0.28);
    rightArm.rotation.x = -Math.PI / 3;
    this.registerMesh(rightArm, colors);
    group.add(rightArm);

    // Miniature Bow attached to right arm
    const bowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.48, 0.04), this.matWoodBow);
    bowMesh.position.set(0.28, 1.2, 0.4);
    group.add(bowMesh);

    const legGeo = new THREE.BoxGeometry(0.12, 0.72, 0.12);
    const leftLeg = new THREE.Mesh(legGeo, this.matBone);
    leftLeg.position.set(-0.12, 0.36, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matBone);
    rightLeg.position.set(0.12, 0.36, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    return { head, body, leftArm, rightArm, leftLeg, rightLeg };
  }

  private buildCreeperModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Head with frowning face
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), this.matCreeperGreen);
    head.position.set(0, 1.52, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Iconic Creeper Face
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.02), this.matCreeperFace);
    face.position.set(0, 1.52, 0.24);
    group.add(face);

    // Torso
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.68, 0.24), this.matCreeperGreen);
    body.position.set(0, 0.96, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // 4 Trotting Feet
    const footGeo = new THREE.BoxGeometry(0.18, 0.38, 0.22);
    const legFL = new THREE.Mesh(footGeo, this.matCreeperGreen);
    legFL.position.set(-0.14, 0.2, 0.16);
    this.registerMesh(legFL, colors);
    group.add(legFL);

    const legFR = new THREE.Mesh(footGeo, this.matCreeperGreen);
    legFR.position.set(0.14, 0.2, 0.16);
    this.registerMesh(legFR, colors);
    group.add(legFR);

    const legBL = new THREE.Mesh(footGeo, this.matCreeperGreen);
    legBL.position.set(-0.14, 0.2, -0.16);
    this.registerMesh(legBL, colors);
    group.add(legBL);

    const legBR = new THREE.Mesh(footGeo, this.matCreeperGreen);
    legBR.position.set(0.14, 0.2, -0.16);
    this.registerMesh(legBR, colors);
    group.add(legBR);

    return { head, body, legFL, legFR, legBL, legBR };
  }

  private buildPigModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Body (Horizontal Box)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.82), this.matPigPink);
    body.position.set(0, 0.6, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), this.matPigPink);
    head.position.set(0, 0.74, 0.48);
    this.registerMesh(head, colors);
    group.add(head);

    // Snout
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.1), this.matPigSnout);
    snout.position.set(0, 0.66, 0.72);
    this.registerMesh(snout, colors);
    group.add(snout);

    // 4 Stubby Legs
    const legGeo = new THREE.BoxGeometry(0.16, 0.38, 0.16);
    const legFL = new THREE.Mesh(legGeo, this.matPigPink);
    legFL.position.set(-0.18, 0.2, 0.28);
    this.registerMesh(legFL, colors);
    group.add(legFL);

    const legFR = new THREE.Mesh(legGeo, this.matPigPink);
    legFR.position.set(0.18, 0.2, 0.28);
    this.registerMesh(legFR, colors);
    group.add(legFR);

    const legBL = new THREE.Mesh(legGeo, this.matPigPink);
    legBL.position.set(-0.18, 0.2, -0.28);
    this.registerMesh(legBL, colors);
    group.add(legBL);

    const legBR = new THREE.Mesh(legGeo, this.matPigPink);
    legBR.position.set(0.18, 0.2, -0.28);
    this.registerMesh(legBR, colors);
    group.add(legBR);

    return { head, body, legFL, legFR, legBL, legBR };
  }

  private buildCowModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Body (Spotted)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.62, 0.94), this.matCowHide);
    body.position.set(0, 0.8, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), this.matCowWhite);
    head.position.set(0, 1.0, 0.54);
    this.registerMesh(head, colors);
    group.add(head);

    // Horns
    const hornGeo = new THREE.BoxGeometry(0.08, 0.14, 0.08);
    const hornL = new THREE.Mesh(hornGeo, this.matCowHorns);
    hornL.position.set(-0.24, 1.24, 0.52);
    group.add(hornL);
    const hornR = new THREE.Mesh(hornGeo, this.matCowHorns);
    hornR.position.set(0.24, 1.24, 0.52);
    group.add(hornR);

    // 4 Legs
    const legGeo = new THREE.BoxGeometry(0.18, 0.52, 0.18);
    const legFL = new THREE.Mesh(legGeo, this.matCowHide);
    legFL.position.set(-0.22, 0.26, 0.32);
    this.registerMesh(legFL, colors);
    group.add(legFL);

    const legFR = new THREE.Mesh(legGeo, this.matCowHide);
    legFR.position.set(0.22, 0.26, 0.32);
    this.registerMesh(legFR, colors);
    group.add(legFR);

    const legBL = new THREE.Mesh(legGeo, this.matCowHide);
    legBL.position.set(-0.22, 0.26, -0.32);
    this.registerMesh(legBL, colors);
    group.add(legBL);

    const legBR = new THREE.Mesh(legGeo, this.matCowHide);
    legBR.position.set(0.22, 0.26, -0.32);
    this.registerMesh(legBR, colors);
    group.add(legBR);

    return { head, body, legFL, legFR, legBL, legBR };
  }

  private buildSheepModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Wool Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.94), this.matSheepWool);
    body.position.set(0, 0.74, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Head (Pink face + Wool top)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), this.matSheepSkin);
    head.position.set(0, 0.92, 0.52);
    this.registerMesh(head, colors);
    group.add(head);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.16, 0.46, 0.16);
    const legFL = new THREE.Mesh(legGeo, this.matSheepSkin);
    legFL.position.set(-0.2, 0.23, 0.3);
    this.registerMesh(legFL, colors);
    group.add(legFL);

    const legFR = new THREE.Mesh(legGeo, this.matSheepSkin);
    legFR.position.set(0.2, 0.23, 0.3);
    this.registerMesh(legFR, colors);
    group.add(legFR);

    const legBL = new THREE.Mesh(legGeo, this.matSheepSkin);
    legBL.position.set(-0.2, 0.23, -0.3);
    this.registerMesh(legBL, colors);
    group.add(legBL);

    const legBR = new THREE.Mesh(legGeo, this.matSheepSkin);
    legBR.position.set(0.2, 0.23, -0.3);
    this.registerMesh(legBR, colors);
    group.add(legBR);

    return { head, body, legFL, legFR, legBL, legBR };
  }

  private buildWolfModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Sleek grey/white fur body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.62), this.matWolfFur);
    body.position.set(0, 0.44, -0.06);
    this.registerMesh(body, colors);
    group.add(body);

    // Fluffier shoulder mane collar base
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.28), this.matWolfMane);
    mane.position.set(0, 0.48, 0.24);
    this.registerMesh(mane, colors);
    group.add(mane);

    // Tamed red collar (toggled visible when tamed!)
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.08), this.matWolfCollar);
    collar.position.set(0, 0.48, 0.37);
    collar.visible = false;
    group.add(collar);

    // Head Group
    const head = new THREE.Group();
    head.position.set(0, 0.56, 0.46);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.32), this.matWolfFur);
    this.registerMesh(skull, colors);
    head.add(skull);

    // Snout & black nose tip
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.22), this.matWolfFur);
    snout.position.set(0, -0.05, 0.22);
    this.registerMesh(snout, colors);
    head.add(snout);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), this.matWolfDark);
    nose.position.set(0, -0.02, 0.33);
    head.add(nose);

    // Eyes
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), this.matWolfDark);
    eyeL.position.set(-0.09, 0.05, 0.165);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), this.matWolfDark);
    eyeR.position.set(0.09, 0.05, 0.165);
    head.add(eyeR);

    // Pointed ears
    const earGeo = new THREE.BoxGeometry(0.1, 0.12, 0.06);
    const earL = new THREE.Mesh(earGeo, this.matWolfMane);
    earL.position.set(-0.11, 0.2, 0.02);
    this.registerMesh(earL, colors);
    head.add(earL);
    const earR = new THREE.Mesh(earGeo, this.matWolfMane);
    earR.position.set(0.11, 0.2, 0.02);
    this.registerMesh(earR, colors);
    head.add(earR);

    group.add(head);

    // Tail pivot (wags/raises based on health when tamed!)
    const tail = new THREE.Group();
    tail.position.set(0, 0.5, -0.37);
    const tailMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.38), this.matWolfMane);
    tailMesh.position.set(0, 0, -0.16);
    this.registerMesh(tailMesh, colors);
    tail.add(tailMesh);
    tail.rotation.x = 0.45;
    group.add(tail);

    // 4 Legs
    const legGeo = new THREE.BoxGeometry(0.12, 0.34, 0.12);
    const legFL = new THREE.Mesh(legGeo, this.matWolfFur);
    legFL.position.set(-0.12, 0.17, 0.22);
    this.registerMesh(legFL, colors);
    group.add(legFL);

    const legFR = new THREE.Mesh(legGeo, this.matWolfFur);
    legFR.position.set(0.12, 0.17, 0.22);
    this.registerMesh(legFR, colors);
    group.add(legFR);

    const legBL = new THREE.Mesh(legGeo, this.matWolfFur);
    legBL.position.set(-0.12, 0.17, -0.26);
    this.registerMesh(legBL, colors);
    group.add(legBL);

    const legBR = new THREE.Mesh(legGeo, this.matWolfFur);
    legBR.position.set(0.12, 0.17, -0.26);
    this.registerMesh(legBR, colors);
    group.add(legBR);

    return { head, body, legFL, legFR, legBL, legBR, tail, collar };
  }

  private buildVillagerModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>, profession: VillagerProfession) {
    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.44), this.matVillagerSkin);
    head.position.set(0, 1.48, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Iconic Protruding 3D Nose
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.14), this.matVillagerSkin);
    nose.position.set(0, 1.38, 0.28);
    this.registerMesh(nose, colors);
    group.add(nose);

    // Unibrow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.02), this.matVillagerBrow);
    brow.position.set(0, 1.54, 0.225);
    group.add(brow);

    // Eyes
    const eyeWhiteL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), this.matVillagerWhite);
    eyeWhiteL.position.set(-0.11, 1.45, 0.225);
    group.add(eyeWhiteL);
    const pupilL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.022), this.matVillagerEye);
    pupilL.position.set(-0.09, 1.45, 0.225);
    group.add(pupilL);

    const eyeWhiteR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), this.matVillagerWhite);
    eyeWhiteR.position.set(0.11, 1.45, 0.225);
    group.add(eyeWhiteR);
    const pupilR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.022), this.matVillagerEye);
    pupilR.position.set(0.09, 1.45, 0.225);
    group.add(pupilR);

    // Robe Torso
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 0.32), this.matVillagerRobe);
    body.position.set(0, 0.9, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Folded Arms (Connected Sleeve across chest)
    const arms = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.26), this.matVillagerRobe);
    arms.position.set(0, 0.94, 0.14);
    this.registerMesh(arms, colors);
    group.add(arms);

    // Hands peeking under sleeve
    const hands = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.14), this.matVillagerSkin);
    hands.position.set(0, 0.86, 0.14);
    this.registerMesh(hands, colors);
    group.add(hands);

    // Walking Legs
    const legGeo = new THREE.BoxGeometry(0.2, 0.54, 0.22);
    const leftLeg = new THREE.Mesh(legGeo, this.matVillagerRobe);
    leftLeg.position.set(-0.12, 0.27, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matVillagerRobe);
    rightLeg.position.set(0.12, 0.27, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    // Profession visual accessories
    if (profession === "farmer") {
      const strawBrim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.66), this.matVillagerStraw);
      strawBrim.position.set(0, 1.74, 0);
      group.add(strawBrim);
      const strawTop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.46), this.matVillagerStraw);
      strawTop.position.set(0, 1.81, 0);
      group.add(strawTop);
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.34), this.matVillagerSash);
      sash.position.set(0, 0.72, 0);
      group.add(sash);
    } else if (profession === "weaponsmith") {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.54, 0.03), this.matVillagerApron);
      apron.position.set(0, 0.9, 0.17);
      group.add(apron);
    } else if (profession === "librarian") {
      const hat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.36), this.matVillagerHat);
      hat.position.set(0, 1.78, 0);
      group.add(hat);
    } else if (profession === "cleric") {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.48), this.matVillagerHat);
      hood.position.set(0, 1.62, 0);
      group.add(hood);
    }

    return { head, body, leftArm: arms, rightArm: arms, leftLeg, rightLeg };
  }

  private buildEndermanModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // 2.9 blocks tall, slender silhouette
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), this.matEndermanSkin);
    head.position.set(0, 2.45, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Glowing purple slit eyes
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.02), this.matEndermanEyes);
    eyeL.position.set(-0.08, 2.45, 0.175);
    group.add(eyeL);

    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.02), this.matEndermanEyes);
    eyeR.position.set(0.08, 2.45, 0.175);
    group.add(eyeR);

    // Slender torso
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.65, 0.16), this.matEndermanSkin);
    body.position.set(0, 1.95, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Long thin arms reaching almost to knees
    const armGeo = new THREE.BoxGeometry(0.09, 1.45, 0.09);
    const leftArm = new THREE.Mesh(armGeo, this.matEndermanSkin);
    leftArm.position.set(-0.21, 1.55, 0);
    this.registerMesh(leftArm, colors);
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, this.matEndermanSkin);
    rightArm.position.set(0.21, 1.55, 0);
    this.registerMesh(rightArm, colors);
    group.add(rightArm);

    // Long thin legs
    const legGeo = new THREE.BoxGeometry(0.1, 1.62, 0.1);
    const leftLeg = new THREE.Mesh(legGeo, this.matEndermanSkin);
    leftLeg.position.set(-0.08, 0.81, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matEndermanSkin);
    rightLeg.position.set(0.08, 0.81, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    return { head, body, leftArm, rightArm, leftLeg, rightLeg };
  }

  private buildIronGolemModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // 2.7 blocks tall, heavy and imposing
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.4), this.matGolemIron);
    head.position.set(0, 2.15, 0.08);
    this.registerMesh(head, colors);
    group.add(head);

    // 3D Villager-like nose
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.12), this.matGolemNose);
    nose.position.set(0, 2.05, 0.32);
    this.registerMesh(nose, colors);
    group.add(nose);

    // Red eyes
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), this.matGolemEyes);
    eyeL.position.set(-0.11, 2.22, 0.29);
    group.add(eyeL);

    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), this.matGolemEyes);
    eyeR.position.set(0.11, 2.22, 0.29);
    group.add(eyeR);

    // Massive broad chest
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.78, 0.52), this.matGolemIron);
    body.position.set(0, 1.52, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // Moss vines on chest
    const vine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.46, 0.03), this.matGolemVines);
    vine.position.set(0.18, 1.52, 0.27);
    this.registerMesh(vine, colors);
    group.add(vine);

    // Lower waist
    const waist = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.3, 0.42), this.matGolemTorso);
    waist.position.set(0, 1.05, 0);
    this.registerMesh(waist, colors);
    group.add(waist);

    // Huge swinging arms reaching down
    const armGeo = new THREE.BoxGeometry(0.26, 1.35, 0.26);
    const leftArm = new THREE.Mesh(armGeo, this.matGolemIron);
    leftArm.position.set(-0.62, 1.25, 0);
    this.registerMesh(leftArm, colors);
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, this.matGolemIron);
    rightArm.position.set(0.62, 1.25, 0);
    this.registerMesh(rightArm, colors);
    group.add(rightArm);

    // Thick columnar legs
    const legGeo = new THREE.BoxGeometry(0.32, 0.9, 0.32);
    const leftLeg = new THREE.Mesh(legGeo, this.matGolemIron);
    leftLeg.position.set(-0.22, 0.45, 0);
    this.registerMesh(leftLeg, colors);
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.matGolemIron);
    rightLeg.position.set(0.22, 0.45, 0);
    this.registerMesh(rightLeg, colors);
    group.add(rightLeg);

    return { head, body, leftArm, rightArm, leftLeg, rightLeg };
  }

  private buildSpiderModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Head: 0.48 x 0.38 x 0.48
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.48), this.matSpiderBody);
    head.position.set(0, 0.38, 0.46);
    this.registerMesh(head, colors);
    group.add(head);

    // Glowing red eyes (2 pairs of eyes)
    const eyeMat = this.matSpiderEyes;
    const eye1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), eyeMat);
    eye1.position.set(-0.12, 0.4, 0.71);
    group.add(eye1);
    const eye2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), eyeMat);
    eye2.position.set(0.12, 0.4, 0.71);
    group.add(eye2);
    const eye3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), eyeMat);
    eye3.position.set(-0.18, 0.36, 0.71);
    group.add(eye3);
    const eye4 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), eyeMat);
    eye4.position.set(0.18, 0.36, 0.71);
    group.add(eye4);

    // Thorax (center)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.48), this.matSpiderBody);
    body.position.set(0, 0.4, 0.08);
    this.registerMesh(body, colors);
    group.add(body);

    // Large bulbous abdomen (rear)
    const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.55, 0.85), this.matSpiderAbdomen);
    abdomen.position.set(0, 0.52, -0.52);
    this.registerMesh(abdomen, colors);
    group.add(abdomen);

    // 8 Legs (4 on left, 4 on right)
    const spiderLegs: THREE.Object3D[] = [];
    const legGeo = new THREE.BoxGeometry(0.72, 0.09, 0.09);
    for (let i = 0; i < 4; i++) {
      const zOffset = 0.22 - i * 0.15;

      // Left leg pivot
      const leftPivot = new THREE.Group();
      leftPivot.position.set(-0.21, 0.38, zOffset);
      const legMeshL = new THREE.Mesh(legGeo, this.matSpiderLegs);
      legMeshL.position.set(-0.32, -0.05, 0);
      legMeshL.rotation.z = 0.35;
      this.registerMesh(legMeshL, colors);
      leftPivot.add(legMeshL);
      group.add(leftPivot);
      spiderLegs.push(leftPivot);

      // Right leg pivot
      const rightPivot = new THREE.Group();
      rightPivot.position.set(0.21, 0.38, zOffset);
      const legMeshR = new THREE.Mesh(legGeo, this.matSpiderLegs);
      legMeshR.position.set(0.32, -0.05, 0);
      legMeshR.rotation.z = -0.35;
      this.registerMesh(legMeshR, colors);
      rightPivot.add(legMeshR);
      group.add(rightPivot);
      spiderLegs.push(rightPivot);
    }

    return { head, body, spiderLegs };
  }

  private buildBlazeModel(group: THREE.Group, colors: Map<THREE.Mesh, THREE.Color>) {
    // Glowing fiery head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), this.matBlazeCore);
    head.position.set(0, 1.45, 0);
    this.registerMesh(head, colors);
    group.add(head);

    // Bright yellow-white eyes
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.03), this.matBlazeRod);
    eyeL.position.set(-0.12, 1.48, 0.24);
    group.add(eyeL);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.03), this.matBlazeRod);
    eyeR.position.set(0.12, 1.48, 0.24);
    group.add(eyeR);

    // Dark smoky core spine
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), this.matBlazeSmoke);
    body.position.set(0, 0.9, 0);
    this.registerMesh(body, colors);
    group.add(body);

    // 12 Orbiting golden Blaze Rods in 3 rings
    const blazeRods: THREE.Object3D[] = [];
    const rodGeo = new THREE.BoxGeometry(0.09, 0.44, 0.09);
    for (let i = 0; i < 12; i++) {
      const pivot = new THREE.Group();
      const ring = Math.floor(i / 4); // 0, 1, 2
      const radius = ring === 0 ? 0.56 : ring === 1 ? 0.42 : 0.28;
      const yPos = ring === 0 ? 1.25 : ring === 1 ? 0.95 : 0.65;
      const angle = ((i % 4) / 4) * Math.PI * 2 + ring * 0.4;

      pivot.position.set(0, yPos, 0);
      pivot.rotation.y = angle;

      const rod = new THREE.Mesh(rodGeo, this.matBlazeRod);
      rod.position.set(radius, 0, 0);
      this.registerMesh(rod, colors);
      pivot.add(rod);
      group.add(pivot);
      blazeRods.push(pivot);
    }

    return { head, body, blazeRods };
  }

  teleportEnderman(mob: MobEntity, nearPos?: THREE.Vector3): boolean {
    const center = nearPos || mob.pos;
    for (let attempts = 0; attempts < 20; attempts++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = nearPos ? 3.0 + Math.random() * 4.0 : 8.0 + Math.random() * 12.0;
      const tx = Math.floor(center.x + Math.cos(angle) * dist);
      const tz = Math.floor(center.z + Math.sin(angle) * dist);

      for (let ty = Math.min(60, Math.floor(center.y) + 6); ty >= Math.max(4, Math.floor(center.y) - 8); ty--) {
        const floor = this.world.getBlock(tx, ty, tz);
        const air1 = this.world.getBlock(tx, ty + 1, tz);
        const air2 = this.world.getBlock(tx, ty + 2, tz);
        const air3 = this.world.getBlock(tx, ty + 3, tz);

        if (floor !== BLOCK.AIR && floor !== BLOCK.WATER && floor !== BLOCK.LAVA && air1 === BLOCK.AIR && air2 === BLOCK.AIR && air3 === BLOCK.AIR) {
          mob.pos.set(tx + 0.5, ty + 1.05, tz + 0.5);
          mob.vel.set(0, 0, 0);
          mob.group.position.copy(mob.pos);
          this.audio.endermanTeleport();
          return true;
        }
      }
    }
    return false;
  }

  shootEnderPearl(origin: THREE.Vector3, direction: THREE.Vector3) {
    const geo = new THREE.SphereGeometry(0.14, 8, 8);
    const mesh = new THREE.Mesh(geo, this.matPearl);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.pearls.push({
      mesh,
      pos: origin.clone(),
      vel: direction.clone().normalize().multiplyScalar(24.0),
    });
  }

  private updatePearls(dt: number, onPlayerTeleport?: (pos: THREE.Vector3) => void) {
    for (let i = this.pearls.length - 1; i >= 0; i--) {
      const p = this.pearls[i];
      p.vel.y -= 18.0 * dt; // gravity arc
      const step = p.vel.clone().multiplyScalar(dt);
      const nextPos = p.pos.clone().add(step);

      const bx = Math.floor(nextPos.x);
      const by = Math.floor(nextPos.y);
      const bz = Math.floor(nextPos.z);
      const b = this.world.getBlock(bx, by, bz);

      if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) {
        this.scene.remove(p.mesh);
        this.pearls.splice(i, 1);
        onPlayerTeleport?.(nextPos);
        continue;
      }

      let hitMob = false;
      for (const mob of this.mobs) {
        if (!mob.dead && nextPos.distanceTo(mob.pos.clone().add(new THREE.Vector3(0, 1.0, 0))) < 1.0) {
          this.scene.remove(p.mesh);
          this.pearls.splice(i, 1);
          onPlayerTeleport?.(nextPos);
          hitMob = true;
          break;
        }
      }
      if (hitMob) continue;

      p.pos.copy(nextPos);
      p.mesh.position.copy(p.pos);
    }
  }

  // --------------------------------------------------------------------------
  // ARROW SHOOTING & PROJECTILES
  // --------------------------------------------------------------------------
  shootArrow(origin: THREE.Vector3, direction: THREE.Vector3, shooter: "player" | "skeleton", speedOverride?: number) {
    const arrowGroup = new THREE.Group();

    // Shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.65), this.matWoodBow);
    arrowGroup.add(shaft);

    // Tip
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), this.matBoneDark);
    tip.position.set(0, 0, -0.34);
    arrowGroup.add(tip);

    // Fletching (white feathers)
    const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), this.matSheepWool);
    fletch.position.set(0, 0, 0.3);
    arrowGroup.add(fletch);

    arrowGroup.position.copy(origin);
    arrowGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction.clone().normalize());

    this.scene.add(arrowGroup);

    const speed = speedOverride ?? (shooter === "player" ? 28 : 18);
    this.arrows.push({
      mesh: arrowGroup,
      pos: origin.clone(),
      vel: direction.clone().normalize().multiplyScalar(speed),
      shooter,
      stuck: false,
      stuckTimer: 0,
    });
  }

  // --------------------------------------------------------------------------
  // UPDATE LOOP (AI, PHYSICS & COMBAT)
  // --------------------------------------------------------------------------
  update(
    dt: number,
    playerPos: THREE.Vector3,
    isDay: boolean,
    onPlayerDamage: (dmg: number, isFire?: boolean) => void,
    onMobDefeated: (drops: Array<{ item: ItemId; count: number }>, pos: THREE.Vector3, xp: number) => void,
    onExplosion: (x: number, y: number, z: number) => void,
    playerLookDir?: THREE.Vector3,
    onPlayerTeleport?: (pos: THREE.Vector3) => void,
    onArrowExtraHit?: (pos: THREE.Vector3, damage: number) => boolean,
  ) {
    // 1) Natural Mob Spawning around player (up to 16 active mobs)
    this.spawnTimer += dt;
    if (this.spawnTimer > 4.5 && this.mobs.length < 16) {
      this.spawnTimer = 0;
      this.tryNaturalSpawn(playerPos, isDay);
    }

    // 2) Update Mobs
    const walkAnimTime = performance.now() * 0.007;

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];

      // Death animation
      if (mob.dead) {
        mob.deathTimer += dt;
        mob.group.rotation.z = Math.min(Math.PI / 2, mob.deathTimer * 3.5);
        if (mob.deathTimer > 0.6) {
          this.scene.remove(mob.group);
          this.mobs.splice(i, 1);
        }
        continue;
      }

      // Hurt flash recovery
      if (mob.hurtTimer > 0) {
        mob.hurtTimer -= dt;
        if (mob.hurtTimer <= 0) {
          mob.originalColors.forEach((color, mesh) => {
            (mesh.material as THREE.MeshLambertMaterial).color.copy(color);
          });
        }
      }

      // Fire Aspect / Burn Tick
      if (mob.burnTimer && mob.burnTimer > 0) {
        mob.burnTimer -= dt;
        mob.burnTickTimer = (mob.burnTickTimer || 0) + dt;
        if (mob.burnTickTimer >= 0.6) {
          mob.burnTickTimer = 0;
          this.applyDamageToMob(mob, 1, onMobDefeated);
        }
      }

      // Distance to player
      const distToPlayer = mob.pos.distanceTo(playerPos);

      // Ghast Floating AI
      if (mob.type === "ghast") {
        mob.vel.y = Math.sin(performance.now() * 0.002 + mob.pos.x) * 0.8;
        if (distToPlayer < 24) {
          const dir = playerPos.clone().sub(mob.pos).normalize();
          mob.yaw = Math.atan2(dir.x, dir.z);
          mob.vel.x = dir.x * 1.5;
          mob.vel.z = dir.z * 1.5;
          if (distToPlayer < 2.0 && mob.attackCooldown <= 0) {
            mob.attackCooldown = 1.5;
            onPlayerDamage(4);
          }
        }
        mob.pos.addScaledVector(mob.vel, dt);
        mob.group.position.copy(mob.pos);
        mob.group.rotation.y = mob.yaw;
        if (mob.limbs.tentacles) {
          const tentTime = performance.now() * 0.005;
          mob.limbs.tentacles.forEach((tent, idx) => {
            tent.rotation.x = Math.sin(tentTime + idx * 0.7) * 0.25;
          });
        }
        continue;
      }

      // Blaze Floating & Fireball Attack AI
      if (mob.type === "blaze") {
        mob.attackCooldown -= dt;
        const groundY = this.findGroundBelow(mob.pos.x, mob.pos.y, mob.pos.z);
        const targetHeight = groundY + 1.4 + Math.sin(performance.now() * 0.003 + mob.pos.x) * 0.45;
        mob.vel.y = (targetHeight - mob.pos.y) * 2.5;
        if (distToPlayer < 22) {
          const dir = playerPos.clone().sub(mob.pos).normalize();
          mob.yaw = Math.atan2(dir.x, dir.z);
          const approachSpeed = distToPlayer > 7 ? 2.2 : distToPlayer < 4 ? -1.4 : 0;
          mob.vel.x = dir.x * approachSpeed;
          mob.vel.z = dir.z * approachSpeed;
          if (mob.attackCooldown <= 0) {
            mob.attackCooldown = 2.6;
            const fOrigin = mob.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
            const fDir = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(fOrigin).normalize();
            const fMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), this.matFireball);
            fMesh.position.copy(fOrigin);
            this.scene.add(fMesh);
            this.fireballs.push({
              mesh: fMesh,
              pos: fOrigin,
              vel: fDir.multiplyScalar(14),
              life: 0,
            });
            this.audio.blazeShoot();
          }
        } else {
          mob.vel.x *= 0.9;
          mob.vel.z *= 0.9;
        }
        mob.pos.addScaledVector(mob.vel, dt);
        mob.group.position.copy(mob.pos);
        mob.group.rotation.y = mob.yaw;
        if (mob.limbs.blazeRods) {
          mob.limbs.blazeRods.forEach((rodPivot, idx) => {
            const speed = idx < 4 ? 3.2 : idx < 8 ? -4.2 : 5.5;
            rodPivot.rotation.y += dt * speed;
          });
        }
        continue;
      }

      // Daylight burning for surface zombies and skeletons
      if (isDay && (mob.type === "zombie" || mob.type === "skeleton")) {
        const topBlock = this.world.getBlock(Math.floor(mob.pos.x), Math.floor(mob.pos.y + 2), Math.floor(mob.pos.z));
        if (topBlock === BLOCK.AIR && mob.pos.y > 22) {
          // In direct open daylight: burns!
          this.applyDamageToMob(mob, dt * 3.5, onMobDefeated);
        }
      }

      // AI Decision Tree
      mob.stateTimer -= dt;
      mob.attackCooldown -= dt;

      if (mob.isHostile) {
        if (distToPlayer < 18) {
          mob.state = "chase";
          // Face player
          const dirToPlayer = playerPos.clone().sub(mob.pos);
          mob.yaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);

          if (mob.type === "creeper" && distToPlayer < 3.2) {
            // Creeper fuse ignition
            mob.state = "fuse";
            mob.fuseTimer += dt;
            mob.vel.x = 0;
            mob.vel.z = 0;

            // Flash white/green
            const flash = Math.sin(mob.fuseTimer * Math.PI * 10) > 0;
            mob.group.scale.setScalar(1.0 + mob.fuseTimer * 0.22);
            mob.originalColors.forEach((_, mesh) => {
              (mesh.material as THREE.MeshLambertMaterial).color.setHex(flash ? 0xffffff : 0x489635);
            });

            if (mob.fuseTimer >= 1.5) {
              // DETONATE!
              this.scene.remove(mob.group);
              this.mobs.splice(i, 1);
              onExplosion(Math.floor(mob.pos.x), Math.floor(mob.pos.y), Math.floor(mob.pos.z));
              continue;
            }
          } else if (mob.type === "creeper") {
            mob.fuseTimer = Math.max(0, mob.fuseTimer - dt * 2);
            mob.group.scale.setScalar(1.0);
          }

          if (mob.type === "skeleton" && distToPlayer < 14 && distToPlayer > 4) {
            // Skeleton ranged bow attack
            mob.vel.x *= 0.5;
            mob.vel.z *= 0.5;
            if (mob.attackCooldown <= 0) {
              mob.attackCooldown = 2.4;
              const arrowOrigin = mob.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
              const arrowDir = playerPos.clone().add(new THREE.Vector3(0, 0.8, 0)).sub(arrowOrigin).normalize();
              this.shootArrow(arrowOrigin, arrowDir, "skeleton");
              this.audio.jump(); // bow shoot twang
            }
          } else if (mob.state === "chase") {
            // Chase player forward
            const speed = mob.type === "spider" ? 4.2 : mob.type === "zombie" ? 2.8 : mob.type === "creeper" ? 3.4 : mob.type === "pigman" ? 3.6 : mob.type === "enderman" ? 4.8 : 3.0;
            mob.vel.x = Math.sin(mob.yaw) * speed;
            mob.vel.z = Math.cos(mob.yaw) * speed;

            // Spider pounce leap attack
            if (mob.type === "spider" && distToPlayer < 4.5 && mob.onGround && mob.attackCooldown <= 0) {
              mob.vel.y = 4.2;
              mob.vel.x = Math.sin(mob.yaw) * 5.2;
              mob.vel.z = Math.cos(mob.yaw) * 5.2;
              mob.attackCooldown = 1.6;
              this.audio.spiderHiss();
            }

            // Melee contact attack on player
            if (distToPlayer < 1.4 && mob.attackCooldown <= 0 && mob.type !== "creeper") {
              mob.attackCooldown = 1.1;
              const dmg = mob.type === "enderman" ? 7 : mob.type === "pigman" ? 5 : mob.type === "spider" ? 3 : mob.type === "zombie" ? 3 : 2;
              onPlayerDamage(dmg);
              if (mob.type === "spider") this.audio.spiderHiss();
              if (mob.type === "enderman" && Math.random() < 0.45) {
                this.teleportEnderman(mob, playerPos);
              }
            }
          }
        } else {
          mob.state = "wander";
        }
      }

      // Enderman Neutral Stare Detection & Water Damage
      if (mob.type === "enderman") {
        const blockFeet = this.world.getBlock(Math.floor(mob.pos.x), Math.floor(mob.pos.y), Math.floor(mob.pos.z));
        if (blockFeet === BLOCK.WATER) {
          mob.health -= dt * 6;
          this.audio.splash();
          this.teleportEnderman(mob);
        }

        if (!mob.isHostile && playerLookDir) {
          const headPos = mob.pos.clone().add(new THREE.Vector3(0, 2.45, 0));
          const toHead = headPos.clone().sub(playerPos.clone().add(new THREE.Vector3(0, 1.6, 0)));
          const dist = toHead.length();
          if (dist < 28) {
            toHead.normalize();
            if (playerLookDir.dot(toHead) > 0.978) {
              mob.isHostile = true;
              mob.state = "chase";
              this.audio.endermanStare();
              this.teleportEnderman(mob, playerPos);
            }
          }
        }
      }

      // Iron Golem AI (Protector of Villagers)
      if (mob.type === "iron_golem") {
        let threat: MobEntity | null = null;
        let minDist = 16;
        for (const other of this.mobs) {
          if (!other.dead && (other.type === "zombie" || other.type === "skeleton" || other.type === "creeper")) {
            const d = other.pos.distanceTo(mob.pos);
            if (d < minDist) {
              minDist = d;
              threat = other;
            }
          }
        }

        if (threat) {
          mob.state = "chase";
          const dir = threat.pos.clone().sub(mob.pos);
          mob.yaw = Math.atan2(dir.x, dir.z);
          const speed = 3.2;
          mob.vel.x = Math.sin(mob.yaw) * speed;
          mob.vel.z = Math.cos(mob.yaw) * speed;

          if (minDist < 2.0 && mob.attackCooldown <= 0) {
            mob.attackCooldown = 1.0;
            // Uppercut fling!
            threat.vel.y = 8.5;
            threat.vel.x = Math.sin(mob.yaw) * 4.5;
            threat.vel.z = Math.cos(mob.yaw) * 4.5;
            this.applyDamageToMob(threat, 18, onMobDefeated);
            this.audio.ironGolemHit();
            if (mob.limbs.rightArm) mob.limbs.rightArm.rotation.x = -Math.PI * 0.7;
          }
        } else {
          // Wander peacefully around village
          if (mob.stateTimer <= 0) {
            mob.stateTimer = 4.0 + Math.random() * 5.0;
            mob.yaw = Math.random() * Math.PI * 2;
          }
          const speed = 0.9;
          mob.vel.x = Math.sin(mob.yaw) * speed;
          mob.vel.z = Math.cos(mob.yaw) * speed;
        }
      }

      // Wolf Companion & Guard AI (when not aggro on player)
      if (mob.type === "wolf" && !mob.isHostile) {
        if (mob.tamed) {
          if (mob.sitting) {
            const toPlayer = playerPos.clone().sub(mob.pos);
            if (distToPlayer < 4.5) mob.yaw = Math.atan2(toPlayer.x, toPlayer.z);
            mob.vel.x = 0;
            mob.vel.z = 0;
          } else {
            // Hunt nearby hostile mobs!
            let wolfTarget: MobEntity | null = null;
            let minHostileDist = 13;
            for (const other of this.mobs) {
              if (!other.dead && other.isHostile && other.type !== "ghast") {
                const d = other.pos.distanceTo(mob.pos);
                if (d < minHostileDist) {
                  minHostileDist = d;
                  wolfTarget = other;
                }
              }
            }

            if (wolfTarget) {
              const dir = wolfTarget.pos.clone().sub(mob.pos);
              mob.yaw = Math.atan2(dir.x, dir.z);
              const speed = 4.9;
              mob.vel.x = Math.sin(mob.yaw) * speed;
              mob.vel.z = Math.cos(mob.yaw) * speed;
              if (minHostileDist < 1.55 && mob.attackCooldown <= 0) {
                mob.attackCooldown = 0.85;
                wolfTarget.vel.y = 3.2;
                wolfTarget.vel.x = Math.sin(mob.yaw) * 4.0;
                wolfTarget.vel.z = Math.cos(mob.yaw) * 4.0;
                this.applyDamageToMob(wolfTarget, 4, onMobDefeated);
                this.audio.wolfBark();
              }
            } else if (distToPlayer > 18) {
              // Teleport closer to owner when lagging behind
              const angle = Math.random() * Math.PI * 2;
              const tx = playerPos.x + Math.cos(angle) * 2.5;
              const tz = playerPos.z + Math.sin(angle) * 2.5;
              const ty = this.findGroundBelow(tx, playerPos.y + 3, tz);
              mob.pos.set(tx, ty + 0.1, tz);
              mob.vel.set(0, 0, 0);
            } else if (distToPlayer > 3.2) {
              const dir = playerPos.clone().sub(mob.pos);
              mob.yaw = Math.atan2(dir.x, dir.z);
              const speed = distToPlayer > 7 ? 5.2 : 3.6;
              mob.vel.x = Math.sin(mob.yaw) * speed;
              mob.vel.z = Math.cos(mob.yaw) * speed;
            } else {
              mob.vel.x *= 0.8;
              mob.vel.z *= 0.8;
            }
          }
        } else {
          // Wild wolf wander
          if (mob.stateTimer <= 0) {
            mob.stateTimer = 3.0 + Math.random() * 4.0;
            mob.yaw = Math.random() * Math.PI * 2;
          }
          const speed = 1.6;
          mob.vel.x = Math.sin(mob.yaw) * speed;
          mob.vel.z = Math.cos(mob.yaw) * speed;
        }
      }

      // Passive mob or non-chasing wander
      if (mob.type === "villager") {
        let zombieThreat: MobEntity | null = null;
        for (const other of this.mobs) {
          if (!other.dead && other.type === "zombie" && other.pos.distanceTo(mob.pos) < 10) {
            zombieThreat = other;
            break;
          }
        }
        if (zombieThreat) {
          mob.state = "flee";
          const fleeDir = mob.pos.clone().sub(zombieThreat.pos);
          mob.yaw = Math.atan2(fleeDir.x, fleeDir.z);
          mob.vel.x = Math.sin(mob.yaw) * 3.2;
          mob.vel.z = Math.cos(mob.yaw) * 3.2;
        } else if (distToPlayer < 3.2) {
          const dirToPlayer = playerPos.clone().sub(mob.pos);
          mob.yaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);
          mob.vel.x = 0;
          mob.vel.z = 0;
        } else {
          if (mob.stateTimer <= 0) {
            mob.stateTimer = 4.0 + Math.random() * 6.0;
            mob.yaw = Math.random() * Math.PI * 2;
          }
          const speed = 1.0;
          mob.vel.x = Math.sin(mob.yaw) * speed;
          mob.vel.z = Math.cos(mob.yaw) * speed;
        }
      } else if (mob.state === "wander") {
        if (mob.stateTimer <= 0) {
          mob.stateTimer = 3.0 + Math.random() * 5.0;
          mob.yaw = Math.random() * Math.PI * 2;
        }
        const speed = 1.2;
        mob.vel.x = Math.sin(mob.yaw) * speed;
        mob.vel.z = Math.cos(mob.yaw) * speed;
      }

      // Gravity & Terrain collision for mob
      mob.vel.y -= 22.0 * dt;
      this.moveMobWithCollision(mob, dt);

      // Update Group transform (sit crouch if tamed & sitting)
      mob.group.position.set(mob.pos.x, mob.pos.y - (mob.sitting ? 0.14 : 0), mob.pos.z);
      mob.group.rotation.y = mob.yaw;

      // Wolf tail angle & wagging reflects health & excitement
      if (mob.type === "wolf" && mob.limbs.tail) {
        const hpRatio = Math.max(0.15, mob.health / mob.maxHealth);
        mob.limbs.tail.rotation.x = mob.sitting ? 0.18 : 0.25 + hpRatio * 0.75;
        mob.limbs.tail.rotation.y = mob.tamed && !mob.sitting ? Math.sin(walkAnimTime * 11) * 0.35 : 0;
      }

      // Limb walking animation
      const hSpeed = Math.hypot(mob.vel.x, mob.vel.z);
      if (hSpeed > 0.2 && mob.onGround) {
        const swing = Math.sin(walkAnimTime * 8) * 0.45;
        if (mob.limbs.leftLeg) mob.limbs.leftLeg.rotation.x = swing;
        if (mob.limbs.rightLeg) mob.limbs.rightLeg.rotation.x = -swing;
        if (mob.limbs.legFL) mob.limbs.legFL.rotation.x = swing;
        if (mob.limbs.legFR) mob.limbs.legFR.rotation.x = -swing;
        if (mob.limbs.legBL) mob.limbs.legBL.rotation.x = -swing;
        if (mob.limbs.legBR) mob.limbs.legBR.rotation.x = swing;
        if (mob.limbs.spiderLegs) {
          mob.limbs.spiderLegs.forEach((leg, idx) => {
            const side = idx % 2 === 0 ? 1 : -1;
            const phase = Math.floor(idx / 2) * 0.7;
            leg.rotation.y = Math.sin(walkAnimTime * 12 + phase) * 0.35 * side;
            leg.rotation.z = Math.sin(walkAnimTime * 12 + phase) * 0.2 * side;
          });
        }
      } else {
        if (mob.limbs.leftLeg) mob.limbs.leftLeg.rotation.x = 0;
        if (mob.limbs.rightLeg) mob.limbs.rightLeg.rotation.x = 0;
        if (mob.limbs.spiderLegs) {
          mob.limbs.spiderLegs.forEach((leg) => {
            leg.rotation.y = 0;
            leg.rotation.z = 0;
          });
        }
      }
    }

    // 3) Update Arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const arr = this.arrows[i];
      if (arr.stuck) {
        arr.stuckTimer += dt;
        if (arr.stuckTimer > 15) {
          this.scene.remove(arr.mesh);
          this.arrows.splice(i, 1);
        }
        continue;
      }

      // Arrow Physics + trajectory pitch alignment
      arr.vel.y -= 14.0 * dt; // gravity arc
      if (arr.vel.lengthSq() > 0.01) {
        arr.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), arr.vel.clone().normalize());
      }
      const step = arr.vel.clone().multiplyScalar(dt);
      const nextPos = arr.pos.clone().add(step);

      // Check collision against world voxels
      const bx = Math.floor(nextPos.x);
      const by = Math.floor(nextPos.y);
      const bz = Math.floor(nextPos.z);
      const block = this.world.getBlock(bx, by, bz);

      if (block !== BLOCK.AIR && block !== BLOCK.WATER && BLOCK_DEFS[block]?.solid) {
        // Arrow sticks into block
        arr.stuck = true;
        arr.pos.copy(nextPos);
        arr.mesh.position.copy(arr.pos);
        this.audio.hitBlock("wood");
        continue;
      }

      // Enderman dodges incoming arrows
      for (const mob of this.mobs) {
        if (!mob.dead && mob.type === "enderman" && nextPos.distanceTo(mob.pos.clone().add(new THREE.Vector3(0, 1.5, 0))) < 3.2) {
          this.teleportEnderman(mob);
        }
      }

      // Check collision against Player (if shot by Skeleton)
      if (arr.shooter === "skeleton") {
        if (nextPos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 0.9, 0))) < 0.75) {
          onPlayerDamage(4); // 2 hearts damage from arrow
          this.scene.remove(arr.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
      }

      // Check collision against Mobs (if shot by Player)
      if (arr.shooter === "player") {
        if (onArrowExtraHit && onArrowExtraHit(nextPos, 9)) {
          this.scene.remove(arr.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
        let hitMob = false;
        for (const mob of this.mobs) {
          if (!mob.dead && nextPos.distanceTo(mob.pos.clone().add(new THREE.Vector3(0, 0.9, 0))) < 0.85) {
            this.applyDamageToMob(mob, 8, onMobDefeated);
            this.scene.remove(arr.mesh);
            this.arrows.splice(i, 1);
            hitMob = true;
            break;
          }
        }
        if (hitMob) continue;
      }

      // Move arrow
      arr.pos.copy(nextPos);
      arr.mesh.position.copy(arr.pos);
      arr.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), arr.vel.clone().normalize());
    }

    // 3.5) Update Blaze Fireballs
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.life += dt;
      fb.pos.addScaledVector(fb.vel, dt);
      fb.mesh.position.copy(fb.pos);
      fb.mesh.rotation.x += dt * 8;
      fb.mesh.rotation.y += dt * 10;

      const b = this.world.getBlock(Math.floor(fb.pos.x), Math.floor(fb.pos.y), Math.floor(fb.pos.z));
      if (fb.life > 4.0 || (b !== BLOCK.AIR && BLOCK_DEFS[b]?.solid)) {
        this.scene.remove(fb.mesh);
        this.fireballs.splice(i, 1);
        continue;
      }

      if (fb.pos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 0.9, 0))) < 0.85) {
        onPlayerDamage(5, true);
        this.scene.remove(fb.mesh);
        this.fireballs.splice(i, 1);
      }
    }

    // 4) Update Ender Pearls
    this.updatePearls(dt, onPlayerTeleport);
  }

  private findGroundBelow(x: number, y: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    for (let cy = Math.min(60, Math.floor(y)); cy >= 2; cy--) {
      const b = this.world.getBlock(ix, cy, iz);
      if (b !== BLOCK.AIR && b !== BLOCK.LAVA && b !== BLOCK.WATER) {
        return cy + 1;
      }
    }
    return 18;
  }

  // --------------------------------------------------------------------------
  // MOB HIT & DAMAGE
  // --------------------------------------------------------------------------
  applyDamageToMob(
    mob: MobEntity,
    damage: number,
    onMobDefeated: (drops: Array<{ item: ItemId; count: number }>, pos: THREE.Vector3, xp: number) => void,
  ) {
    if (mob.dead) return;

    mob.health -= damage;
    mob.hurtTimer = 0.28;
    this.audio.hurt();

    // Flash red
    mob.originalColors.forEach((_, mesh) => {
      (mesh.material as THREE.MeshLambertMaterial).color.setHex(0xff3333);
    });

    if (mob.type === "pigman") {
      mob.isHostile = true;
      mob.state = "chase";
    }

    if (mob.type === "enderman" && mob.health > 0) {
      mob.isHostile = true;
      mob.state = "chase";
      if (Math.random() < 0.7) {
        this.teleportEnderman(mob);
      }
    }

    if (mob.type === "iron_golem" && mob.health > 0) {
      mob.isHostile = true;
      mob.state = "chase";
    }

    if (mob.type === "wolf" && !mob.tamed && mob.health > 0) {
      mob.isHostile = true;
      mob.state = "chase";
      this.audio.wolfGrowl();
    }

    if (mob.health <= 0) {
      mob.dead = true;
      mob.deathTimer = 0;

      // Determine drops
      const drops: Array<{ item: ItemId; count: number }> = [];
      switch (mob.type) {
        case "zombie":
          drops.push({ item: "rotten_flesh", count: 1 + Math.floor(Math.random() * 2) });
          break;
        case "skeleton":
          drops.push({ item: "bone", count: 1 + Math.floor(Math.random() * 2) });
          drops.push({ item: "arrow", count: 1 + Math.floor(Math.random() * 3) });
          break;
        case "creeper":
          drops.push({ item: "gunpowder", count: 1 + Math.floor(Math.random() * 2) });
          break;
        case "pig":
          drops.push({ item: "raw_porkchop", count: 1 + Math.floor(Math.random() * 3) });
          break;
        case "cow":
          drops.push({ item: "raw_beef", count: 1 + Math.floor(Math.random() * 3) });
          drops.push({ item: "leather", count: Math.random() > 0.4 ? 1 : 0 });
          break;
        case "sheep":
          drops.push({ item: "wool", count: 1 + Math.floor(Math.random() * 2) });
          break;
        case "pigman":
          drops.push({ item: "rotten_flesh", count: 1 + Math.floor(Math.random() * 2) });
          drops.push({ item: "gold_ingot", count: 1 });
          if (Math.random() < 0.25) drops.push({ item: "golden_sword", count: 1 });
          break;
        case "ghast":
          drops.push({ item: "gunpowder", count: 2 + Math.floor(Math.random() * 3) });
          break;
        case "villager":
          drops.push({ item: "item_emerald", count: 1 });
          if (Math.random() < 0.6) drops.push({ item: "bread", count: 1 + Math.floor(Math.random() * 2) });
          break;
        case "enderman":
          drops.push({ item: "ender_pearl", count: 1 + (Math.random() < 0.5 ? 1 : 0) });
          break;
        case "iron_golem":
          drops.push({ item: "iron_ingot", count: 3 + Math.floor(Math.random() * 3) });
          drops.push({ item: "block_poppy", count: 1 + Math.floor(Math.random() * 2) });
          break;
        case "spider":
          drops.push({ item: "string", count: 1 + Math.floor(Math.random() * 2) });
          if (Math.random() < 0.6) drops.push({ item: "spider_eye", count: 1 });
          break;
        case "blaze":
          drops.push({ item: "blaze_rod", count: 1 + (Math.random() < 0.5 ? 1 : 0) });
          break;
        case "wolf":
          drops.push({ item: "bone", count: Math.random() < 0.5 ? 1 : 0 });
          break;
      }

      const isHostile =
        mob.type === "zombie" ||
        mob.type === "skeleton" ||
        mob.type === "creeper" ||
        mob.type === "pigman" ||
        mob.type === "ghast" ||
        mob.type === "spider" ||
        mob.type === "blaze" ||
        mob.type === "enderman";
      const xp = mob.type === "blaze" ? 10 : isHostile ? 5 : 2;
      onMobDefeated(drops.filter((d) => d.count > 0), mob.pos.clone(), xp);
    }
  }

  private findMobAlongRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDist: number,
    predicate?: (mob: MobEntity) => boolean,
  ): MobEntity | null {
    let closestMob: MobEntity | null = null;
    let closestDist = maxDist;

    for (const mob of this.mobs) {
      if (mob.dead || (predicate && !predicate(mob))) continue;
      const mobCenter = mob.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
      const dist = origin.distanceTo(mobCenter);
      if (dist < closestDist) {
        const toMob = mobCenter.sub(origin);
        const proj = toMob.dot(direction);
        if (proj > 0) {
          const perp = toMob.sub(direction.clone().multiplyScalar(proj)).length();
          if (perp < 0.78) {
            closestMob = mob;
            closestDist = dist;
          }
        }
      }
    }
    return closestMob;
  }

  findLookedAtMob(origin: THREE.Vector3, direction: THREE.Vector3, maxDist = 7.0): MobEntity | null {
    return this.findMobAlongRay(origin, direction, maxDist);
  }

  // Raycast attack from player against mobs
  attackRaycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    damage: number,
    onMobDefeated: (drops: Array<{ item: ItemId; count: number }>, pos: THREE.Vector3, xp: number) => void,
    enchantments?: Record<string, number>,
  ): boolean {
    const closestMob = this.findMobAlongRay(origin, direction, 4.2);

    if (closestMob) {
      this.applyDamageToMob(closestMob, damage, onMobDefeated);
      // Knockback multiplier
      const kbMult = enchantments?.knockback ? 1.0 + enchantments.knockback * 0.75 : 1.0;
      closestMob.vel.addScaledVector(direction, 6.5 * kbMult);
      closestMob.vel.y = 4.2;
      // Fire aspect
      if (enchantments?.fire_aspect) {
        closestMob.burnTimer = enchantments.fire_aspect * 3.5;
        closestMob.burnTickTimer = 0;
      }
      return true;
    }
    return false;
  }

  // Raycast interaction (e.g. trading with Villagers, taming/commanding Wolves)
  interactRaycast(origin: THREE.Vector3, direction: THREE.Vector3): MobEntity | null {
    return this.findMobAlongRay(origin, direction, 4.2, (mob) => mob.type === "villager" || mob.type === "wolf");
  }

  tameWolf(mob: MobEntity): boolean {
    if (mob.type !== "wolf" || mob.tamed) return false;
    if (Math.random() < 0.65) {
      mob.tamed = true;
      mob.isHostile = false;
      mob.sitting = false;
      mob.maxHealth = 20;
      mob.health = 20;
      if (mob.limbs.collar) mob.limbs.collar.visible = true;
      this.audio.wolfBark();
      return true;
    }
    return false;
  }

  // --------------------------------------------------------------------------
  // TERRAIN COLLISION & SPAWN
  // --------------------------------------------------------------------------
  private moveMobWithCollision(mob: MobEntity, dt: number) {
    // Y resolution
    const targetY = mob.pos.y + mob.vel.y * dt;
    const checkY = Math.floor(targetY);
    const minX = Math.floor(mob.pos.x - 0.28);
    const maxX = Math.floor(mob.pos.x + 0.28);
    const minZ = Math.floor(mob.pos.z - 0.28);
    const maxZ = Math.floor(mob.pos.z + 0.28);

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

    if (landed && mob.vel.y <= 0) {
      mob.pos.y = checkY + 1.0;
      mob.vel.y = 0;
      mob.onGround = true;
    } else {
      mob.pos.y = targetY;
      mob.onGround = false;
    }

    // X and Z movement with step-up
    const nextX = mob.pos.x + mob.vel.x * dt;
    if (!this.checkMobCollisionAt(nextX, mob.pos.y, mob.pos.z)) {
      mob.pos.x = nextX;
    } else if (mob.onGround && !this.checkMobCollisionAt(nextX, mob.pos.y + 1.05, mob.pos.z)) {
      mob.pos.x = nextX;
      mob.pos.y += 1.05; // Step up voxel!
    } else {
      mob.vel.x = 0;
      mob.yaw += Math.PI / 2; // Turn around obstacle
    }

    const nextZ = mob.pos.z + mob.vel.z * dt;
    if (!this.checkMobCollisionAt(mob.pos.x, mob.pos.y, nextZ)) {
      mob.pos.z = nextZ;
    } else if (mob.onGround && !this.checkMobCollisionAt(mob.pos.x, mob.pos.y + 1.05, nextZ)) {
      mob.pos.z = nextZ;
      mob.pos.y += 1.05;
    } else {
      mob.vel.z = 0;
      mob.yaw += Math.PI / 2;
    }
  }

  private checkMobCollisionAt(x: number, y: number, z: number): boolean {
    const minX = Math.floor(x - 0.28);
    const maxX = Math.floor(x + 0.28);
    const minY = Math.floor(y + 0.2);
    const maxY = Math.floor(y + 1.5);
    const minZ = Math.floor(z - 0.28);
    const maxZ = Math.floor(z + 0.28);

    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          const b = this.world.getBlock(bx, by, bz);
          if (b !== BLOCK.AIR && b !== BLOCK.WATER && BLOCK_DEFS[b]?.solid) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private tryNaturalSpawn(playerPos: THREE.Vector3, isDay: boolean) {
    if (this.world.dimension === "the_end") {
      const angle = Math.random() * Math.PI * 2;
      const dist = 12 + Math.random() * 24;
      const sx = Math.floor(playerPos.x + Math.cos(angle) * dist);
      const sz = Math.floor(playerPos.z + Math.sin(angle) * dist);
      for (let y = 50; y >= 25; y--) {
        const b = this.world.getBlock(sx, y, sz);
        const above1 = this.world.getBlock(sx, y + 1, sz);
        const above2 = this.world.getBlock(sx, y + 2, sz);
        const above3 = this.world.getBlock(sx, y + 3, sz);
        if ((b === BLOCK.END_STONE || b === BLOCK.OBSIDIAN) && above1 === BLOCK.AIR && above2 === BLOCK.AIR && above3 === BLOCK.AIR) {
          this.spawnMob("enderman", sx + 0.5, y + 1.05, sz + 0.5);
          break;
        }
      }
      return;
    }

    if (this.world.dimension === "nether") {
      const angle = Math.random() * Math.PI * 2;
      const dist = 14 + Math.random() * 20;
      const sx = Math.floor(playerPos.x + Math.cos(angle) * dist);
      const sz = Math.floor(playerPos.z + Math.sin(angle) * dist);
      for (let y = 50; y >= 14; y--) {
        const b = this.world.getBlock(sx, y, sz);
        const above1 = this.world.getBlock(sx, y + 1, sz);
        const above2 = this.world.getBlock(sx, y + 2, sz);
        if (b !== BLOCK.AIR && b !== BLOCK.LAVA && above1 === BLOCK.AIR && above2 === BLOCK.AIR) {
          const r = Math.random();
          if (r < 0.45) {
            this.spawnMob("pigman", sx + 0.5, y + 1.05, sz + 0.5);
          } else if (r < 0.78) {
            this.spawnMob("blaze", sx + 0.5, y + 1.6, sz + 0.5);
          } else if (r < 0.93) {
            this.spawnMob("ghast", sx + 0.5, Math.min(45, y + 5), sz + 0.5);
          } else {
            this.spawnMob("enderman", sx + 0.5, y + 1.05, sz + 0.5);
          }
          break;
        }
      }
      return;
    }

    // Pick random location around player between 16 and 38 blocks away
    const angle = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 22;
    const sx = Math.floor(playerPos.x + Math.cos(angle) * dist);
    const sz = Math.floor(playerPos.z + Math.sin(angle) * dist);

    // Find top solid ground
    for (let y = 56; y >= 4; y--) {
      const b = this.world.getBlock(sx, y, sz);
      const above1 = this.world.getBlock(sx, y + 1, sz);
      const above2 = this.world.getBlock(sx, y + 2, sz);

      if (b !== BLOCK.AIR && b !== BLOCK.WATER && above1 === BLOCK.AIR && above2 === BLOCK.AIR) {
        if (!isDay || y < 22) {
          // Nighttime surface or underground dark cave: spawn hostile mob!
          const r = Math.random();
          const type: MobType = r < 0.28 ? "zombie" : r < 0.52 ? "skeleton" : r < 0.72 ? "spider" : r < 0.88 ? "creeper" : "enderman";
          this.spawnMob(type, sx + 0.5, y + 1.05, sz + 0.5);
        } else if (b === BLOCK.GRASS || b === BLOCK.SNOW) {
          // Daylight surface grass or snowy forest: spawn animals & wolves!
          const biome = this.world.getBiomeAt(sx, sz).name;
          const r = Math.random();
          let type: MobType;
          if (biome === "Snowy Peaks" || (biome === "Oak Forest" && r < 0.22)) {
            type = "wolf";
          } else {
            type = r < 0.34 ? "pig" : r < 0.66 ? "cow" : r < 0.9 ? "sheep" : "wolf";
          }
          this.spawnMob(type, sx + 0.5, y + 1.05, sz + 0.5);
        }
        break;
      }
    }
  }

  dispose() {
    for (const mob of this.mobs) {
      this.scene.remove(mob.group);
    }
    this.mobs = [];
    for (const arr of this.arrows) {
      this.scene.remove(arr.mesh);
    }
    this.arrows = [];
    for (const p of this.pearls) {
      this.scene.remove(p.mesh);
    }
    this.pearls = [];
    for (const fb of this.fireballs) {
      this.scene.remove(fb.mesh);
    }
    this.fireballs = [];
    for (const tex of this.mobTextures) {
      tex.dispose();
    }
    this.mobTextures = [];
  }
}
