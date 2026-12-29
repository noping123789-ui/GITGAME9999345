/**
 * Eteru-ThreeJS-VFX Ultra-Fast Shader Library
 * Adapted from https://github.com/SunneV/Eteru-ThreeJS-VFX (Apache License 2.0)
 *
 * Re-engineered for locked 60+ FPS in large 30-commander + boss + legion battles:
 *   - ZERO eFbm / multi-octave noise loops in vertex OR fragment shaders
 *   - Tight zero-allocation GPU pools (max 16 active draw calls total across all 8 effects)
 *   - Single-layer crisp geometry (no 3–5× stacked overdraw spheres or double planes)
 *   - Per-pool spawn cooldowns so simultaneous NPC casts never spike frame time
 *   - Pure algebraic sin/cos plasma, hex honeycomb, caustic waves, & runic calligraphy
 */
import * as THREE from 'three';
import type { SkillElement } from './SkillCore';
import { getVfxIntensity } from './UpgradeCatalog100';

export interface EteruPalette {
  shadow: number;
  mid: number;
  high: number;
}

export const ETERU_ELEMENT_PALETTES: Record<SkillElement, EteruPalette> = {
  fire: { shadow: 0x6b1408, mid: 0xff5a1f, high: 0xffe49e },
  ice: { shadow: 0x0b3a66, mid: 0x38bdf8, high: 0xe0f7ff },
  lightning: { shadow: 0x262078, mid: 0x60a5fa, high: 0xf4f8ff },
  water: { shadow: 0x08385c, mid: 0x0ea5e9, high: 0xbae6fd },
  wind: { shadow: 0x0d4f4a, mid: 0x34d399, high: 0xdcfce7 },
  earth: { shadow: 0x452b12, mid: 0xd97706, high: 0xfde68a },
  holy: { shadow: 0x6e4f0e, mid: 0xfbbf24, high: 0xfffbe6 },
  light: { shadow: 0x7c5c10, mid: 0xfde047, high: 0xffffff },
  nature: { shadow: 0x0f3d1e, mid: 0x22c55e, high: 0xd9f99d },
  shadow: { shadow: 0x120821, mid: 0x6d28d9, high: 0xd8b4fe },
  void: { shadow: 0x1e083b, mid: 0x9333ea, high: 0xf0abfc },
  cosmic: { shadow: 0x131954, mid: 0x6366f1, high: 0xe0e7ff },
  dragon: { shadow: 0x5c1118, mid: 0xf97316, high: 0xfef08a },
  qi: { shadow: 0x0c4a6e, mid: 0x2dd4bf, high: 0xe6fffb },
  physical: { shadow: 0x475569, mid: 0x94a3b8, high: 0xf8fafc },
};

const ETERU_FAST_GLSL = /* glsl */ `
  float eSat(float x) { return clamp(x, 0.0, 1.0); }
  float eHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  // Ultra-fast single-pass trig turbulence (~10x faster than multi-octave FBM)
  float eWave(vec2 p) {
    float a = sin(p.x * 2.1 + sin(p.y * 1.7)) * cos(p.y * 1.9 - sin(p.x * 1.3));
    float b = sin((p.x + p.y) * 3.1 - a * 1.2);
    return eSat(0.5 + 0.3 * a + 0.2 * b);
  }
  vec3 eRamp(float t, vec3 c0, vec3 c1, vec3 c2) {
    float s = eSat(t);
    return s < 0.5 ? mix(c0, c1, s * 2.0) : mix(c1, c2, (s - 0.5) * 2.0);
  }
`;

const ETERU_HEX_GLSL = /* glsl */ `
  float eHexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, vec2(0.5, 0.8660254)), p.x);
  }
  float eHexEdge(vec2 uv) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(uv, r) - h;
    vec2 b = mod(uv - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    return 0.5 - eHexDist(gv);
  }
`;

interface RunicRingSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  spinSpeed: number;
}

interface BarrierDomeSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface PortalGateSlot {
  group: THREE.Group;
  discMat: THREE.ShaderMaterial;
  torusMesh: THREE.Mesh;
  torusMat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface ArcBoltSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  stepTimer: number;
}

interface SolarOrbSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface WindCrescentSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  speed: number;
  baseScale: number;
  roll: number;
}

interface VolumePlumeSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  height: number;
}

interface WingPairSlot {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  halo: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface PhoenixSlot {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface MeteorSlot {
  group: THREE.Group;
  rockMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  size: number;
}

interface SkyBeamSlot {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  height: number;
  sweepYaw: number;
  baseYaw: number;
}

interface CrystalBurstSlot {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface VolleySlot {
  group: THREE.Group;
  items: Array<{ mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; delay: number }>;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

interface StormCloudSlot {
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  flashMat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
}

interface BladeFurrowSlot {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  length: number;
  width: number;
}

interface AstrolabeRingSlot {
  group: THREE.Group;
  rings: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  spinSpeed: number;
}

interface ShockwaveDiskSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface SlashXMarkSlot {
  group: THREE.Group;
  matA: THREE.ShaderMaterial;
  matB: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SpiralVortexSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  height: number;
}

interface SwordRainHaloSlot {
  group: THREE.Group;
  swords: Array<{ mesh: THREE.Mesh; startY: number; offsetX: number; offsetZ: number; delay: number }>;
  haloMat: THREE.MeshBasicMaterial;
  swordMat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
}

interface SolarLensingSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

// Full-fidelity pooled GPU VFX caps (shared shader keys -> 1 WebGL program per type!)
const MAX_RUNIC_RINGS = 10;
const MAX_HEX_BARRIERS = 6;
const MAX_WATER_BARRIERS = 6;
const MAX_PORTAL_GATES = 6;
const MAX_ARC_BOLTS = 12;
const MAX_SOLAR_ORBS = 8;
const MAX_WIND_CRESCENTS = 12;
const MAX_VOLUME_PLUMES = 8;
const MAX_WING_PAIRS = 4;
const MAX_PHOENIX_BIRDS = 4;
const MAX_METEORS = 8;
const MAX_SKY_BEAMS = 6;
const MAX_CRYSTAL_BURSTS = 8;
const MAX_VOLLEYS = 8;
const MAX_STORM_CLOUDS = 5;
const MAX_BLADE_FURROWS = 10;
const MAX_ASTROLABES = 6;
const MAX_SHOCKWAVES = 10;
const MAX_SLASH_X = 10;
const MAX_VORTEX_CONES = 6;
const MAX_SWORD_HALOS = 6;
const MAX_LENSING_NOVAS = 6;

export class EteruVFXLibrary {
  public readonly group = new THREE.Group();

  private readonly runicRings: RunicRingSlot[] = [];
  private readonly hexBarriers: BarrierDomeSlot[] = [];
  private readonly waterBarriers: BarrierDomeSlot[] = [];
  private readonly portalGates: PortalGateSlot[] = [];
  private readonly arcBolts: ArcBoltSlot[] = [];
  private readonly solarOrbs: SolarOrbSlot[] = [];
  private readonly windCrescents: WindCrescentSlot[] = [];
  private readonly volumePlumes: VolumePlumeSlot[] = [];
  private readonly wingPairs: WingPairSlot[] = [];
  private readonly phoenixBirds: PhoenixSlot[] = [];
  private readonly meteors: MeteorSlot[] = [];
  private readonly skyBeams: SkyBeamSlot[] = [];
  private readonly crystalBursts: CrystalBurstSlot[] = [];
  private readonly volleys: VolleySlot[] = [];
  private readonly stormClouds: StormCloudSlot[] = [];
  private readonly bladeFurrows: BladeFurrowSlot[] = [];
  private readonly astrolabes: AstrolabeRingSlot[] = [];
  private readonly shockwaves: ShockwaveDiskSlot[] = [];
  private readonly slashXMarks: SlashXMarkSlot[] = [];
  private readonly vortexCones: SpiralVortexSlot[] = [];
  private readonly swordHalos: SwordRainHaloSlot[] = [];
  private readonly lensingNovas: SolarLensingSlot[] = [];

  private readonly geosToDispose: THREE.BufferGeometry[] = [];
  private readonly matsToDispose: THREE.Material[] = [];

  private readonly _scratchPal: EteruPalette = { shadow: 0x0b3a66, mid: 0x38bdf8, high: 0xe0f7ff };
  private readonly _tmpColor = new THREE.Color();
  private readonly _tmpHsl = { h: 0, s: 0, l: 0 };
  private readonly _cullSphere = new THREE.Sphere();
  private _frameNowMs = 0;
  private _nonPriorityCooldownMult = 1.0;
  private readonly _lastSpawnMs: Record<string, number> = {
    ring: 0,
    hex: 0,
    water: 0,
    portal: 0,
    arc: 0,
    orb: 0,
    crescent: 0,
    plume: 0,
    wings: 0,
    phoenix: 0,
    meteor: 0,
    beam: 0,
    crystal: 0,
    volley: 0,
    cloud: 0,
    furrow: 0,
    astrolabe: 0,
    shockwave: 0,
    slashx: 0,
    vortex: 0,
    swordhalo: 0,
    lensing: 0,
  };

  constructor() {
    this.group.name = 'EteruVFXLibraryGroup';
    this.initRunicRingPool();
    this.initHexBarrierPool();
    this.initWaterBarrierPool();
    this.initPortalGatePool();
    this.initArcBoltPool();
    this.initSolarOrbPool();
    this.initWindCrescentPool();
    this.initVolumePlumePool();
    this.initWingPairPool();
    this.initPhoenixPool();
    this.initMeteorPool();
    this.initSkyBeamPool();
    this.initCrystalBurstPool();
    this.initVolleyPool();
    this.initStormCloudPool();
    this.initBladeFurrowPool();
    this.initAstrolabePool();
    this.initShockwavePool();
    this.initSlashXPool();
    this.initSpiralVortexPool();
    this.initSwordRainHaloPool();
    this.initSolarLensingPool();
  }

  public setThrottleLevel(level: number) {
    this._nonPriorityCooldownMult = level >= 2 ? 1.35 : 1.0;
  }

  private isInView(frustum: THREE.Frustum | undefined, x: number, y: number, z: number, r: number): boolean {
    if (!frustum) return true;
    this._cullSphere.center.set(x, y, z);
    this._cullSphere.radius = r;
    return frustum.intersectsSphere(this._cullSphere);
  }

  private pickSlot<T extends { active: boolean; life: number; maxLife: number }>(pool: T[]): T {
    let oldest = pool[0];
    let bestAge = -1;
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (!s.active) return s;
      const age = s.life / Math.max(0.01, s.maxLife);
      if (age > bestAge) {
        bestAge = age;
        oldest = s;
      }
    }
    return oldest;
  }

  private allowSpawn(key: string, minIntervalMs: number, priority = false): boolean {
    if (priority) {
      this._lastSpawnMs[key] = this._frameNowMs;
      return true;
    }
    const now = this._frameNowMs;
    const effMin = minIntervalMs * this._nonPriorityCooldownMult;
    if (now - (this._lastSpawnMs[key] || 0) < effMin) return false;
    this._lastSpawnMs[key] = now;
    return true;
  }

  public prewarmShaders(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ) {
    const toggled: Array<{ obj: THREE.Object3D; prevVis: boolean; prevX: number; prevY: number; prevZ: number }> = [];
    const revealFirst = (obj?: THREE.Object3D) => {
      if (!obj) return;
      toggled.push({
        obj,
        prevVis: obj.visible,
        prevX: obj.position.x,
        prevY: obj.position.y,
        prevZ: obj.position.z,
      });
      obj.position.set(0, -9000, 0);
      obj.visible = true;
    };
    revealFirst(this.runicRings[0]?.mesh);
    revealFirst(this.hexBarriers[0]?.mesh);
    revealFirst(this.waterBarriers[0]?.mesh);
    revealFirst(this.portalGates[0]?.group);
    revealFirst(this.arcBolts[0]?.mesh);
    revealFirst(this.solarOrbs[0]?.mesh);
    revealFirst(this.windCrescents[0]?.mesh);
    revealFirst(this.volumePlumes[0]?.mesh);
    revealFirst(this.wingPairs[0]?.group);
    revealFirst(this.phoenixBirds[0]?.group);
    revealFirst(this.meteors[0]?.group);
    revealFirst(this.skyBeams[0]?.group);
    revealFirst(this.crystalBursts[0]?.group);
    revealFirst(this.volleys[0]?.group);
    revealFirst(this.stormClouds[0]?.group);
    revealFirst(this.bladeFurrows[0]?.group);
    revealFirst(this.astrolabes[0]?.group);
    revealFirst(this.shockwaves[0]?.mesh);
    revealFirst(this.slashXMarks[0]?.group);
    revealFirst(this.vortexCones[0]?.mesh);
    revealFirst(this.swordHalos[0]?.group);
    revealFirst(this.lensingNovas[0]?.mesh);
    try {
      renderer.compile(scene, camera);
    } finally {
      for (let i = 0; i < toggled.length; i++) {
        const t = toggled[i];
        t.obj.visible = t.prevVis;
        t.obj.position.set(t.prevX, t.prevY, t.prevZ);
      }
    }
  }

  public getPalette(element: SkillElement): EteruPalette {
    return ETERU_ELEMENT_PALETTES[element] || ETERU_ELEMENT_PALETTES.cosmic;
  }

  /** Zero-allocation 3-stop Eteru ramp derived from any hex color */
  public paletteFromHex(hex: number): EteruPalette {
    this._tmpColor.setHex(hex);
    this._tmpColor.getHSL(this._tmpHsl);
    const { h, s, l } = this._tmpHsl;
    const sat = Math.max(0.55, Math.min(1.0, s * 1.15));
    this._tmpColor.setHSL(h, sat, Math.max(0.14, l * 0.38));
    this._scratchPal.shadow = this._tmpColor.getHex();
    this._tmpColor.setHSL(h, sat, Math.max(0.44, Math.min(0.66, l)));
    this._scratchPal.mid = this._tmpColor.getHex();
    this._tmpColor.setHSL((h + 0.04) % 1, Math.max(0.35, sat * 0.72), Math.min(0.95, Math.max(0.76, l * 1.38)));
    this._scratchPal.high = this._tmpColor.getHex();
    return this._scratchPal;
  }

  // 1. Runic Ring (1 crisp plane — 50% less overdraw, zero exp/pow)
  private initRunicRingPool() {
    const planeGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    this.geosToDispose.push(planeGeo);

    for (let i = 0; i < MAX_RUNIC_RINGS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.24 },
          uGlyphs: { value: 12.0 },
          uShadow: { value: new THREE.Color(0x0b3a66) },
          uMid: { value: new THREE.Color(0x38bdf8) },
          uHigh: { value: new THREE.Color(0xe0f7ff) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity, uGlyphs;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float outer = 1.0 - smoothstep(0.0, 0.05, abs(r - 0.93));
            float mid = 1.0 - smoothstep(0.0, 0.045, abs(r - 0.72));
            float inner = 1.0 - smoothstep(0.0, 0.045, abs(r - 0.48));
            float ticks = smoothstep(0.45, 0.92, cos(a * uGlyphs * 2.0)) * step(0.76, r) * step(r, 0.90);
            float glyphs = smoothstep(0.25, 0.85, sin(a * uGlyphs + uTime * 0.8) * cos(r * 38.0)) * step(0.52, r) * step(r, 0.70);
            float hexPoly = 1.0 - smoothstep(0.0, 0.045, abs(r - (0.50 / max(0.5, cos(mod(a + 3.14159, 1.04719) - 0.52359)))));
            float e = outer * 0.95 + mid * 0.78 + inner * 0.72 + ticks * 0.85 + glyphs * 0.76 + hexPoly * 0.88;
            float alpha = eSat(e * uEnv * 0.82);
            vec3 col = eRamp(eSat(outer * 0.6 + glyphs * 0.4 + hexPoly * 0.5), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_runic_ring_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.runicRings.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 1.0,
        radius: 4,
        spinSpeed: 1.2,
      });
    }
  }

  public spawnRunicRing(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 4.2,
    duration = 1.0,
    spinSpeed = 1.25,
    glyphDensity = 12,
    priority = false,
  ) {
    if (!this.allowSpawn('ring', 36, priority)) return;
    const slot = this.pickSlot(this.runicRings);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.spinSpeed = spinSpeed;
    slot.mesh.position.set(x, y + 0.16, z);
    slot.mesh.scale.setScalar(radius * 0.5);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uGlyphs.value = glyphDensity;
    slot.mat.uniforms.uEnv.value = 0.0;
  }

  // 2. Hex Barrier Dome (16x10 geo, FrontSide only)
  private initHexBarrierPool() {
    const domeGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.geosToDispose.push(domeGeo);

    for (let i = 0; i < MAX_HEX_BARRIERS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uProgress: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.22 },
          uShadow: { value: new THREE.Color(0x0b3a66) },
          uMid: { value: new THREE.Color(0x38bdf8) },
          uHigh: { value: new THREE.Color(0xe0f7ff) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewW = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uProgress, uEnv, uIntensity;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          ${ETERU_FAST_GLSL}
          ${ETERU_HEX_GLSL}
          void main() {
            float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewW)), 0.0, 1.0);
            float fres = (1.0 - ndotv) * (1.0 - ndotv);
            float edge = 1.0 - smoothstep(0.02, 0.095, eHexEdge(vUv * vec2(14.0, 8.0)));
            float ripple = 1.0 - smoothstep(0.0, 0.14, abs(vUv.y - uProgress * 1.12));
            float alpha = eSat((edge * (0.62 + ripple * 0.72) + fres * 0.78) * uEnv * 0.74);
            vec3 col = eRamp(eSat(edge * 0.45 + fres * 0.5 + ripple * 0.6), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_hex_barrier_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(domeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.hexBarriers.push({ mesh, mat, active: false, life: 0, maxLife: 0.85, maxRadius: 5.5 });
    }
  }

  public spawnHexBarrier(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    maxRadius = 5.5,
    duration = 0.82,
    priority = false,
  ) {
    if (!this.allowSpawn('hex', 55, priority)) return;
    const slot = this.pickSlot(this.hexBarriers);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uEnv.value = 0;
    slot.mesh.position.set(x, y - 0.1, z);
    slot.mesh.scale.setScalar(maxRadius * 0.45);
    slot.mesh.visible = true;
  }

  // 3. Water / Caustic Barrier Dome (fast trig caustics, FrontSide only)
  private initWaterBarrierPool() {
    const domeGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.geosToDispose.push(domeGeo);

    for (let i = 0; i < MAX_WATER_BARRIERS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.22 },
          uShadow: { value: new THREE.Color(0x08385c) },
          uMid: { value: new THREE.Color(0x0ea5e9) },
          uHigh: { value: new THREE.Color(0xe0f7ff) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewW = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          ${ETERU_FAST_GLSL}
          void main() {
            float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewW)), 0.0, 1.0);
            float fres = (1.0 - ndotv) * (1.0 - ndotv);
            float c1 = eWave(vUv * vec2(12.0, 6.0) + vec2(uTime * 1.6, -uTime * 1.1));
            float caustic = smoothstep(0.45, 0.92, c1);
            float band = (1.0 - smoothstep(0.0, 0.08, abs(vUv.y - 0.52))) * (0.45 + 0.55 * sin(vUv.x * 42.0 - uTime * 3.6));
            float alpha = eSat((0.14 + 0.75 * fres + 0.65 * caustic + 0.52 * band) * uEnv * 0.7);
            vec3 col = eRamp(eSat(fres * 0.5 + caustic * 0.65), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_water_barrier_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(domeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.waterBarriers.push({ mesh, mat, active: false, life: 0, maxLife: 0.9, maxRadius: 5.5 });
    }
  }

  public spawnWaterBarrier(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    maxRadius = 5.5,
    duration = 0.88,
    priority = false,
  ) {
    if (!this.allowSpawn('water', 55, priority)) return;
    const slot = this.pickSlot(this.waterBarriers);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 0;
    slot.mesh.position.set(x, y - 0.08, z);
    slot.mesh.scale.setScalar(maxRadius * 0.45);
    slot.mesh.visible = true;
  }

  // 4. Dimensional Portal Gate (cheap torus MeshBasicMaterial + fast spiral disc)
  private initPortalGatePool() {
    const discGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    const torusGeo = new THREE.TorusGeometry(0.9, 0.085, 6, 24);
    this.geosToDispose.push(discGeo, torusGeo);

    for (let i = 0; i < MAX_PORTAL_GATES; i++) {
      const grp = new THREE.Group();
      const discMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.24 },
          uShadow: { value: new THREE.Color(0x1e083b) },
          uMid: { value: new THREE.Color(0x9333ea) },
          uHigh: { value: new THREE.Color(0xf0abfc) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float swirl = sin(a * 3.0 + 4.2 / max(0.2, r + 0.12) - uTime * 3.8) * 0.5 + 0.5;
            float rim = 1.0 - smoothstep(0.0, 0.18, abs(r - 0.85));
            float voidCore = smoothstep(0.12, 0.5, r);
            vec3 col = mix(vec3(0.01, 0.005, 0.03), eRamp(eSat(rim + swirl * 0.55), uShadow, uMid, uHigh) * uIntensity, eSat(voidCore * swirl + rim));
            float alpha = eSat((1.0 - smoothstep(0.88, 1.0, r)) * (0.88 + rim * 0.12)) * uEnv;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      discMat.customProgramCacheKey = () => 'eteru_portal_gate_v2';
      const torusMat = new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(discMat, torusMat);
      const discMesh = new THREE.Mesh(discGeo, discMat);
      const torusMesh = new THREE.Mesh(torusGeo, torusMat);
      grp.add(discMesh, torusMesh);
      grp.visible = false;
      this.group.add(grp);
      this.portalGates.push({
        group: grp,
        discMat,
        torusMesh,
        torusMat,
        active: false,
        life: 0,
        maxLife: 1.25,
        maxRadius: 3.2,
      });
    }
  }

  public spawnPortalGate(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    maxRadius = 3.2,
    duration = 1.2,
    yaw = 0,
    tiltHorizontal = false,
    priority = false,
  ) {
    if (!this.allowSpawn('portal', 55, priority)) return;
    const slot = this.pickSlot(this.portalGates);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.group.position.set(x, tiltHorizontal ? y + 0.35 : y + maxRadius * 0.72 + 0.35, z);
    slot.group.rotation.set(tiltHorizontal ? -Math.PI / 2 : 0, yaw, 0);
    slot.group.scale.setScalar(0.15);
    slot.group.visible = true;
    slot.discMat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.discMat.uniforms.uMid.value.setHex(palette.mid);
    slot.discMat.uniforms.uHigh.value.setHex(palette.high);
    slot.discMat.uniforms.uEnv.value = 0;
    slot.torusMat.color.setHex(palette.high);
    slot.torusMat.opacity = 0;
  }

  // 5. Jagged Forked Arc Lightning (1 instanced draw = 1 trunk + 3 forks)
  private initArcBoltPool() {
    const segs = 10;
    const baseGeo = new THREE.PlaneGeometry(1, 1, segs, 1);
    const branchCount = 4;
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.setAttribute('position', baseGeo.getAttribute('position'));
    instGeo.setAttribute('uv', baseGeo.getAttribute('uv'));
    instGeo.instanceCount = branchCount;
    const seeds = new Float32Array(branchCount * 4);
    seeds.set([0.2, 0.3, 0.5, 0.0], 0);
    seeds.set([0.32, 0.72, 0.18, 0.42], 4);
    seeds.set([0.52, 0.85, 0.84, 0.72], 8);
    seeds.set([0.68, 0.92, 0.25, 0.88], 12);
    instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    baseGeo.dispose();
    this.geosToDispose.push(instGeo);

    for (let i = 0; i < MAX_ARC_BOLTS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uFrom: { value: new THREE.Vector3(0, 12, 0) },
          uTo: { value: new THREE.Vector3(0, 0, 0) },
          uJagged: { value: 1.05 },
          uWidth: { value: 0.42 },
          uStep: { value: 0 },
          uSeed: { value: i * 13.7 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.24 },
          uShadow: { value: new THREE.Color(0x262078) },
          uMid: { value: new THREE.Color(0x60a5fa) },
          uHigh: { value: new THREE.Color(0xf4f8ff) },
        },
        vertexShader: /* glsl */ `
          uniform vec3 uFrom, uTo;
          uniform float uJagged, uWidth, uStep, uSeed;
          attribute vec4 aSeed;
          varying vec2 vUv;
          varying float vBranch;
          ${ETERU_FAST_GLSL}
          void main() {
            vUv = uv;
            float trunkFlag = step(0.15, aSeed.w);
            vBranch = trunkFlag;
            float u = position.x + 0.5;
            vec3 baseFrom = mix(uFrom, mix(uFrom, uTo, 0.2 + 0.5 * aSeed.x), trunkFlag);
            vec3 branchEnd = mix(uFrom, uTo, 0.55 + 0.45 * aSeed.y) + vec3((aSeed.z - 0.5) * 4.0, -0.3, (aSeed.w - 0.5) * 4.0);
            vec3 baseTo = mix(uTo, branchEnd, trunkFlag);
            vec3 axis = baseTo - baseFrom;
            float len = max(0.1, length(axis));
            vec3 dir = axis / len;
            vec3 side = normalize(cross(dir, abs(dir.y) > 0.92 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)));
            vec3 up = cross(side, dir);
            float pin = sin(u * 3.14159);
            float jx = (eHash(vec2(floor(u * 10.0), uStep + aSeed.x * 31.0 + uSeed)) - 0.5) * 2.0;
            float jy = (eHash(vec2(floor(u * 10.0) + 19.0, uStep + aSeed.y * 27.0 + uSeed)) - 0.5) * 2.0;
            float amp = uJagged * pin * (trunkFlag > 0.5 ? 0.65 : 1.0);
            vec3 center = mix(baseFrom, baseTo, u) + side * (jx * amp) + up * (jy * amp);
            float w = uWidth * 1.35 * (trunkFlag > 0.5 ? 0.58 : 1.0);
            vec4 mv = modelViewMatrix * vec4(center, 1.0);
            vec3 vDir = (modelViewMatrix * vec4(dir, 0.0)).xyz;
            vec2 n2 = length(vDir.xy) > 1e-4 ? normalize(vec2(-vDir.y, vDir.x)) : vec2(1.0, 0.0);
            mv.xy += n2 * (position.y * w);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uEnv, uIntensity;
          varying vec2 vUv;
          varying float vBranch;
          ${ETERU_FAST_GLSL}
          void main() {
            float d = abs(vUv.y - 0.5) * 2.0;
            float core = 1.0 - smoothstep(0.0, 0.36, d);
            float corona = (1.0 - smoothstep(0.0, 1.0, d)) * 0.78;
            float dim = mix(1.0, 0.75, vBranch);
            vec3 col = mix(eRamp(eSat(core + 0.3), uShadow, uMid, uHigh), vec3(1.0, 0.99, 1.0) * 1.06, core * 0.55);
            gl_FragColor = vec4(col * uIntensity * dim, eSat((core + corona) * dim * uEnv * 0.86));
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_arc_bolt_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(instGeo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.arcBolts.push({ mesh, mat, active: false, life: 0, maxLife: 0.34, stepTimer: 0 });
    }
  }

  public spawnArcLightning(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    palette: EteruPalette,
    width = 0.45,
    duration = 0.34,
    jagged = 1.05,
    priority = false,
  ) {
    if (!this.allowSpawn('arc', 28, priority)) return;
    const slot = this.pickSlot(this.arcBolts);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.stepTimer = 0;
    slot.mat.uniforms.uFrom.value.set(sx, sy, sz);
    slot.mat.uniforms.uTo.value.set(tx, ty, tz);
    slot.mat.uniforms.uWidth.value = width;
    slot.mat.uniforms.uJagged.value = jagged;
    slot.mat.uniforms.uStep.value = Math.floor(Math.random() * 100);
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 1.0;
    slot.mesh.visible = true;
  }

  // 6. Solar Plasma Orb (1 sphere, pure trig shader — zero BackSide corona overdraw!)
  private initSolarOrbPool() {
    const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
    this.geosToDispose.push(sphereGeo);

    for (let i = 0; i < MAX_SOLAR_ORBS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.22 },
          uSeed: { value: i * 5.13 },
          uShadow: { value: new THREE.Color(0x6b1408) },
          uMid: { value: new THREE.Color(0xff5a1f) },
          uHigh: { value: new THREE.Color(0xffe49e) },
        },
        vertexShader: /* glsl */ `
          uniform float uTime, uSeed;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          varying float vDisp;
          void main() {
            vUv = uv;
            float n = sin(position.x * 4.5 + uTime * 3.8 + uSeed) * cos(position.y * 4.5 - uTime * 3.1) * 0.5 + 0.5;
            vDisp = n;
            vec4 wp = modelMatrix * vec4(position * (0.94 + n * 0.14), 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewW = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity, uSeed;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          varying float vDisp;
          ${ETERU_FAST_GLSL}
          void main() {
            float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewW)), 0.0, 1.0);
            float fres = (1.0 - ndotv) * (1.0 - ndotv);
            float n = eWave(vUv * 6.5 + vec2(-uTime * 2.2, uTime * 1.4) + uSeed + vDisp);
            float hot = eSat(n * 0.72 + fres * 0.55 + vDisp * 0.22);
            vec3 col = eRamp(hot, uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, eSat((0.55 + fres * 0.45) * uEnv * 0.78));
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_solar_orb_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.solarOrbs.push({ mesh, mat, active: false, life: 0, maxLife: 0.78, maxRadius: 2.5 });
    }
  }

  public spawnSolarOrb(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    maxRadius = 2.5,
    duration = 0.78,
    priority = false,
  ) {
    if (!this.allowSpawn('orb', 45, priority)) return;
    const slot = this.pickSlot(this.solarOrbs);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(0.2);
    slot.mesh.visible = true;
  }

  // 7. Wind Crescent Blade (16x3 lightweight curved ribbon)
  private initWindCrescentPool() {
    const segU = 16;
    const segV = 3;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      for (let i = 0; i <= segU; i++) {
        const u = i / segU;
        const a = (u * 2 - 1) * 1.3;
        const tip = Math.pow(Math.max(0, Math.cos(a * 1.14)), 0.62);
        const back = v * (0.68 * tip + 0.05);
        positions.push(Math.sin(a) * (1 - 0.1 * v), Math.sin(a * 2) * 0.04, Math.cos(a) - 0.42 - back);
        uvs.push(u, v);
      }
    }
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * (segU + 1) + i;
        const b = a + 1;
        const c = a + segU + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const crescentGeo = new THREE.BufferGeometry();
    crescentGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    crescentGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    crescentGeo.setIndex(indices);
    this.geosToDispose.push(crescentGeo);

    for (let i = 0; i < MAX_WIND_CRESCENTS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.24 },
          uShadow: { value: new THREE.Color(0x0d4f4a) },
          uMid: { value: new THREE.Color(0x34d399) },
          uHigh: { value: new THREE.Color(0xdcfce7) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            float x = vUv.x * 2.0 - 1.0;
            float v = vUv.y;
            float edge = 1.0 - smoothstep(0.0, 0.18, v);
            float streak = smoothstep(0.3, 0.95, sin(x * 16.0 - uTime * 8.0 - v * 4.0) * 0.5 + 0.5) * (1.0 - v);
            float ends = smoothstep(1.0, 0.65, abs(x));
            float light = edge * 1.35 + (1.0 - v) * 0.48 + streak * 0.48;
            vec3 col = eRamp(eSat(light * 0.68), uShadow, uMid, uHigh);
            float alpha = eSat(light * ends * uEnv * 0.76);
            gl_FragColor = vec4(col * uIntensity, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_wind_crescent_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(crescentGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.windCrescents.push({
        mesh,
        mat,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, 1),
        active: false,
        life: 0,
        maxLife: 0.48,
        speed: 18,
        baseScale: 3.4,
        roll: 0,
      });
    }
  }

  public spawnWindCrescent(
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    palette: EteruPalette,
    scale = 3.5,
    speed = 18,
    duration = 0.48,
    roll = 0,
    priority = false,
  ) {
    if (!this.allowSpawn('crescent', 28, priority)) return;
    const slot = this.pickSlot(this.windCrescents);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.speed = speed;
    slot.baseScale = scale;
    slot.roll = roll;
    slot.origin.set(sx, sy + 1.15, sz);
    slot.dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    slot.mesh.position.copy(slot.origin);
    slot.mesh.rotation.set(0, yaw, roll);
    slot.mesh.scale.setScalar(scale * 0.65);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 1.0;
  }

  // 8. Stylized Blast Plume (1 cone-cylinder plume instead of 5 overlapping spheres!)
  private initVolumePlumePool() {
    const geo = new THREE.CylinderGeometry(0.45, 1.0, 1.0, 12, 1, true);
    geo.translate(0, 0.5, 0);
    this.geosToDispose.push(geo);

    for (let i = 0; i < MAX_VOLUME_PLUMES; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: 0 },
          uEnv: { value: 0 },
          uShadow: { value: new THREE.Color(0x6b1408) },
          uMid: { value: new THREE.Color(0xff5a1f) },
          uHigh: { value: new THREE.Color(0xffe49e) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uPhase, uEnv;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            float swirl = sin(vUv.x * 18.8495 + vUv.y * 10.0 - uTime * 7.5) * 0.5 + 0.5;
            float fadeY = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.48, 1.0, vUv.y));
            float heat = eSat((1.0 - uPhase * 0.6) * (0.4 + 0.6 * swirl));
            vec3 col = eRamp(heat, uShadow, uMid, uHigh);
            float alpha = eSat(fadeY * (0.42 + swirl * 0.58) * uEnv * 0.72);
            gl_FragColor = vec4(col * 1.2, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_volume_plume_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.volumePlumes.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 1.05,
        radius: 3.0,
        height: 7.0,
      });
    }
  }

  public spawnVolumePlume(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 3.0,
    height = 7.0,
    duration = 1.05,
    priority = false,
  ) {
    if (!this.allowSpawn('plume', 55, priority)) return;
    const slot = this.pickSlot(this.volumePlumes);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.height = height;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(radius * 0.4, height * 0.25, radius * 0.4);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uPhase.value = 0;
    slot.mat.uniforms.uEnv.value = 0;
  }

  // 9. Angelic Feathered Wings + Floating Halo (special-angelic, holy ultimates)
  private initWingPairPool() {
    const featherGeo = new THREE.ConeGeometry(0.32, 2.2, 4);
    featherGeo.rotateZ(-Math.PI / 2);
    featherGeo.translate(1.1, 0, 0);
    const haloGeo = new THREE.TorusGeometry(1.15, 0.085, 6, 20);
    this.geosToDispose.push(featherGeo, haloGeo);

    for (let i = 0; i < MAX_WING_PAIRS; i++) {
      const group = new THREE.Group();
      const leftWing = new THREE.Group();
      const rightWing = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfff3b0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(mat, haloMat);

      for (let f = 0; f < 5; f++) {
        const ang = 0.58 - f * 0.27;
        const len = 1.45 - f * 0.14;
        const rf = new THREE.Mesh(featherGeo, mat);
        rf.position.set(0.15, 0.35 - f * 0.18, 0);
        rf.rotation.z = ang;
        rf.scale.set(len, 0.9 - f * 0.08, 0.45);
        rightWing.add(rf);

        const lf = new THREE.Mesh(featherGeo, mat);
        lf.position.set(-0.15, 0.35 - f * 0.18, 0);
        lf.rotation.z = Math.PI - ang;
        lf.scale.set(len, 0.9 - f * 0.08, 0.45);
        leftWing.add(lf);
      }

      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.set(0, 1.55, 0);
      halo.rotation.x = Math.PI / 2;

      group.add(leftWing, rightWing, halo);
      group.visible = false;
      this.group.add(group);
      this.wingPairs.push({ group, leftWing, rightWing, halo, mat, haloMat, active: false, life: 0, maxLife: 1.1, baseScale: 1 });
    }
  }

  public spawnAngelicWings(
    x: number,
    y: number,
    z: number,
    yaw: number,
    palette: EteruPalette,
    scale = 1.55,
    duration = 1.15,
    priority = false,
  ) {
    if (!this.allowSpawn('wings', 65, priority)) return;
    const slot = this.pickSlot(this.wingPairs);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.baseScale = scale;
    slot.group.position.set(x, y + 2.2, z);
    slot.group.rotation.set(0, yaw, 0);
    slot.group.scale.setScalar(scale * 0.5);
    slot.group.visible = true;
    slot.mat.color.setHex(palette.mid);
    slot.haloMat.color.setHex(palette.high);
  }

  // 10. Soaring Phoenix Bird Silhouette (special-phoenix, phoenix_rebirth)
  private initPhoenixPool() {
    const bodyGeo = new THREE.ConeGeometry(0.45, 2.5, 5);
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.ConeGeometry(0.75, 2.9, 3);
    wingGeo.rotateZ(-Math.PI / 2);
    wingGeo.translate(1.45, 0, 0);
    const tailGeo = new THREE.ConeGeometry(0.32, 2.8, 4);
    tailGeo.rotateX(-Math.PI / 2);
    tailGeo.translate(0, 0, -1.5);
    this.geosToDispose.push(bodyGeo, wingGeo, tailGeo);

    for (let i = 0; i < MAX_PHOENIX_BIRDS; i++) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5a1f,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff0a0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(mat, coreMat);

      const body = new THREE.Mesh(bodyGeo, coreMat);
      const tail = new THREE.Mesh(tailGeo, mat);
      const rightWing = new THREE.Mesh(wingGeo, mat);
      rightWing.rotation.y = -0.35;
      rightWing.scale.set(1.0, 0.35, 1.0);
      const leftWing = new THREE.Mesh(wingGeo, mat);
      leftWing.rotation.z = Math.PI;
      leftWing.rotation.y = 0.35;
      leftWing.scale.set(1.0, 0.35, 1.0);

      group.add(body, tail, leftWing, rightWing);
      group.visible = false;
      this.group.add(group);
      this.phoenixBirds.push({
        group,
        leftWing,
        rightWing,
        mat,
        coreMat,
        startPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        active: false,
        life: 0,
        maxLife: 1.0,
        baseScale: 1,
      });
    }
  }

  public spawnPhoenixBird(
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number,
    palette: EteruPalette,
    scale = 1.45,
    duration = 1.05,
    priority = false,
  ) {
    if (!this.allowSpawn('phoenix', 70, priority)) return;
    const slot = this.pickSlot(this.phoenixBirds);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.baseScale = scale;
    slot.startPos.set(startX, startY + 2.2, startZ);
    slot.endPos.set(endX, endY + 1.2, endZ);
    slot.group.position.copy(slot.startPos);
    slot.group.scale.setScalar(scale);
    slot.group.visible = true;
    slot.mat.color.setHex(palette.mid);
    slot.coreMat.color.setHex(palette.high);
  }

  // 11. Diagonal Meteor / Comet Strike (meteor-fall, meteor-comet, meteor-cataclysm, orb-lob)
  private initMeteorPool() {
    const rockGeo = new THREE.IcosahedronGeometry(0.95, 0);
    const tailGeo = new THREE.ConeGeometry(0.92, 6.2, 6, 1, true);
    tailGeo.translate(0, 3.3, 0);
    this.geosToDispose.push(rockGeo, tailGeo);

    for (let i = 0; i < MAX_METEORS; i++) {
      const group = new THREE.Group();
      const rockMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
      });
      const tailMat = new THREE.MeshBasicMaterial({
        color: 0xff6b1a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matsToDispose.push(rockMat, tailMat);
      group.add(new THREE.Mesh(rockGeo, rockMat), new THREE.Mesh(tailGeo, tailMat));
      group.visible = false;
      this.group.add(group);
      this.meteors.push({
        group,
        rockMat,
        tailMat,
        startPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        active: false,
        life: 0,
        maxLife: 0.72,
        size: 1,
      });
    }
  }

  public spawnMeteorStrike(
    endX: number,
    endY: number,
    endZ: number,
    palette: EteruPalette,
    size = 1.4,
    duration = 0.72,
    slantX = 8.5,
    priority = false,
  ) {
    if (!this.allowSpawn('meteor', 48, priority)) return;
    const slot = this.pickSlot(this.meteors);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.size = size;
    slot.startPos.set(endX + slantX, endY + 18.5, endZ - slantX * 0.45);
    slot.endPos.set(endX, endY + 0.5, endZ);
    slot.group.position.copy(slot.startPos);
    slot.group.rotation.set(0.28, 0, -0.44);
    slot.group.scale.setScalar(size);
    slot.group.visible = true;
    slot.rockMat.color.setHex(palette.high);
    slot.tailMat.color.setHex(palette.mid);
  }

  // 12. Towering / Sweeping Laser Sky Beam (beam-*, special-angelic, crossbow-pierce)
  private initSkyBeamPool() {
    const coreGeo = new THREE.CylinderGeometry(0.45, 0.55, 1, 8, 1, true);
    coreGeo.translate(0, 0.5, 0);
    const outerGeo = new THREE.CylinderGeometry(1.15, 1.35, 1, 10, 1, true);
    outerGeo.translate(0, 0.5, 0);
    this.geosToDispose.push(coreGeo, outerGeo);

    for (let i = 0; i < MAX_SKY_BEAMS; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matsToDispose.push(coreMat, outerMat);
      group.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(outerGeo, outerMat));
      group.visible = false;
      this.group.add(group);
      this.skyBeams.push({
        group,
        coreMat,
        outerMat,
        active: false,
        life: 0,
        maxLife: 0.78,
        radius: 1,
        height: 18,
        sweepYaw: 0,
        baseYaw: 0,
      });
    }
  }

  public spawnSkyBeam(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 1.25,
    height = 19,
    duration = 0.78,
    tiltX = 0,
    yaw = 0,
    sweepYaw = 0,
    priority = false,
  ) {
    if (!this.allowSpawn('beam', 48, priority)) return;
    const slot = this.pickSlot(this.skyBeams);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.height = height;
    slot.baseYaw = yaw;
    slot.sweepYaw = sweepYaw;
    slot.group.position.set(x, y, z);
    slot.group.rotation.set(tiltX, yaw, 0);
    slot.group.scale.set(radius, height, radius);
    slot.group.visible = true;
    this._tmpColor.setHex(palette.high);
    slot.coreMat.color.setHex(palette.mid).lerp(this._tmpColor, 0.35);
    slot.outerMat.color.setHex(palette.mid);
  }

  // 13. Jagged Crystal / Electric Spike Burst (orb-orchard, lightning-urchin, ice_storm)
  private initCrystalBurstPool() {
    const spikeGeo = new THREE.ConeGeometry(0.42, 3.8, 4);
    spikeGeo.translate(0, 1.9, 0);
    this.geosToDispose.push(spikeGeo);

    for (let i = 0; i < MAX_CRYSTAL_BURSTS; i++) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(mat);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const m = new THREE.Mesh(spikeGeo, mat);
        m.position.set(Math.cos(ang) * 0.65, 0, Math.sin(ang) * 0.65);
        m.rotation.z = -Math.cos(ang) * (0.48 + (k % 2) * 0.2);
        m.rotation.x = Math.sin(ang) * (0.48 + (k % 2) * 0.2);
        m.scale.set(0.85, 0.72 + (k % 3) * 0.28, 0.85);
        group.add(m);
      }
      group.visible = false;
      this.group.add(group);
      this.crystalBursts.push({ group, mat, active: false, life: 0, maxLife: 0.85, maxRadius: 1.5 });
    }
  }

  public spawnCrystalBurst(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 1.65,
    duration = 0.85,
    priority = false,
  ) {
    if (!this.allowSpawn('crystal', 45, priority)) return;
    const slot = this.pickSlot(this.crystalBursts);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = radius;
    slot.group.position.set(x, y, z);
    slot.group.rotation.y = Math.random() * Math.PI * 2;
    slot.group.scale.set(radius * 0.25, 0.08, radius * 0.25);
    slot.group.visible = true;
    slot.mat.color.setHex(palette.mid);
  }

  // 14. Energy Arrow / Bolt / Lance Volley Rain (volley-*, bow-*, crossbow-*, sword_rain)
  private initVolleyPool() {
    const shaftGeo = new THREE.ConeGeometry(0.14, 2.3, 4);
    shaftGeo.rotateX(Math.PI / 2);
    this.geosToDispose.push(shaftGeo);

    for (let i = 0; i < MAX_VOLLEYS; i++) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(mat);
      const items: Array<{ mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; delay: number }> = [];
      for (let k = 0; k < 8; k++) {
        const mesh = new THREE.Mesh(shaftGeo, mat);
        group.add(mesh);
        items.push({ mesh, start: new THREE.Vector3(), end: new THREE.Vector3(), delay: k * 0.055 });
      }
      group.visible = false;
      this.group.add(group);
      this.volleys.push({ group, items, mat, active: false, life: 0, maxLife: 0.78 });
    }
  }

  public spawnProjectileVolley(
    casterX: number,
    casterY: number,
    casterZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    palette: EteruPalette,
    fromSky = true,
    spread = 4.6,
    duration = 0.78,
    priority = false,
  ) {
    if (!this.allowSpawn('volley', 45, priority)) return;
    const slot = this.pickSlot(this.volleys);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.mat.color.setHex(palette.mid);
    slot.group.visible = true;

    for (let k = 0; k < slot.items.length; k++) {
      const it = slot.items[k];
      const ang = (k / slot.items.length) * Math.PI * 2 + 0.3;
      const rad = (0.35 + (k % 3) * 0.32) * spread;
      it.end.set(targetX + Math.cos(ang) * rad * 0.65, targetY + 0.4, targetZ + Math.sin(ang) * rad * 0.65);
      if (fromSky) {
        it.start.set(it.end.x + Math.cos(ang) * 2.2, targetY + 13.5 + (k % 3) * 2.0, it.end.z + Math.sin(ang) * 2.2);
      } else {
        it.start.set(casterX + Math.cos(ang) * 1.4, casterY + 1.8 + (k % 3) * 0.6, casterZ + Math.sin(ang) * 1.4);
      }
      it.delay = k * 0.045;
      it.mesh.position.copy(it.start);
      it.mesh.lookAt(it.end);
      it.mesh.visible = true;
    }
  }

  // 15. Swirling Storm Cloud Halo (lightning-cloud, lightning-thunder, lightning-tempest)
  private initStormCloudPool() {
    const ringGeo = new THREE.TorusGeometry(2.4, 0.85, 6, 14);
    ringGeo.rotateX(Math.PI / 2);
    const coreGeo = new THREE.SphereGeometry(1.85, 8, 6);
    coreGeo.scale(1.5, 0.38, 1.5);
    this.geosToDispose.push(ringGeo, coreGeo);

    for (let i = 0; i < MAX_STORM_CLOUDS; i++) {
      const group = new THREE.Group();
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x334155,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(outerMat, flashMat);
      group.add(new THREE.Mesh(ringGeo, outerMat), new THREE.Mesh(coreGeo, flashMat));
      group.visible = false;
      this.group.add(group);
      this.stormClouds.push({ group, outerMat, flashMat, active: false, life: 0, maxLife: 1.15, radius: 1.6 });
    }
  }

  public spawnStormCloud(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 1.65,
    duration = 1.15,
    priority = false,
  ) {
    if (!this.allowSpawn('cloud', 60, priority)) return;
    const slot = this.pickSlot(this.stormClouds);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.group.position.set(x, y + 8.8, z);
    slot.group.scale.setScalar(radius * 0.45);
    slot.group.visible = true;
    slot.outerMat.color.setHex(palette.shadow);
    slot.flashMat.color.setHex(palette.high);
  }

  // 16. Glowing Ground Blade Furrows (wave-furrows, wave-direct, wave-sway, slash-chain)
  private initBladeFurrowPool() {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    planeGeo.translate(0, 0.2, 0.5);
    this.geosToDispose.push(planeGeo);

    for (let i = 0; i < MAX_BLADE_FURROWS; i++) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matsToDispose.push(mat);
      const center = new THREE.Mesh(planeGeo, mat);
      const left = new THREE.Mesh(planeGeo, mat);
      left.rotation.y = 0.26;
      left.scale.set(0.75, 1, 0.85);
      const right = new THREE.Mesh(planeGeo, mat);
      right.rotation.y = -0.26;
      right.scale.set(0.75, 1, 0.85);
      group.add(center, left, right);
      group.visible = false;
      this.group.add(group);
      this.bladeFurrows.push({ group, mat, active: false, life: 0, maxLife: 0.65, length: 12, width: 0.85 });
    }
  }

  public spawnBladeFurrows(
    x: number,
    y: number,
    z: number,
    yaw: number,
    palette: EteruPalette,
    length = 11.5,
    width = 0.9,
    duration = 0.68,
    triple = true,
    priority = false,
  ) {
    if (!this.allowSpawn('furrow', 36, priority)) return;
    const slot = this.pickSlot(this.bladeFurrows);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.length = length;
    slot.width = width;
    slot.group.position.set(x, y + 0.12, z);
    slot.group.rotation.set(0, yaw, 0);
    slot.group.children[1].visible = triple;
    slot.group.children[2].visible = triple;
    slot.group.scale.set(width, 1, length * 0.2);
    slot.group.visible = true;
    slot.mat.color.setHex(palette.mid);
  }

  // 17. Interlocking Celestial Astrolabe Rings (blk-chrono-astrolabe, blk-orbital-helix, blk-aether-loom, blk-spell-circle)
  private initAstrolabePool() {
    const torusGeo = new THREE.TorusGeometry(1.0, 0.055, 6, 28);
    this.geosToDispose.push(torusGeo);
    for (let i = 0; i < MAX_ASTROLABES; i++) {
      const group = new THREE.Group();
      const rings: THREE.Mesh[] = [];
      const mats: THREE.MeshBasicMaterial[] = [];
      for (let r = 0; r < 3; r++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.matsToDispose.push(mat);
        const mesh = new THREE.Mesh(torusGeo, mat);
        mesh.rotation.set(r * 0.88, r * 1.15, r * 0.4);
        mesh.scale.setScalar(1.0 - r * 0.18);
        group.add(mesh);
        rings.push(mesh);
        mats.push(mat);
      }
      group.visible = false;
      this.group.add(group);
      this.astrolabes.push({ group, rings, mats, active: false, life: 0, maxLife: 1.0, radius: 3.2, spinSpeed: 3.5 });
    }
  }

  public spawnAstrolabeRings(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 3.2,
    duration = 1.05,
    spinSpeed = 3.8,
    priority = false,
  ) {
    if (!this.allowSpawn('astrolabe', 45, priority)) return;
    const slot = this.pickSlot(this.astrolabes);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.spinSpeed = spinSpeed;
    slot.group.position.set(x, y + 1.6, z);
    slot.group.scale.setScalar(radius * 0.38);
    slot.group.visible = true;
    slot.mats[0].color.setHex(palette.high);
    slot.mats[1].color.setHex(palette.mid);
    slot.mats[2].color.setHex(palette.high);
  }

  // 18. Crisp Horizontal Shockwave Ripple Disk (blk-shockwave-ring, blk-ground-wave, shore reaction)
  private initShockwavePool() {
    const planeGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    this.geosToDispose.push(planeGeo);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uProgress: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.28 },
          uShadow: { value: new THREE.Color(0x0b3a66) },
          uMid: { value: new THREE.Color(0x38bdf8) },
          uHigh: { value: new THREE.Color(0xe0f7ff) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uProgress, uEnv, uIntensity;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float wave = 1.0 - smoothstep(0.0, 0.16, abs(r - (0.18 + uProgress * 0.78)));
            float echo = (1.0 - smoothstep(0.0, 0.12, abs(r - (0.06 + uProgress * 0.58)))) * 0.65;
            float a = atan(p.y, p.x);
            float rays = 0.72 + 0.28 * sin(a * 16.0);
            float e = (wave + echo) * rays;
            vec3 col = eRamp(eSat(wave * 0.75 + echo * 0.4), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, eSat(e * uEnv * 0.85));
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_shockwave_disk_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shockwaves.push({ mesh, mat, active: false, life: 0, maxLife: 0.62, maxRadius: 5.5 });
    }
  }

  public spawnShockwaveDisk(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    maxRadius = 5.5,
    duration = 0.62,
    priority = false,
  ) {
    if (!this.allowSpawn('shockwave', 32, priority)) return;
    const slot = this.pickSlot(this.shockwaves);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.mesh.position.set(x, y + 0.2, z);
    slot.mesh.scale.setScalar(maxRadius * 0.55);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uEnv.value = 1.0;
  }

  // 19. Crossed 3D Cut X-Slash Mark (cuts Parry reaction, blk-ribbon-slash, slash-*)
  private initSlashXPool() {
    const planeGeo = new THREE.PlaneGeometry(2.6, 0.48, 8, 1);
    this.geosToDispose.push(planeGeo);
    for (let i = 0; i < MAX_SLASH_X; i++) {
      const group = new THREE.Group();
      const makeMat = () => {
        const m = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uEnv: { value: 0 },
            uIntensity: { value: 1.3 },
            uShadow: { value: new THREE.Color(0x6b1408) },
            uMid: { value: new THREE.Color(0xff5a1f) },
            uHigh: { value: new THREE.Color(0xffffff) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uShadow, uMid, uHigh;
            uniform float uEnv, uIntensity;
            varying vec2 vUv;
            ${ETERU_FAST_GLSL}
            void main() {
              float x = abs(vUv.x - 0.5) * 2.0;
              float y = abs(vUv.y - 0.5) * 2.0;
              float tip = 1.0 - smoothstep(0.25, 1.0, x);
              float core = 1.0 - smoothstep(0.0, 0.35, y / max(0.15, tip));
              float glow = (1.0 - smoothstep(0.0, 1.0, y)) * tip * 0.7;
              vec3 col = eRamp(eSat(core * 0.75 + glow * 0.45), uShadow, uMid, uHigh);
              gl_FragColor = vec4(col * uIntensity, eSat((core + glow) * tip * uEnv * 0.92));
            }
          `,
        });
        m.customProgramCacheKey = () => 'eteru_slash_x_v2';
        this.matsToDispose.push(m);
        return m;
      };
      const matA = makeMat();
      const matB = makeMat();
      const mA = new THREE.Mesh(planeGeo, matA);
      mA.rotation.z = 0.68;
      const mB = new THREE.Mesh(planeGeo, matB);
      mB.rotation.z = -0.68;
      mB.rotation.y = 0.25;
      group.add(mA, mB);
      group.visible = false;
      this.group.add(group);
      this.slashXMarks.push({ group, matA, matB, active: false, life: 0, maxLife: 0.45, baseScale: 1.6 });
    }
  }

  public spawnSlashXMark(
    x: number,
    y: number,
    z: number,
    yaw: number,
    palette: EteruPalette,
    scale = 1.8,
    duration = 0.46,
    priority = false,
  ) {
    if (!this.allowSpawn('slashx', 30, priority)) return;
    const slot = this.pickSlot(this.slashXMarks);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.baseScale = scale;
    slot.group.position.set(x, y + 1.45, z);
    slot.group.rotation.set(0, yaw, 0);
    slot.group.scale.setScalar(scale * 0.7);
    slot.group.visible = true;
    slot.matA.uniforms.uShadow.value.setHex(palette.shadow);
    slot.matA.uniforms.uMid.value.setHex(palette.mid);
    slot.matA.uniforms.uHigh.value.setHex(palette.high);
    slot.matB.uniforms.uShadow.value.setHex(palette.shadow);
    slot.matB.uniforms.uMid.value.setHex(palette.mid);
    slot.matB.uniforms.uHigh.value.setHex(palette.high);
  }

  // 20. Twin Helix / Tornado Vortex Funnel (blk-twin-vortex, blk-vortex-singularity, blk-water-serpent)
  private initSpiralVortexPool() {
    const geo = new THREE.CylinderGeometry(1.55, 0.28, 1.0, 16, 1, true);
    geo.translate(0, 0.5, 0);
    this.geosToDispose.push(geo);
    for (let i = 0; i < MAX_VORTEX_CONES; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.24 },
          uShadow: { value: new THREE.Color(0x08385c) },
          uMid: { value: new THREE.Color(0x0ea5e9) },
          uHigh: { value: new THREE.Color(0xbae6fd) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            float h1 = sin(vUv.x * 12.566 + vUv.y * 16.0 - uTime * 11.0) * 0.5 + 0.5;
            float h2 = sin(vUv.x * 25.132 - vUv.y * 22.0 - uTime * 14.0) * 0.5 + 0.5;
            float ribs = smoothstep(0.35, 0.92, h1 * 0.65 + h2 * 0.35);
            float fadeY = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
            vec3 col = eRamp(eSat(ribs * 0.8 + vUv.y * 0.25), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, eSat(ribs * fadeY * uEnv * 0.78));
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_spiral_vortex_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.vortexCones.push({ mesh, mat, active: false, life: 0, maxLife: 1.05, radius: 2.6, height: 8.5 });
    }
  }

  public spawnSpiralVortexCone(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 2.6,
    height = 8.5,
    duration = 1.05,
    priority = false,
  ) {
    if (!this.allowSpawn('vortex', 50, priority)) return;
    const slot = this.pickSlot(this.vortexCones);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.height = height;
    slot.mesh.position.set(x, y + 0.05, z);
    slot.mesh.scale.set(radius * 0.45, height * 0.45, radius * 0.45);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 0;
  }

  // 21. Floating Ring of Luminous Diving Blades (blk-zoltraak-barrage, blk-homing-ribbons, sword_rain)
  private initSwordRainHaloPool() {
    const bladeGeo = new THREE.ConeGeometry(0.16, 2.2, 4);
    bladeGeo.rotateX(Math.PI);
    const haloGeo = new THREE.TorusGeometry(1.0, 0.06, 6, 24);
    haloGeo.rotateX(Math.PI / 2);
    this.geosToDispose.push(bladeGeo, haloGeo);

    for (let i = 0; i < MAX_SWORD_HALOS; i++) {
      const group = new THREE.Group();
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const swordMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(haloMat, swordMat);
      group.add(new THREE.Mesh(haloGeo, haloMat));

      const swords: Array<{ mesh: THREE.Mesh; startY: number; offsetX: number; offsetZ: number; delay: number }> = [];
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2;
        const ox = Math.cos(ang);
        const oz = Math.sin(ang);
        const m = new THREE.Mesh(bladeGeo, swordMat);
        m.position.set(ox, 0, oz);
        group.add(m);
        swords.push({ mesh: m, startY: 7.5 + (k % 2) * 1.4, offsetX: ox, offsetZ: oz, delay: k * 0.032 });
      }
      group.visible = false;
      this.group.add(group);
      this.swordHalos.push({ group, swords, haloMat, swordMat, active: false, life: 0, maxLife: 0.95, radius: 3.4 });
    }
  }

  public spawnSwordRainHalo(
    x: number,
    y: number,
    z: number,
    palette: EteruPalette,
    radius = 3.4,
    duration = 0.95,
    priority = false,
  ) {
    if (!this.allowSpawn('swordhalo', 50, priority)) return;
    const slot = this.pickSlot(this.swordHalos);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.group.position.set(x, y + 0.3, z);
    slot.group.scale.setScalar(1);
    slot.group.visible = true;
    slot.haloMat.color.setHex(palette.mid);
    slot.swordMat.color.setHex(palette.high);
    const haloMesh = slot.group.children[0];
    haloMesh.position.set(0, 8.0, 0);
    haloMesh.scale.setScalar(radius * 0.95);
    for (let k = 0; k < slot.swords.length; k++) {
      const sw = slot.swords[k];
      sw.mesh.position.set(sw.offsetX * radius * 0.9, sw.startY, sw.offsetZ * radius * 0.9);
      sw.mesh.visible = true;
    }
  }

  // 22. Golden / Cosmic Eclipse Solar Lensing Nova (blk-solar-lensing, blk-nova-burst, blk-sun-orb)
  private initSolarLensingPool() {
    const geo = new THREE.PlaneGeometry(2, 2, 1, 1);
    this.geosToDispose.push(geo);
    for (let i = 0; i < MAX_LENSING_NOVAS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uEnv: { value: 0 },
          uIntensity: { value: 1.28 },
          uShadow: { value: new THREE.Color(0x6e4f0e) },
          uMid: { value: new THREE.Color(0xfbbf24) },
          uHigh: { value: new THREE.Color(0xfffbe6) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uShadow, uMid, uHigh;
          uniform float uTime, uEnv, uIntensity;
          varying vec2 vUv;
          ${ETERU_FAST_GLSL}
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float corona = 1.0 - smoothstep(0.0, 0.14, abs(r - 0.62));
            float outer = (1.0 - smoothstep(0.0, 0.12, abs(r - 0.88))) * 0.65;
            float flare = pow(max(0.0, cos(a * 6.0 - uTime * 3.5)), 3.0) * (1.0 - r) * 0.85;
            float core = smoothstep(0.55, 0.05, r) * 0.72;
            float e = corona + outer + flare + core;
            vec3 col = eRamp(eSat(corona * 0.65 + core * 0.55 + flare * 0.4), uShadow, uMid, uHigh);
            gl_FragColor = vec4(col * uIntensity, eSat(e * uEnv * 0.84));
          }
        `,
      });
      mat.customProgramCacheKey = () => 'eteru_solar_lensing_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.lensingNovas.push({ mesh, mat, active: false, life: 0, maxLife: 0.9, maxRadius: 4.5 });
    }
  }

  public spawnSolarLensingNova(
    x: number,
    y: number,
    z: number,
    yaw: number,
    palette: EteruPalette,
    maxRadius = 4.6,
    duration = 0.88,
    priority = false,
  ) {
    if (!this.allowSpawn('lensing', 48, priority)) return;
    const slot = this.pickSlot(this.lensingNovas);
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.mesh.position.set(x, y + 2.2, z);
    slot.mesh.rotation.set(0.25, yaw, 0);
    slot.mesh.scale.setScalar(maxRadius * 0.45);
    slot.mesh.visible = true;
    slot.mat.uniforms.uShadow.value.setHex(palette.shadow);
    slot.mat.uniforms.uMid.value.setHex(palette.mid);
    slot.mat.uniforms.uHigh.value.setHex(palette.high);
    slot.mat.uniforms.uEnv.value = 1.0;
  }

  public update(dt: number, elapsed: number, frustum?: THREE.Frustum) {
    this._frameNowMs = elapsed * 1000;
    const vfxScale = getVfxIntensity();

    for (let i = 0; i < MAX_RUNIC_RINGS; i++) {
      const s = this.runicRings[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.radius * 1.4)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.14 ? t / 0.14 : t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1) * vfxScale;
        const grow = t < 0.24 ? 0.45 + 0.55 * (t / 0.24) : 1 + (t - 0.24) * 0.14;
        s.mesh.rotation.y += dt * s.spinSpeed;
        s.mesh.scale.setScalar(s.radius * grow);
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_HEX_BARRIERS; i++) {
      const s = this.hexBarriers[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.35)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) * vfxScale;
        s.mesh.scale.setScalar(s.maxRadius * (0.42 + 0.62 * Math.sin(Math.min(1, t * 1.45) * Math.PI * 0.5)));
        s.mesh.rotation.y += dt * 0.4;
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uProgress.value = t;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_WATER_BARRIERS; i++) {
      const s = this.waterBarriers[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.35)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86) * vfxScale;
        s.mesh.scale.setScalar(s.maxRadius * (0.4 + 0.62 * Math.min(1, t * 2.1)));
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_PORTAL_GATES; i++) {
      const s = this.portalGates[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.45)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.16 ? t / 0.16 : t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1) * vfxScale;
        const ap = t < 0.2 ? t / 0.2 : t > 0.76 ? 1 - (t - 0.76) / 0.24 : 1;
        s.group.scale.setScalar(Math.max(0.08, s.maxRadius * (0.28 + 0.72 * ap)));
        s.torusMesh.rotation.z += dt * 1.5;
        s.discMat.uniforms.uTime.value = elapsed;
        s.discMat.uniforms.uEnv.value = env;
        s.torusMat.opacity = env * 0.64;
      }
    }

    for (let i = 0; i < MAX_ARC_BOLTS; i++) {
      const s = this.arcBolts[i];
      if (!s.active) continue;
      s.life += dt;
      s.stepTimer += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, Math.max(4, s.mesh.scale.y * 0.65))) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        if (s.stepTimer >= 0.05) {
          s.stepTimer = 0;
          s.mat.uniforms.uStep.value = (s.mat.uniforms.uStep.value + 1) % 256;
        }
        s.mat.uniforms.uEnv.value = (1 - t * t) * vfxScale;
      }
    }

    for (let i = 0; i < MAX_SOLAR_ORBS; i++) {
      const s = this.solarOrbs[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.7)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86) * vfxScale;
        const grow = t < 0.35 ? 0.32 + 0.68 * (t / 0.35) : 1 + (t - 0.35) * 0.42;
        s.mesh.scale.setScalar(s.maxRadius * grow);
        s.mesh.rotation.y += dt * 1.2;
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_WIND_CRESCENTS; i++) {
      const s = this.windCrescents[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const dist = s.speed * s.life * (1 - 0.25 * t);
        const cx = s.origin.x + s.dir.x * dist;
        const cy = s.origin.y + Math.sin(t * Math.PI) * 0.3;
        const cz = s.origin.z + s.dir.z * dist;
        if (!this.isInView(frustum, cx, cy, cz, s.baseScale * 1.6)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        s.mesh.position.set(cx, cy, cz);
        s.mesh.scale.setScalar(s.baseScale * (0.72 + t * 0.52));
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) * vfxScale;
      }
    }

    for (let i = 0; i < MAX_VOLUME_PLUMES; i++) {
      const s = this.volumePlumes[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y + s.height * 0.45, p.z, Math.max(s.radius * 1.4, s.height * 0.7))) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.12 ? t / 0.12 : t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1) * vfxScale;
        const grow = 1 - Math.pow(1 - t, 2.2);
        s.mesh.scale.set(s.radius * (0.45 + 0.72 * grow), s.height * (0.28 + 0.82 * grow), s.radius * (0.45 + 0.72 * grow));
        s.mesh.rotation.y += dt * 1.4;
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uPhase.value = t;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_WING_PAIRS; i++) {
      const s = this.wingPairs[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        s.group.position.y += dt * 1.1;
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.baseScale * 3.5)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.14 ? t / 0.14 : t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1) * vfxScale;
        const flap = Math.sin(t * Math.PI * 2.4) * 0.42;
        s.leftWing.rotation.y = 0.28 + flap;
        s.rightWing.rotation.y = -0.28 - flap;
        s.group.scale.setScalar(s.baseScale * (0.55 + 0.65 * Math.min(1, t * 2.2)));
        s.mat.opacity = env * 0.65;
        s.haloMat.opacity = env * 0.72;
      }
    }

    for (let i = 0; i < MAX_PHOENIX_BIRDS; i++) {
      const s = this.phoenixBirds[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        s.group.position.lerpVectors(s.startPos, s.endPos, t);
        s.group.position.y += Math.sin(t * Math.PI) * 5.2;
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, 5.5)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.1 ? t / 0.1 : t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1) * vfxScale;
        s.group.lookAt(s.endPos.x, s.endPos.y + (t < 0.5 ? 2.5 : 0), s.endPos.z);
        const flap = Math.sin(elapsed * 22) * 0.58;
        s.leftWing.rotation.x = flap;
        s.rightWing.rotation.x = flap;
        s.mat.opacity = env * 0.68;
        s.coreMat.opacity = env * 0.75;
      }
    }

    for (let i = 0; i < MAX_METEORS; i++) {
      const s = this.meteors[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const eased = t * t;
        s.group.position.lerpVectors(s.startPos, s.endPos, eased);
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y + 3, p.z, 7.0)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        s.group.rotation.y += dt * 4.5;
        const env = (t < 0.08 ? t / 0.08 : t > 0.82 ? 1 - (t - 0.82) / 0.18 : 1) * vfxScale;
        s.rockMat.opacity = env;
        s.tailMat.opacity = env * 0.78;
      }
    }

    for (let i = 0; i < MAX_SKY_BEAMS; i++) {
      const s = this.skyBeams[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y + s.height * 0.5, p.z, Math.max(s.radius * 2, s.height * 0.55))) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9) * vfxScale;
        const widthScale = s.radius * (t < 0.16 ? 0.4 + 0.8 * (t / 0.16) : 1.2 - t * 0.55);
        s.group.scale.set(widthScale, s.height, widthScale);
        if (s.sweepYaw !== 0) s.group.rotation.y = s.baseYaw + s.sweepYaw * (t - 0.5);
        s.coreMat.opacity = env * 0.62;
        s.outerMat.opacity = env * 0.3;
      }
    }

    for (let i = 0; i < MAX_CRYSTAL_BURSTS; i++) {
      const s = this.crystalBursts[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y + s.maxRadius * 0.5, p.z, s.maxRadius * 1.4)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const grow = 1 - Math.pow(1 - Math.min(1, t * 2.4), 2.2);
        const env = (t < 0.1 ? t / 0.1 : t > 0.62 ? 1 - (t - 0.62) / 0.38 : 1) * vfxScale;
        s.group.scale.set(s.maxRadius * (0.4 + 0.7 * grow), s.maxRadius * (0.2 + 0.9 * grow), s.maxRadius * (0.4 + 0.7 * grow));
        s.mat.opacity = env * 0.64;
      }
    }

    for (let i = 0; i < MAX_VOLLEYS; i++) {
      const s = this.volleys[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const first = s.items[0];
        if (first && !this.isInView(frustum, first.end.x, first.end.y, first.end.z, 18)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        s.mat.opacity = (t > 0.8 ? (1 - t) / 0.2 : 0.68) * vfxScale;
        for (let k = 0; k < s.items.length; k++) {
          const it = s.items[k];
          const local = (s.life - it.delay) / Math.max(0.2, s.maxLife - 0.26);
          if (local < 0 || local > 1) {
            it.mesh.visible = false;
          } else {
            it.mesh.visible = true;
            it.mesh.position.lerpVectors(it.start, it.end, local);
          }
        }
      }
    }

    for (let i = 0; i < MAX_STORM_CLOUDS; i++) {
      const s = this.stormClouds[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.radius * 1.5)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.16 ? t / 0.16 : t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1) * vfxScale;
        s.group.rotation.y += dt * 1.1;
        s.group.scale.setScalar(s.radius * (0.5 + 0.65 * Math.min(1, t * 2.2)));
        s.outerMat.opacity = env * 0.56;
        s.flashMat.opacity = env * (0.28 + 0.42 * Math.abs(Math.sin(elapsed * 28 + i * 2)));
      }
    }

    for (let i = 0; i < MAX_BLADE_FURROWS; i++) {
      const s = this.bladeFurrows[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, Math.max(s.length, s.width) * 1.25)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) * vfxScale;
        s.group.scale.set(s.width * (0.85 + t * 0.45), 1, s.length * Math.min(1, t * 2.6));
        s.mat.opacity = env * 0.72;
      }
    }

    for (let i = 0; i < MAX_ASTROLABES; i++) {
      const s = this.astrolabes[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.radius * 1.45)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.14 ? t / 0.14 : t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1) * vfxScale;
        s.group.scale.setScalar(s.radius * (0.45 + 0.62 * Math.min(1, t * 2.4)));
        s.group.rotation.y += dt * s.spinSpeed;
        s.rings[0].rotation.x += dt * s.spinSpeed * 1.1;
        s.rings[1].rotation.z -= dt * s.spinSpeed * 1.35;
        s.rings[2].rotation.y += dt * s.spinSpeed * 1.5;
        const op = env * 0.78;
        s.mats[0].opacity = op;
        s.mats[1].opacity = op * 0.88;
        s.mats[2].opacity = op;
      }
    }

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.35)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9) * vfxScale;
        s.mesh.scale.setScalar(s.maxRadius * (0.55 + t * 0.65));
        s.mat.uniforms.uProgress.value = t;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_SLASH_X; i++) {
      const s = this.slashXMarks[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.baseScale * 2.2)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86) * vfxScale;
        s.group.scale.setScalar(s.baseScale * (0.65 + 0.55 * Math.min(1, t * 3.0)));
        s.matA.uniforms.uEnv.value = env;
        s.matB.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_VORTEX_CONES; i++) {
      const s = this.vortexCones[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y + s.height * 0.45, p.z, Math.max(s.radius * 1.4, s.height * 0.65))) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.14 ? t / 0.14 : t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1) * vfxScale;
        const grow = Math.min(1, t * 2.5);
        s.mesh.scale.set(s.radius * (0.45 + 0.65 * grow), s.height * (0.35 + 0.72 * grow), s.radius * (0.45 + 0.65 * grow));
        s.mesh.rotation.y += dt * 4.5;
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = env;
      }
    }

    for (let i = 0; i < MAX_SWORD_HALOS; i++) {
      const s = this.swordHalos[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.group.visible = false;
      } else {
        const p = s.group.position;
        if (!this.isInView(frustum, p.x, p.y + 4, p.z, s.radius * 1.6)) {
          s.group.visible = false;
          continue;
        }
        s.group.visible = true;
        const env = (t < 0.12 ? t / 0.12 : t > 0.74 ? 1 - (t - 0.74) / 0.26 : 1) * vfxScale;
        s.haloMat.opacity = env * 0.75;
        s.swordMat.opacity = env * 0.88;
        s.group.rotation.y += dt * 0.9;
        for (let k = 0; k < s.swords.length; k++) {
          const sw = s.swords[k];
          const fallT = Math.max(0, Math.min(1, (s.life - sw.delay) / Math.max(0.24, s.maxLife * 0.65)));
          sw.mesh.position.y = THREE.MathUtils.lerp(sw.startY, 0.4, fallT * fallT);
        }
      }
    }

    for (let i = 0; i < MAX_LENSING_NOVAS; i++) {
      const s = this.lensingNovas[i];
      if (!s.active) continue;
      s.life += dt;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const p = s.mesh.position;
        if (!this.isInView(frustum, p.x, p.y, p.z, s.maxRadius * 1.6)) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const env = (t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86) * vfxScale;
        s.mesh.scale.setScalar(s.maxRadius * (0.45 + 0.72 * Math.min(1, t * 2.2)));
        s.mesh.rotation.z += dt * 1.4;
        s.mat.uniforms.uTime.value = elapsed;
        s.mat.uniforms.uEnv.value = env;
      }
    }
  }

  public dispose() {
    this.geosToDispose.forEach((g) => g.dispose());
    this.matsToDispose.forEach((m) => m.dispose());
  }
}
