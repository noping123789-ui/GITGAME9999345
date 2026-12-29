import * as THREE from 'three';
import { SpatialEntry, SpatialHashGrid } from './SpatialHashGrid';
import { TerrainSystem } from './terrain';
import { VfxSystem } from './vfx';

export interface CrowdUnit {
  id: string;
  isBoss: boolean;
  team: 'teamA' | 'teamB' | 'boss';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  radius: number;
  scale: number;
  hp: number;
  maxHp: number;
  attackCd: number;
  swingTimer: number;
  seed: number;
  bodyHex: number;
  headHex: number;
  wingHex: number;
  weaponHex: number;
  bodyR: number;
  bodyG: number;
  bodyB: number;
  headR: number;
  headG: number;
  headB: number;
  wingR: number;
  wingG: number;
  wingB: number;
  wepR: number;
  wepG: number;
  wepB: number;
  cacheIdx: number;
}

export interface CrowdStepMetrics {
  activeHeroes: number;
  activeBosses: number;
  collisionPairs: number;
}

const MAX_CROWD_HEROES = 1000;
const MAX_CROWD_BOSSES = 1000;

function writeMat4XYZ(
  arr: Float32Array,
  offset: number,
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  s: number,
): void {
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  arr[offset] = cy * cz * s;
  arr[offset + 1] = (cx * sz + sx * sy * cz) * s;
  arr[offset + 2] = (sx * sz - cx * sy * cz) * s;
  arr[offset + 3] = 0;
  arr[offset + 4] = -cy * sz * s;
  arr[offset + 5] = (cx * cz - sx * sy * sz) * s;
  arr[offset + 6] = (sx * cz + cx * sy * sz) * s;
  arr[offset + 7] = 0;
  arr[offset + 8] = sy * s;
  arr[offset + 9] = -sx * cy * s;
  arr[offset + 10] = cx * cy * s;
  arr[offset + 11] = 0;
  arr[offset + 12] = tx;
  arr[offset + 13] = ty;
  arr[offset + 14] = tz;
  arr[offset + 15] = 1;
}

/**
 * GPU Instanced Crowd & Titan Boss Army Renderer.
 * Renders up to 1,000 Heroes + 1,000 Organic Boss Units simultaneously in 7 WebGL draw calls,
 * backed by O(1) SpatialHashGrid proximity & collision resolution.
 */
export class CrowdInstancer {
  public readonly group = new THREE.Group();
  private readonly units: CrowdUnit[] = [];
  private readonly grid = new SpatialHashGrid<CrowdUnit>(12);
  private readonly _neighbors: SpatialEntry<CrowdUnit>[] = [];

  // Hero instanced meshes (3 draw calls)
  private heroBodyInst: THREE.InstancedMesh;
  private heroHeadInst: THREE.InstancedMesh;
  private heroWeaponInst: THREE.InstancedMesh;

  // Boss creature instanced meshes (4 draw calls — towering colossi with giant weapons, zero BoxGeometry)
  private bossTorsoInst: THREE.InstancedMesh;
  private bossHeadInst: THREE.InstancedMesh;
  private bossWingHornInst: THREE.InstancedMesh;
  private bossWeaponInst: THREE.InstancedMesh;

  private activeHeroCount = 0;
  private activeBossCount = 0;
  private frameParity = 0;
  private frameTick = 0;

  private readonly _lastHeroSlot = new Int32Array(MAX_CROWD_HEROES).fill(-1);
  private readonly _lastBossSlot = new Int32Array(MAX_CROWD_BOSSES).fill(-1);

  private readonly colorTmp = new THREE.Color();
  private readonly _cullSphere = new THREE.Sphere();
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor(
    private terrain: TerrainSystem,
    private readonly vfx: VfxSystem,
  ) {
    this.group.name = 'GPUCrowdInstancer';
    this.group.visible = false;

    const hBodyGeo = new THREE.CapsuleGeometry(0.24, 0.62, 4, 8);
    hBodyGeo.translate(0, 0.72, 0);
    const hHeadGeo = new THREE.SphereGeometry(0.17, 8, 6);
    hHeadGeo.translate(0, 1.38, 0);
    const hWeaponGeo = new THREE.ConeGeometry(0.07, 1.15, 4);
    hWeaponGeo.translate(0.32, 1.08, 0.36);

    // Organic boss geometry (sculpted ovoid chest + snouted dragon/beast head + swept horns/wings)
    const bTorsoGeo = new THREE.CapsuleGeometry(0.68, 1.35, 5, 10);
    bTorsoGeo.translate(0, 1.45, 0);
    const bHeadGeo = new THREE.ConeGeometry(0.45, 1.05, 7);
    bHeadGeo.rotateX(Math.PI * 0.42);
    bHeadGeo.translate(0, 2.38, 0.58);
    const bWingGeo = new THREE.ConeGeometry(0.48, 2.2, 5);
    bWingGeo.rotateZ(Math.PI * 0.28);
    bWingGeo.translate(0, 2.25, -0.35);
    const bWeaponGeo = new THREE.ConeGeometry(0.24, 3.8, 4);
    bWeaponGeo.rotateX(Math.PI * 0.42);
    bWeaponGeo.translate(0.95, 1.85, 1.45);

    this.geos.push(hBodyGeo, hHeadGeo, hWeaponGeo, bTorsoGeo, bHeadGeo, bWingGeo, bWeaponGeo);

    const stdMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.44,
        metalness: 0.58,
      });
    const glowMat = () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      });

    const hBodyMat = stdMat();
    const hHeadMat = stdMat();
    const hWepMat = glowMat();
    const bTorsoMat = stdMat();
    const bHeadMat = stdMat();
    const bWingMat = glowMat();
    const bWeaponMat = glowMat();
    this.mats.push(hBodyMat, hHeadMat, hWepMat, bTorsoMat, bHeadMat, bWingMat, bWeaponMat);

    this.heroBodyInst = new THREE.InstancedMesh(hBodyGeo, hBodyMat, MAX_CROWD_HEROES);
    this.heroHeadInst = new THREE.InstancedMesh(hHeadGeo, hHeadMat, MAX_CROWD_HEROES);
    this.heroWeaponInst = new THREE.InstancedMesh(hWeaponGeo, hWepMat, MAX_CROWD_HEROES);

    this.bossTorsoInst = new THREE.InstancedMesh(bTorsoGeo, bTorsoMat, MAX_CROWD_BOSSES);
    this.bossHeadInst = new THREE.InstancedMesh(bHeadGeo, bHeadMat, MAX_CROWD_BOSSES);
    this.bossWingHornInst = new THREE.InstancedMesh(bWingGeo, bWingMat, MAX_CROWD_BOSSES);
    this.bossWeaponInst = new THREE.InstancedMesh(bWeaponGeo, bWeaponMat, MAX_CROWD_BOSSES);

    [
      this.heroBodyInst,
      this.heroHeadInst,
      this.heroWeaponInst,
      this.bossTorsoInst,
      this.bossHeadInst,
      this.bossWingHornInst,
      this.bossWeaponInst,
    ].forEach((inst) => {
      inst.frustumCulled = false;
      inst.count = 0;
      inst.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(inst.instanceMatrix.count * 3),
        3,
      );
      this.group.add(inst);
    });
  }

  public setTerrain(terrain: TerrainSystem) {
    this.terrain = terrain;
  }

  public configureCrowd(opts: {
    heroCount: number;
    bossCount: number;
    centerX: number;
    centerZ: number;
    radius: number;
  }) {
    this.units.length = 0;
    const heroes = Math.min(MAX_CROWD_HEROES, Math.max(0, opts.heroCount));
    const bosses = Math.min(MAX_CROWD_BOSSES, Math.max(0, opts.bossCount));
    this.activeHeroCount = heroes;
    this.activeBossCount = bosses;

    for (let i = 0; i < heroes; i++) {
      const team: 'teamA' | 'teamB' = i % 2 === 0 ? 'teamA' : 'teamB';
      const ang = (i / Math.max(1, heroes)) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 6 + Math.random() * Math.max(12, opts.radius * 0.85);
      const x = opts.centerX + Math.cos(ang) * dist;
      const z = opts.centerZ + Math.sin(ang) * dist;
      const y = this.terrain.getHeightAt(x, z);
      const bodyHex = team === 'teamA' ? 0x0284c7 : 0xe11d48;
      const headHex = team === 'teamA' ? 0x7dd3fc : 0xfda4af;
      const weaponHex = team === 'teamA' ? 0x38bdf8 : 0xf97316;
      this.colorTmp.setHex(bodyHex);
      const bodyR = this.colorTmp.r;
      const bodyG = this.colorTmp.g;
      const bodyB = this.colorTmp.b;
      this.colorTmp.setHex(headHex);
      const headR = this.colorTmp.r;
      const headG = this.colorTmp.g;
      const headB = this.colorTmp.b;
      this.colorTmp.setHex(weaponHex);
      const wepR = this.colorTmp.r;
      const wepG = this.colorTmp.g;
      const wepB = this.colorTmp.b;
      this.units.push({
        id: `crowd-h-${i}`,
        isBoss: false,
        team,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: ang + Math.PI,
        radius: 0.65,
        scale: 1.0,
        hp: 25000,
        maxHp: 25000,
        attackCd: Math.random() * 0.6,
        swingTimer: 0,
        seed: i * 1.13,
        bodyHex,
        headHex,
        wingHex: 0xffffff,
        weaponHex,
        bodyR,
        bodyG,
        bodyB,
        headR,
        headG,
        headB,
        wingR: 1,
        wingG: 1,
        wingB: 1,
        wepR,
        wepG,
        wepB,
        cacheIdx: i,
      });

      const hcOff = i * 3;
      const hbCol = this.heroBodyInst.instanceColor!.array as Float32Array;
      hbCol[hcOff] = bodyR;
      hbCol[hcOff + 1] = bodyG;
      hbCol[hcOff + 2] = bodyB;
      const hhCol = this.heroHeadInst.instanceColor!.array as Float32Array;
      hhCol[hcOff] = headR;
      hhCol[hcOff + 1] = headG;
      hhCol[hcOff + 2] = headB;
      const hwCol = this.heroWeaponInst.instanceColor!.array as Float32Array;
      hwCol[hcOff] = wepR;
      hwCol[hcOff + 1] = wepG;
      hwCol[hcOff + 2] = wepB;
    }

    const bossPalettes = [0xdc2626, 0x9333ea, 0x0891b2, 0xd97706, 0x059669, 0x4f46e5];
    for (let i = 0; i < bosses; i++) {
      const ang = (i / Math.max(1, bosses)) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 16 + Math.random() * Math.max(28, opts.radius);
      const x = opts.centerX + Math.cos(ang) * dist;
      const z = opts.centerZ + Math.sin(ang) * dist;
      const y = this.terrain.getHeightAt(x, z);
      // Giant Colossal Bosses ONLY (zero tiny bosses: ~14m..22m tall!)
      const sc = 4.2 + (i % 5) * 0.65;
      const pal = bossPalettes[i % bossPalettes.length];
      const wingHex = i % 2 === 0 ? 0xfacc15 : 0x38bdf8;
      const weaponHex = i % 3 === 0 ? 0xf97316 : i % 3 === 1 ? 0xe11d48 : 0x22d3ee;
      this.colorTmp.setHex(pal);
      const bodyR = this.colorTmp.r;
      const bodyG = this.colorTmp.g;
      const bodyB = this.colorTmp.b;
      const headR = bodyR * 1.2;
      const headG = bodyG * 1.2;
      const headB = bodyB * 1.2;
      this.colorTmp.setHex(wingHex);
      const wingR = this.colorTmp.r;
      const wingG = this.colorTmp.g;
      const wingB = this.colorTmp.b;
      this.colorTmp.setHex(weaponHex);
      const wepR = this.colorTmp.r;
      const wepG = this.colorTmp.g;
      const wepB = this.colorTmp.b;
      this.units.push({
        id: `crowd-b-${i}`,
        isBoss: true,
        team: 'boss',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: ang + Math.PI,
        radius: 0.95 * sc,
        scale: sc,
        hp: 150000,
        maxHp: 150000,
        attackCd: Math.random() * 0.8,
        swingTimer: 0,
        seed: i * 1.71,
        bodyHex: pal,
        headHex: pal,
        wingHex,
        weaponHex,
        bodyR,
        bodyG,
        bodyB,
        headR,
        headG,
        headB,
        wingR,
        wingG,
        wingB,
        wepR,
        wepG,
        wepB,
        cacheIdx: heroes + i,
      });

      const bcOff = i * 3;
      const btCol = this.bossTorsoInst.instanceColor!.array as Float32Array;
      btCol[bcOff] = bodyR;
      btCol[bcOff + 1] = bodyG;
      btCol[bcOff + 2] = bodyB;
      const bhCol = this.bossHeadInst.instanceColor!.array as Float32Array;
      bhCol[bcOff] = headR;
      bhCol[bcOff + 1] = headG;
      bhCol[bcOff + 2] = headB;
      const bwCol = this.bossWingHornInst.instanceColor!.array as Float32Array;
      bwCol[bcOff] = wingR;
      bwCol[bcOff + 1] = wingG;
      bwCol[bcOff + 2] = wingB;
      const bwepCol = this.bossWeaponInst.instanceColor!.array as Float32Array;
      bwepCol[bcOff] = wepR;
      bwepCol[bcOff + 1] = wepG;
      bwepCol[bcOff + 2] = wepB;
    }

    this._lastHeroSlot.fill(-1);
    this._lastBossSlot.fill(-1);

    this.heroBodyInst.count = heroes;
    this.heroHeadInst.count = heroes;
    this.heroWeaponInst.count = heroes;
    this.bossTorsoInst.count = bosses;
    this.bossHeadInst.count = bosses;
    this.bossWingHornInst.count = bosses;
    this.bossWeaponInst.count = bosses;

    for (const inst of [
      this.heroBodyInst,
      this.heroHeadInst,
      this.heroWeaponInst,
      this.bossTorsoInst,
      this.bossHeadInst,
      this.bossWingHornInst,
      this.bossWeaponInst,
    ]) {
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }

    this.group.visible = heroes > 0 || bosses > 0;
  }

  public clear() {
    this.units.length = 0;
    this.activeHeroCount = 0;
    this.activeBossCount = 0;
    this._lastHeroSlot.fill(-1);
    this._lastBossSlot.fill(-1);
    this.heroBodyInst.count = 0;
    this.heroHeadInst.count = 0;
    this.heroWeaponInst.count = 0;
    this.bossTorsoInst.count = 0;
    this.bossHeadInst.count = 0;
    this.bossWingHornInst.count = 0;
    this.bossWeaponInst.count = 0;
    this.group.visible = false;
  }

  public triggerMassAoE(cx: number, cy: number, cz: number, radius: number): number {
    let affected = 0;
    const rSq = radius * radius;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      const dx = u.x - cx;
      const dz = u.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= rSq && dSq > 0.01) {
        const d = Math.sqrt(dSq);
        u.vx += (dx / d) * 18;
        u.vz += (dz / d) * 18;
        affected++;
      }
    }
    this.vfx.spawnChiExplosion(cx, cy, cz, 0xfacc15, Math.min(18, radius));
    this.vfx.spawnMagicCircle(cx, cy, cz, 0x38bdf8, Math.min(16, radius), 0.9);
    return affected;
  }

  public step(
    dt: number,
    elapsed: number,
    centerX: number,
    centerZ: number,
    frustum?: THREE.Frustum,
    camX?: number,
    camZ?: number,
  ): CrowdStepMetrics {
    if (this.units.length === 0) {
      return { activeHeroes: 0, activeBosses: 0, collisionPairs: 0 };
    }
    this.frameParity = (this.frameParity + 1) & 1;
    this.frameTick = (this.frameTick + 1) & 3;

    this.grid.clear();
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      this.grid.insert(u.id, u.x, u.z, u.radius, u);
    }

    const hBodyMatArr = this.heroBodyInst.instanceMatrix.array as Float32Array;
    const hHeadMatArr = this.heroHeadInst.instanceMatrix.array as Float32Array;
    const hWepMatArr = this.heroWeaponInst.instanceMatrix.array as Float32Array;
    const hBodyColArr = this.heroBodyInst.instanceColor!.array as Float32Array;
    const hHeadColArr = this.heroHeadInst.instanceColor!.array as Float32Array;
    const hWepColArr = this.heroWeaponInst.instanceColor!.array as Float32Array;

    const bTorsoMatArr = this.bossTorsoInst.instanceMatrix.array as Float32Array;
    const bHeadMatArr = this.bossHeadInst.instanceMatrix.array as Float32Array;
    const bWingMatArr = this.bossWingHornInst.instanceMatrix.array as Float32Array;
    const bWepMatArr = this.bossWeaponInst.instanceMatrix.array as Float32Array;
    const bTorsoColArr = this.bossTorsoInst.instanceColor!.array as Float32Array;
    const bHeadColArr = this.bossHeadInst.instanceColor!.array as Float32Array;
    const bWingColArr = this.bossWingHornInst.instanceColor!.array as Float32Array;
    const bWepColArr = this.bossWeaponInst.instanceColor!.array as Float32Array;

    let heroColorDirty = false;
    let bossColorDirty = false;
    let collisionPairs = 0;
    let hIdx = 0;
    let bIdx = 0;
    const hasCam = typeof camX === 'number' && typeof camZ === 'number';
    const farDistSq = 140 * 140;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.attackCd > 0) u.attackCd -= dt;
      if (u.swingTimer > 0) u.swingTimer = Math.max(0, u.swingTimer - dt);

      const isFarFromCam =
        hasCam && (u.x - camX!) * (u.x - camX!) + (u.z - camZ!) * (u.z - camZ!) > farDistSq;
      const runQuery = !isFarFromCam || (i & 3) === this.frameTick;

      if (runQuery) {
        const neighbors = this.grid.queryRadius(u.x, u.z, 18, this._neighbors);
        let nearestEnemy: CrowdUnit | null = null;
        let bestDistSq = 18 * 18;

        for (let j = 0; j < neighbors.length; j++) {
          const o = neighbors[j].item;
          if (o.id === u.id) continue;
          const dx = o.x - u.x;
          const dz = o.z - u.z;
          const dSq = dx * dx + dz * dz;
          const minR = u.radius + o.radius;
          if (dSq < minR * minR && dSq > 0.0001) {
            collisionPairs++;
            const d = Math.sqrt(dSq);
            const push = (minR - d) * 0.45;
            u.x -= (dx / d) * push;
            u.z -= (dz / d) * push;
          }
          if (o.team !== u.team && dSq < bestDistSq) {
            bestDistSq = dSq;
            nearestEnemy = o;
          }
        }

        if (nearestEnemy) {
          const dx = nearestEnemy.x - u.x;
          const dz = nearestEnemy.z - u.z;
          const d = Math.max(0.1, Math.sqrt(bestDistSq));
          u.yaw = Math.atan2(dx, dz);
          const reach = u.radius + nearestEnemy.radius + 1.1;
          if (d > reach) {
            const spd = u.isBoss ? 14.5 : 11.4;
            u.vx += ((dx / d) * spd - u.vx) * Math.min(1, dt * 6);
            u.vz += ((dz / d) * spd - u.vz) * Math.min(1, dt * 6);
            if (u.isBoss && u.vy === 0 && d > 10 && Math.random() < 0.75 * dt) {
              u.vy = 15.5;
            }
          } else if (u.attackCd <= 0) {
            u.attackCd = 0.65 + Math.random() * 0.45;
            u.swingTimer = 0.28;
            nearestEnemy.vx += (dx / d) * (u.isBoss ? 14.5 : 3.5);
            nearestEnemy.vz += (dz / d) * (u.isBoss ? 14.5 : 3.5);
            if (u.isBoss && u.vy === 0 && Math.random() < 0.35) {
              u.vy = 11.5;
            }
          }
        } else {
          // Converge toward battle center
          const dx = centerX - u.x;
          const dz = centerZ - u.z;
          const d = Math.hypot(dx, dz);
          if (d > 8) {
            u.yaw = Math.atan2(dx, dz);
            u.vx += ((dx / d) * (u.isBoss ? 13.5 : 9.6) - u.vx) * Math.min(1, dt * 4);
            u.vz += ((dz / d) * (u.isBoss ? 13.5 : 9.6) - u.vz) * Math.min(1, dt * 4);
          }
        }
      }

      u.x += u.vx * dt;
      u.z += u.vz * dt;
      u.vx *= 0.9;
      u.vz *= 0.9;

      let inView = true;
      if (frustum) {
        this._cullSphere.center.set(u.x, u.y + (u.isBoss ? u.scale * 1.4 : 1.0), u.z);
        this._cullSphere.radius = u.isBoss ? u.scale * 2.4 + 4.0 : 3.5;
        inView = frustum.intersectsSphere(this._cullSphere);
      }
      const farOff = !inView && isFarFromCam;

      const isAerialUnit = !u.isBoss && i % 6 === 0;
      const sampleTerrain = farOff
        ? (i & 3) === this.frameTick
        : (i & 1) === this.frameParity || isAerialUnit || u.vy !== 0;
      if (sampleTerrain) {
        const groundY = this.terrain.getHeightAt(u.x, u.z);
        if (isAerialUnit) {
          u.y = groundY + 5.4 + Math.sin(elapsed * 2.4 + u.seed) * 3.8;
        } else if (u.vy !== 0 || u.y > groundY + 0.05) {
          u.vy -= 28 * dt;
          u.y += u.vy * dt;
          if (u.y <= groundY) {
            u.y = groundY;
            u.vy = 0;
          }
        } else {
          u.y = groundY;
        }
      }

      // Skip matrix/color compaction & GPU upload for off-camera units
      if (!inView) continue;

      const bob = isAerialUnit ? 0 : Math.abs(Math.sin(elapsed * 8.5 + u.seed)) * (u.isBoss ? 0.35 : 0.14);
      const ty = u.y + bob;
      const spinYaw = u.swingTimer > 0 && !u.isBoss ? u.yaw + (1 - u.swingTimer / 0.28) * Math.PI * 2 : u.yaw;
      const pitchLean = isAerialUnit ? 0.34 : 0;
      const bankRoll = isAerialUnit ? Math.sin(elapsed * 2.4 + u.seed) * 0.35 : 0;

      if (u.isBoss) {
        const mOff = bIdx * 16;
        writeMat4XYZ(bTorsoMatArr, mOff, u.x, ty, u.z, pitchLean, spinYaw, bankRoll, u.scale);
        bHeadMatArr.set(bTorsoMatArr.subarray(mOff, mOff + 16), mOff);
        if (u.swingTimer > 0) {
          writeMat4XYZ(
            bWingMatArr,
            mOff,
            u.x,
            ty,
            u.z,
            Math.sin((u.swingTimer / 0.28) * Math.PI) * 0.45,
            spinYaw,
            0,
            u.scale,
          );
          bWepMatArr.set(bWingMatArr.subarray(mOff, mOff + 16), mOff);
        } else {
          bWingMatArr.set(bTorsoMatArr.subarray(mOff, mOff + 16), mOff);
          bWepMatArr.set(bTorsoMatArr.subarray(mOff, mOff + 16), mOff);
        }
        if (this._lastBossSlot[bIdx] !== u.cacheIdx) {
          this._lastBossSlot[bIdx] = u.cacheIdx;
          bossColorDirty = true;
          const cOff = bIdx * 3;
          bTorsoColArr[cOff] = u.bodyR;
          bTorsoColArr[cOff + 1] = u.bodyG;
          bTorsoColArr[cOff + 2] = u.bodyB;
          bHeadColArr[cOff] = u.headR;
          bHeadColArr[cOff + 1] = u.headG;
          bHeadColArr[cOff + 2] = u.headB;
          bWingColArr[cOff] = u.wingR;
          bWingColArr[cOff + 1] = u.wingG;
          bWingColArr[cOff + 2] = u.wingB;
          bWepColArr[cOff] = u.wepR;
          bWepColArr[cOff + 1] = u.wepG;
          bWepColArr[cOff + 2] = u.wepB;
        }
        bIdx++;
      } else {
        const mOff = hIdx * 16;
        writeMat4XYZ(hBodyMatArr, mOff, u.x, ty, u.z, pitchLean, spinYaw, bankRoll, u.scale);
        hHeadMatArr.set(hBodyMatArr.subarray(mOff, mOff + 16), mOff);
        if (u.swingTimer > 0) {
          writeMat4XYZ(
            hWepMatArr,
            mOff,
            u.x,
            ty,
            u.z,
            Math.sin((u.swingTimer / 0.28) * Math.PI) * 0.9,
            spinYaw,
            bankRoll,
            u.scale,
          );
        } else {
          hWepMatArr.set(hBodyMatArr.subarray(mOff, mOff + 16), mOff);
        }
        if (this._lastHeroSlot[hIdx] !== u.cacheIdx) {
          this._lastHeroSlot[hIdx] = u.cacheIdx;
          heroColorDirty = true;
          const cOff = hIdx * 3;
          hBodyColArr[cOff] = u.bodyR;
          hBodyColArr[cOff + 1] = u.bodyG;
          hBodyColArr[cOff + 2] = u.bodyB;
          hHeadColArr[cOff] = u.headR;
          hHeadColArr[cOff + 1] = u.headG;
          hHeadColArr[cOff + 2] = u.headB;
          hWepColArr[cOff] = u.wepR;
          hWepColArr[cOff + 1] = u.wepG;
          hWepColArr[cOff + 2] = u.wepB;
        }
        hIdx++;
      }
    }

    this.heroBodyInst.count = hIdx;
    this.heroHeadInst.count = hIdx;
    this.heroWeaponInst.count = hIdx;
    this.bossTorsoInst.count = bIdx;
    this.bossHeadInst.count = bIdx;
    this.bossWingHornInst.count = bIdx;
    this.bossWeaponInst.count = bIdx;

    if (hIdx > 0) {
      const hm = hIdx * 16;
      const hc = hIdx * 3;
      for (const inst of [this.heroBodyInst, this.heroHeadInst, this.heroWeaponInst]) {
        inst.instanceMatrix.clearUpdateRanges();
        inst.instanceMatrix.addUpdateRange(0, hm);
        inst.instanceMatrix.needsUpdate = true;
        if (heroColorDirty && inst.instanceColor) {
          inst.instanceColor.clearUpdateRanges();
          inst.instanceColor.addUpdateRange(0, hc);
          inst.instanceColor.needsUpdate = true;
        }
      }
    }
    if (bIdx > 0) {
      const bm = bIdx * 16;
      const bc = bIdx * 3;
      for (const inst of [this.bossTorsoInst, this.bossHeadInst, this.bossWingHornInst, this.bossWeaponInst]) {
        inst.instanceMatrix.clearUpdateRanges();
        inst.instanceMatrix.addUpdateRange(0, bm);
        inst.instanceMatrix.needsUpdate = true;
        if (bossColorDirty && inst.instanceColor) {
          inst.instanceColor.clearUpdateRanges();
          inst.instanceColor.addUpdateRange(0, bc);
          inst.instanceColor.needsUpdate = true;
        }
      }
    }

    return {
      activeHeroes: hIdx,
      activeBosses: bIdx,
      collisionPairs,
    };
  }

  public getActiveCounts(): { heroes: number; bosses: number } {
    return { heroes: this.activeHeroCount, bosses: this.activeBossCount };
  }

  public dispose() {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}
