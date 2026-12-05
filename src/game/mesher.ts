import * as THREE from "three";
import { BLOCK, BLOCK_DEFS, type BlockNum } from "./blocks";
import type { BlockTileMap } from "./textures";
import { CHUNK_SIZE, WORLD_HEIGHT, type InfiniteWorld } from "./world";

interface FaceSpec {
  dir: [number, number, number];
  corners: Array<[number, number, number]>;
  uvKind: "top" | "bottom" | "side";
  shade: number;
}

const FACES: FaceSpec[] = [
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    uvKind: "top",
    shade: 1.0,
  },
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    uvKind: "bottom",
    shade: 0.62,
  },
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    uvKind: "side",
    shade: 0.88,
  },
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    uvKind: "side",
    shade: 0.84,
  },
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    uvKind: "side",
    shade: 0.92,
  },
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    uvKind: "side",
    shade: 0.80,
  },
];

const AO_CURVE = [0.46, 0.66, 0.84, 1.0];

function isOpaqueForAO(world: InfiniteWorld, x: number, y: number, z: number): number {
  const b = world.getBlock(x, y, z);
  if (b === BLOCK.AIR) return 0;
  return BLOCK_DEFS[b].transparent ? 0 : 1;
}

function vertexAO(
  world: InfiniteWorld,
  bx: number,
  by: number,
  bz: number,
  nx: number,
  ny: number,
  nz: number,
  vx: number,
  vy: number,
  vz: number,
): number {
  const ox = bx + nx;
  const oy = by + ny;
  const oz = bz + nz;
  let side1 = 0;
  let side2 = 0;
  let corner = 0;

  if (nx !== 0) {
    const dy = vy === 1 ? 1 : -1;
    const dz = vz === 1 ? 1 : -1;
    side1 = isOpaqueForAO(world, ox, oy + dy, oz);
    side2 = isOpaqueForAO(world, ox, oy, oz + dz);
    corner = side1 && side2 ? 1 : isOpaqueForAO(world, ox, oy + dy, oz + dz);
  } else if (ny !== 0) {
    const dx = vx === 1 ? 1 : -1;
    const dz = vz === 1 ? 1 : -1;
    side1 = isOpaqueForAO(world, ox + dx, oy, oz);
    side2 = isOpaqueForAO(world, ox, oy, oz + dz);
    corner = side1 && side2 ? 1 : isOpaqueForAO(world, ox + dx, oy, oz + dz);
  } else {
    const dx = vx === 1 ? 1 : -1;
    const dy = vy === 1 ? 1 : -1;
    side1 = isOpaqueForAO(world, ox + dx, oy, oz);
    side2 = isOpaqueForAO(world, ox, oy + dy, oz);
    corner = side1 && side2 ? 1 : isOpaqueForAO(world, ox + dx, oy + dy, oz);
  }
  return side1 && side2 ? 0 : 3 - (side1 + side2 + corner);
}

interface MeshBuf {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
  vCount: number;
}

function createBuf(): MeshBuf {
  return { pos: [], norm: [], uv: [], col: [], idx: [], vCount: 0 };
}

function toGeometry(buf: MeshBuf): THREE.BufferGeometry | null {
  if (buf.vCount === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(buf.pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(buf.norm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(buf.uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(buf.col, 3));
  geo.setIndex(buf.idx);
  geo.computeBoundingSphere();
  return geo;
}

function emitBox(
  buf: MeshBuf,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  tileSet: BlockTileMap,
  bright = 1.0,
) {
  for (let f = 0; f < 6; f++) {
    const face = FACES[f];
    const [nx, ny, nz] = face.dir;
    const uv = tileSet[face.uvKind];
    const vc = buf.vCount;
    const cShade = Math.min(1, face.shade * bright);
    for (let c = 0; c < 4; c++) {
      const [vx, vy, vz] = face.corners[c];
      buf.pos.push(vx ? maxX : minX, vy ? maxY : minY, vz ? maxZ : minZ);
      buf.norm.push(nx, ny, nz);
      buf.col.push(cShade, cShade, cShade);
    }
    buf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);
    buf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    buf.vCount += 4;
  }
}

function emitTorch(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x + 0.41, y, z + 0.41, x + 0.59, y + 0.68, z + 0.59, tileSet, 1.15);
}

function emitEndRod(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  // Base pedestal + slender glowing rod
  emitBox(buf, x + 0.31, y, z + 0.31, x + 0.69, y + 0.14, z + 0.69, tileSet, 1.0);
  emitBox(buf, x + 0.4, y + 0.14, z + 0.4, x + 0.6, y + 0.96, z + 0.6, tileSet, 1.25);
}

function emitBrewingStand(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  // Cobble baseplate + center blaze rod + cross arm
  emitBox(buf, x + 0.12, y, z + 0.12, x + 0.88, y + 0.14, z + 0.88, tileSet, 0.95);
  emitBox(buf, x + 0.42, y + 0.14, z + 0.42, x + 0.58, y + 0.88, z + 0.58, tileSet, 1.15);
  emitBox(buf, x + 0.2, y + 0.56, z + 0.44, x + 0.8, y + 0.68, z + 0.56, tileSet, 1.05);
}

function emitDragonEgg(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x + 0.18, y, z + 0.18, x + 0.82, y + 0.2, z + 0.82, tileSet, 1.0);
  emitBox(buf, x + 0.12, y + 0.2, z + 0.12, x + 0.88, y + 0.62, z + 0.88, tileSet, 1.05);
  emitBox(buf, x + 0.22, y + 0.62, z + 0.22, x + 0.78, y + 0.86, z + 0.78, tileSet, 1.05);
  emitBox(buf, x + 0.34, y + 0.86, z + 0.34, x + 0.66, y + 1.0, z + 0.66, tileSet, 1.1);
}

function emitDoor(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap, open = false) {
  if (open) {
    emitBox(buf, x, y, z, x + 0.19, y + 1, z + 1, tileSet, 1.0);
  } else {
    emitBox(buf, x, y, z, x + 1, y + 1, z + 0.19, tileSet, 1.0);
  }
}

function emitLadder(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x + 0.08, y, z, x + 0.92, y + 1, z + 0.09, tileSet, 1.0);
}

function emitEndPortalSurface(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x, y + 0.65, z, x + 1, y + 0.75, z + 1, tileSet, 1.3);
}

function emitChest(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x + 0.0625, y, z + 0.0625, x + 0.9375, y + 0.875, z + 0.9375, tileSet, 1.0);
  // Front iron lock latch
  emitBox(buf, x + 0.4375, y + 0.45, z + 0.03, x + 0.5625, y + 0.68, z + 0.0625, tileSet, 1.35);
}

function emitCactus(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  emitBox(buf, x + 0.0625, y, z + 0.0625, x + 0.9375, y + 1, z + 0.9375, tileSet, 1.0);
}

function emitBed(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  // 4 wooden corner legs
  emitBox(buf, x, y, z, x + 0.19, y + 0.2, z + 0.19, tileSet, 0.85);
  emitBox(buf, x + 0.81, y, z, x + 1, y + 0.2, z + 0.19, tileSet, 0.85);
  emitBox(buf, x, y, z + 0.81, x + 0.19, y + 0.2, z + 1, tileSet, 0.85);
  emitBox(buf, x + 0.81, y, z + 0.81, x + 1, y + 0.2, z + 1, tileSet, 0.85);
  // Mattress & blanket
  emitBox(buf, x, y + 0.2, z, x + 1, y + 0.56, z + 1, tileSet, 1.0);
  // Raised pillow slab at head end
  emitBox(buf, x + 0.08, y + 0.56, z + 0.06, x + 0.92, y + 0.65, z + 0.36, tileSet, 1.25);
}

function emitCross(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap, height = 0.95) {
  const uv = tileSet.side;
  for (let flip = 0; flip < 2; flip++) {
    const vc = buf.vCount;
    buf.pos.push(
      x + 0.15, y, z + 0.15,
      x + 0.85, y, z + 0.85,
      x + 0.85, y + height, z + 0.85,
      x + 0.15, y + height, z + 0.15,
    );
    buf.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    buf.col.push(0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95);
    buf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);
    if (flip === 0) {
      buf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    } else {
      buf.idx.push(vc + 2, vc + 1, vc, vc + 3, vc + 2, vc);
    }
    buf.vCount += 4;
  }

  for (let flip = 0; flip < 2; flip++) {
    const vc = buf.vCount;
    buf.pos.push(
      x + 0.15, y, z + 0.85,
      x + 0.85, y, z + 0.15,
      x + 0.85, y + height, z + 0.15,
      x + 0.15, y + height, z + 0.85,
    );
    buf.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    buf.col.push(0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95);
    buf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);
    if (flip === 0) {
      buf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    } else {
      buf.idx.push(vc + 2, vc + 1, vc, vc + 3, vc + 2, vc);
    }
    buf.vCount += 4;
  }
}

function emitWire(buf: MeshBuf, x: number, y: number, z: number, tileSet: BlockTileMap) {
  const uv = tileSet.top;
  const vc = buf.vCount;
  const yH = y + 0.02;
  buf.pos.push(
    x, yH, z + 1,
    x + 1, yH, z + 1,
    x + 1, yH, z,
    x, yH, z,
  );
  buf.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  buf.col.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1);
  buf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);
  buf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
  buf.vCount += 4;
}

export interface ChunkGeometries {
  opaque: THREE.BufferGeometry | null;
  water: THREE.BufferGeometry | null;
}

export function buildChunkGeometries(
  world: InfiniteWorld,
  tiles: Record<BlockNum, BlockTileMap>,
  cx: number,
  cz: number,
): ChunkGeometries {
  const data = world.ensureChunk(cx, cz);
  const opaqueBuf = createBuf();
  const waterBuf = createBuf();
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const yOff = y << 8;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const zOff = yOff | (lz << 4);
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const b = data[zOff | lx] as BlockNum;
        if (b === BLOCK.AIR) continue;
        const wx = baseX + lx;
        const def = BLOCK_DEFS[b];
        const tileSet = tiles[b];

        if (def.isTorch || def.isLever) {
          emitTorch(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.END_ROD) {
          emitEndRod(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.BREWING_STAND) {
          emitBrewingStand(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.DRAGON_EGG) {
          emitDragonEgg(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.WOOD_DOOR || b === BLOCK.WOOD_DOOR_OPEN) {
          emitDoor(opaqueBuf, wx, y, wz, tileSet, b === BLOCK.WOOD_DOOR_OPEN);
          continue;
        }

        if (b === BLOCK.LADDER) {
          emitLadder(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.END_PORTAL) {
          emitEndPortalSurface(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.CHEST) {
          emitChest(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.CACTUS) {
          emitCactus(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.BED) {
          emitBed(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (def.isFlower) {
          emitCross(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (def.isCrop) {
          const cropH = 0.4 + (def.cropStage ?? 0) * 0.18;
          emitCross(opaqueBuf, wx, y, wz, tileSet, cropH);
          continue;
        }

        if (def.isWire) {
          emitWire(opaqueBuf, wx, y, wz, tileSet);
          continue;
        }

        if (b === BLOCK.WATER) {
          // Only render water faces next to AIR (lower top surface slightly like real Minecraft!)
          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const [nx, ny, nz] = face.dir;
            const neighbor = world.getBlock(wx + nx, y + ny, wz + nz);
            if (neighbor === BLOCK.WATER || (!BLOCK_DEFS[neighbor].transparent && neighbor !== BLOCK.AIR)) continue;
            const uv = tileSet[face.uvKind];
            const vc = waterBuf.vCount;
            const topDrop = ny === 1 ? -0.12 : 0;
            for (let c = 0; c < 4; c++) {
              const [vx, vy, vz] = face.corners[c];
              const yPos = vy === 1 && world.getBlock(wx, y + 1, wz) !== BLOCK.WATER ? y + 0.88 : y + vy + topDrop;
              waterBuf.pos.push(wx + vx, yPos, wz + vz);
              waterBuf.norm.push(nx, ny, nz);
              waterBuf.col.push(face.shade, face.shade, face.shade);
            }
            waterBuf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);
            waterBuf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
            waterBuf.vCount += 4;
          }
          continue;
        }

        // Standard solid/cutout block
        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const [nx, ny, nz] = face.dir;
          const neighbor = world.getBlock(wx + nx, y + ny, wz + nz);
          if (neighbor !== BLOCK.AIR) {
            const nDef = BLOCK_DEFS[neighbor];
            // Cull face if neighbor is opaque, OR if both are same transparent/fluid block
            if (!nDef.transparent) continue;
            if (b === BLOCK.GLASS && neighbor === BLOCK.GLASS) continue;
            if (b === BLOCK.LAVA && neighbor === BLOCK.LAVA) continue;
            if (b === BLOCK.NETHER_PORTAL && neighbor === BLOCK.NETHER_PORTAL) continue;
          }

          const uv = tileSet[face.uvKind];
          const aoLevels: [number, number, number, number] = [3, 3, 3, 3];
          const vc = opaqueBuf.vCount;
          const height =
            b === BLOCK.FARMLAND || b === BLOCK.FARMLAND_MOIST
              ? 0.9375
              : b === BLOCK.ENCHANTING_TABLE
                ? 0.75
                : 1.0;
          const isEmissiveBlock =
            b === BLOCK.LAVA ||
            b === BLOCK.NETHER_PORTAL ||
            b === BLOCK.GLOWSTONE ||
            b === BLOCK.REDSTONE_LAMP_LIT;

          for (let c = 0; c < 4; c++) {
            const [vx, vy, vz] = face.corners[c];
            const actualY = vy === 1 ? y + height : y + vy;
            opaqueBuf.pos.push(wx + vx, actualY, wz + vz);
            opaqueBuf.norm.push(nx, ny, nz);
            const ao = vertexAO(world, wx, y, wz, nx, ny, nz, vx, vy, vz);
            aoLevels[c] = ao;
            const light = isEmissiveBlock ? 1.0 : AO_CURVE[ao] * face.shade;
            opaqueBuf.col.push(light, light, light);
          }

          opaqueBuf.uv.push(uv.u0, uv.vBot, uv.u1, uv.vBot, uv.u1, uv.vTop, uv.u0, uv.vTop);

          if (aoLevels[0] + aoLevels[2] > aoLevels[1] + aoLevels[3]) {
            opaqueBuf.idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
          } else {
            opaqueBuf.idx.push(vc + 1, vc + 2, vc + 3, vc + 1, vc + 3, vc);
          }
          opaqueBuf.vCount += 4;
        }
      }
    }
  }

  return {
    opaque: toGeometry(opaqueBuf),
    water: toGeometry(waterBuf),
  };
}
