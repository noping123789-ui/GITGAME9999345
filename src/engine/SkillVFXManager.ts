import * as THREE from 'three';
import { EteruVFXLibrary } from './EteruVFXLibrary';
import {
  EteruLiveRuntimePool,
  type EteruReactionKey,
  getEteruLiveMode,
  getEteruVfxMode,
  getSkillEteruOverrides,
  resolveSkillEteruBinding,
} from './EteruWarehouse';
import { SkillDefinition, SkillElement, SkillRegistry, SkillVfxQualityTier } from './SkillCore';
import { TerrainSystem } from './terrain';
import { ENGINE_TUNING_100, getVfxIntensity } from './UpgradeCatalog100';
import { VfxSystem } from './vfx';

export type UltimateStageIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

interface EnergyCoreSlot {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uProgress: { value: number };
    uSingularity: { value: number };
    uCoreColor: { value: THREE.Color };
    uEdgeColor: { value: THREE.Color };
  };
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface OrbitalArcSlot {
  group: THREE.Group;
  rings: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
  active: boolean;
  life: number;
  maxLife: number;
  radius: number;
  spinSpeed: number;
}

interface PlasmaBeamSlot {
  group: THREE.Group;
  outerMat: THREE.ShaderMaterial;
  coreMat: THREE.MeshBasicMaterial;
  uniforms: {
    uTime: { value: number };
    uProgress: { value: number };
    uColor: { value: THREE.Color };
  };
  active: boolean;
  life: number;
  maxLife: number;
  width: number;
}

interface ActiveNineStageSequence {
  active: boolean;
  skill: SkillDefinition;
  casterPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  scale: number;
  elapsed: number;
  duration: number;
  currentStage: UltimateStageIndex;
  onStageEvent?: (stage: UltimateStageIndex, skill: SkillDefinition, targetPos: THREE.Vector3) => void;
}

const MAX_ENERGY_CORES = 10;
const MAX_ORBITAL_ARCS = 12;
const MAX_PLASMA_BEAMS = 10;
const MAX_SEQUENCES = 8;

const QUALITY_MULTIPLIER: Record<SkillVfxQualityTier, number> = {
  low: 0.38,
  medium: 0.65,
  high: 1.0,
  ultra: 1.28,
  cinematic: 1.55,
};

export class SkillVFXBudgetManager {
  public quality: SkillVfxQualityTier = 'high';
  private adaptiveScale = 1.0;
  private secondaryLayersOn = true;

  public setQuality(q: SkillVfxQualityTier) {
    this.quality = q;
    this.adaptiveScale = 1.0;
    this.secondaryLayersOn = q !== 'low';
  }

  public updateFpsSample(fps: number) {
    if (fps <= 0) return;
    // Keep full VFX density & secondary layers on user-selected Ultra / Cinematic presets
    if (this.quality === 'ultra' || this.quality === 'cinematic') {
      this.adaptiveScale = 1.0;
      this.secondaryLayersOn = true;
      return;
    }
    if (fps < 32) {
      this.adaptiveScale = Math.max(0.45, this.adaptiveScale - 0.1);
    } else if (fps > 48) {
      this.adaptiveScale = Math.min(1.0, this.adaptiveScale + 0.08);
    }
    if (this.adaptiveScale < 0.5) this.secondaryLayersOn = false;
    else if (this.adaptiveScale > 0.7) this.secondaryLayersOn = true;
  }

  public getEffectiveScale(): number {
    return QUALITY_MULTIPLIER[this.quality] * this.adaptiveScale;
  }

  public scaledCount(base: number): number {
    return Math.max(4, Math.round(base * this.getEffectiveScale()));
  }

  public allowSecondaryLayers(): boolean {
    return this.quality !== 'low' && this.secondaryLayersOn;
  }
}

export class SkillVFXManager {
  public readonly group = new THREE.Group();
  public readonly budget = new SkillVFXBudgetManager();
  public readonly eteru = new EteruVFXLibrary();
  public readonly eteruWarehouse = new EteruLiveRuntimePool(2);

  private readonly cores: EnergyCoreSlot[] = [];
  private readonly orbitals: OrbitalArcSlot[] = [];
  private readonly beams: PlasmaBeamSlot[] = [];
  private readonly sequences: ActiveNineStageSequence[] = [];
  private stageAudioCb?: (stage: UltimateStageIndex, skill: SkillDefinition, targetPos: THREE.Vector3) => void;

  private readonly geosToDispose: THREE.BufferGeometry[] = [];
  private readonly matsToDispose: THREE.Material[] = [];

  private readonly _startVec = new THREE.Vector3();
  private readonly _endVec = new THREE.Vector3();
  private readonly _dirVec = new THREE.Vector3();
  private readonly _midVec = new THREE.Vector3();
  private readonly _upVec = new THREE.Vector3(0, 1, 0);
  private readonly _quat = new THREE.Quaternion();
  private readonly _camPos = new THREE.Vector3();
  private readonly _cullSphere = new THREE.Sphere();
  private _hasCamPos = false;
  private _throttleLevel = 0;
  private _lastAiWindupMs = 0;
  private _lastAiImpactMs = 0;

  constructor(
    private readonly vfx: VfxSystem,
    private terrain: TerrainSystem,
  ) {
    this.group.name = 'SkillVFXManagerGroup';
    this.group.add(this.eteru.group);
    this.group.add(this.eteruWarehouse.group);
    this.vfx.setEteruLibrary(this.eteru);
    this.initPools();
  }

  public setThrottleLevel(level: number) {
    this._throttleLevel = level;
    this.eteru.setThrottleLevel(level);
  }

  public setTerrain(terrain: TerrainSystem) {
    this.terrain = terrain;
  }

  public setStageAudioCallback(
    cb: (stage: UltimateStageIndex, skill: SkillDefinition, targetPos: THREE.Vector3) => void,
  ) {
    this.stageAudioCb = cb;
  }

  private isWithinVfxDistance(pos: THREE.Vector3, maxDistSq: number, isPlayer = false): boolean {
    if (isPlayer || !this._hasCamPos) return true;
    const dx = pos.x - this._camPos.x;
    const dy = pos.y - this._camPos.y;
    const dz = pos.z - this._camPos.z;
    return dx * dx + dy * dy + dz * dz <= maxDistSq;
  }

  public prewarmShaders(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ) {
    const restored: Array<{ obj: THREE.Object3D; prevVis: boolean; px: number; py: number; pz: number }> = [];
    const reveal = (obj?: THREE.Object3D) => {
      if (!obj) return;
      restored.push({ obj, prevVis: obj.visible, px: obj.position.x, py: obj.position.y, pz: obj.position.z });
      obj.position.set(0, -9000, 0);
      obj.visible = true;
    };
    reveal(this.cores[0]?.mesh);
    reveal(this.orbitals[0]?.group);
    reveal(this.beams[0]?.group);
    try {
      this.eteru.prewarmShaders(renderer, scene, camera);
    } finally {
      for (let i = 0; i < restored.length; i++) {
        const r = restored[i];
        r.obj.visible = r.prevVis;
        r.obj.position.set(r.px, r.py, r.pz);
      }
    }
  }

  private initPools() {
    // 1. Custom GLSL Energy Core & Black Hole Singularity Pool
    const coreGeo = new THREE.SphereGeometry(1, 24, 18);
    this.geosToDispose.push(coreGeo);

    for (let i = 0; i < MAX_ENERGY_CORES; i++) {
      const uniforms = {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uSingularity: { value: 0 },
        uCoreColor: { value: new THREE.Color(0xffffff) },
        uEdgeColor: { value: new THREE.Color(0x38bdf8) },
      };
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms,
        vertexShader: `
          uniform float uTime;
          uniform float uSingularity;
          varying vec3 vNormalDir;
          varying vec3 vViewDir;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            float pulse = 1.0 + sin(uTime * 14.0 + position.y * 5.0) * (0.06 + uSingularity * 0.05);
            vec3 displaced = position * pulse;
            vec4 wp = modelMatrix * vec4(displaced, 1.0);
            vNormalDir = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uProgress;
          uniform float uSingularity;
          uniform vec3 uCoreColor;
          uniform vec3 uEdgeColor;
          varying vec3 vNormalDir;
          varying vec3 vViewDir;
          varying vec3 vLocal;
          void main() {
            float ndotv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
            float fresnel = pow(1.0 - ndotv, 2.0);
            float swirl = sin(vLocal.x * 9.0 + vLocal.z * 9.0 + uTime * 11.0) * 0.5 + 0.5;
            float fade = sin(clamp(uProgress, 0.0, 1.0) * 3.14159);
            vec3 plasmaCol = mix(uCoreColor, uEdgeColor, clamp(fresnel * 1.15 + swirl * 0.25, 0.0, 1.0));
            // Black hole mode darkens center while keeping glowing event horizon rim (calibrated to prevent bloom blowout)
            vec3 finalCol = mix(plasmaCol * ${ENGINE_TUNING_100.vfxHdr.energyCoreGain.toFixed(2)}, uEdgeColor * fresnel * ${ENGINE_TUNING_100.vfxHdr.singularityGain.toFixed(2)}, uSingularity * (1.0 - fresnel));
            float alpha = clamp((0.46 + fresnel * 0.45) * fade, 0.0, ${ENGINE_TUNING_100.vfxHdr.energyCoreMaxAlpha.toFixed(2)});
            gl_FragColor = vec4(finalCol, alpha);
          }
        `,
      });
      mat.customProgramCacheKey = () => 'skill_energy_core_v2';
      this.matsToDispose.push(mat);
      const mesh = new THREE.Mesh(coreGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.cores.push({
        mesh,
        uniforms,
        active: false,
        life: 0,
        maxLife: 1.0,
        maxRadius: 2.8,
      });
    }

    // 2. 3D Gyroscopic Orbital Energy Arcs Pool
    const arcGeo = new THREE.TorusGeometry(1, 0.045, 6, 36);
    this.geosToDispose.push(arcGeo);

    for (let i = 0; i < MAX_ORBITAL_ARCS; i++) {
      const grp = new THREE.Group();
      const rings: THREE.Mesh[] = [];
      const mats: THREE.MeshBasicMaterial[] = [];
      for (let r = 0; r < 3; r++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: ENGINE_TUNING_100.vfxHdr.orbitalOpacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.matsToDispose.push(mat);
        const ring = new THREE.Mesh(arcGeo, mat);
        ring.rotation.set(r * 0.95, r * 1.1, r * 0.45);
        ring.scale.setScalar(1.0 + r * 0.22);
        grp.add(ring);
        rings.push(ring);
        mats.push(mat);
      }
      grp.visible = false;
      this.group.add(grp);
      this.orbitals.push({
        group: grp,
        rings,
        mats,
        active: false,
        life: 0,
        maxLife: 1.1,
        radius: 3.0,
        spinSpeed: 5.5,
      });
    }

    // 3. Volumetric Plasma Beam Cannon Pool
    const beamOuterGeo = new THREE.CylinderGeometry(0.45, 0.65, 1, 12, 1, true);
    const beamCoreGeo = new THREE.CylinderGeometry(0.16, 0.22, 1, 8);
    this.geosToDispose.push(beamOuterGeo, beamCoreGeo);

    for (let i = 0; i < MAX_PLASMA_BEAMS; i++) {
      const uniforms = {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(0x38bdf8) },
      };
      const outerMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uProgress;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            float wave = sin(vUv.y * 18.0 - uTime * 28.0) * 0.5 + 0.5;
            float spiral = sin(vUv.x * 12.56 + vUv.y * 10.0 - uTime * 18.0) * 0.5 + 0.5;
            float fade = 1.0 - smoothstep(0.55, 1.0, uProgress);
            float alpha = clamp((0.36 + wave * 0.28 + spiral * 0.2) * fade, 0.0, 0.78);
            gl_FragColor = vec4(mix(uColor, vec3(1.0), wave * ${ENGINE_TUNING_100.vfxHdr.plasmaBeamWhiteMix.toFixed(2)}) * ${ENGINE_TUNING_100.vfxHdr.plasmaBeamGain.toFixed(2)}, alpha);
          }
        `,
      });
      outerMat.customProgramCacheKey = () => 'skill_plasma_beam_v2';
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: ENGINE_TUNING_100.vfxHdr.plasmaBeamCoreOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.matsToDispose.push(outerMat, coreMat);

      const grp = new THREE.Group();
      const outerMesh = new THREE.Mesh(beamOuterGeo, outerMat);
      const coreMesh = new THREE.Mesh(beamCoreGeo, coreMat);
      grp.add(outerMesh, coreMesh);
      grp.visible = false;
      this.group.add(grp);

      this.beams.push({
        group: grp,
        outerMat,
        coreMat,
        uniforms,
        active: false,
        life: 0,
        maxLife: 0.48,
        width: 1.0,
      });
    }

    // 4. 9-Stage Ultimate Sequence Slots
    for (let i = 0; i < MAX_SEQUENCES; i++) {
      this.sequences.push({
        active: false,
        skill: null as unknown as SkillDefinition,
        casterPos: new THREE.Vector3(),
        targetPos: new THREE.Vector3(),
        yaw: 0,
        scale: 1,
        elapsed: 0,
        duration: 2.2,
        currentStage: 1,
      });
    }
  }

  public spawnEnergyCore(
    x: number,
    y: number,
    z: number,
    coreHex: number,
    edgeHex: number,
    maxRadius = 2.8,
    duration = 0.85,
    isSingularity = false,
  ) {
    let slot = this.cores.find((c) => !c.active);
    if (!slot) slot = this.cores[0];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.uniforms.uSingularity.value = isSingularity ? 1.0 : 0.0;
    slot.uniforms.uCoreColor.value.setHex(coreHex);
    slot.uniforms.uEdgeColor.value.setHex(edgeHex);
    slot.uniforms.uProgress.value = 0;
    slot.mesh.position.set(x, y + 1.2, z);
    slot.mesh.scale.setScalar(0.25);
    slot.mesh.visible = true;
  }

  public spawnOrbitalArcs(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    accentHex: number,
    radius = 3.2,
    duration = 1.1,
    spinSpeed = 5.5,
  ) {
    let slot = this.orbitals.find((o) => !o.active);
    if (!slot) slot = this.orbitals[0];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.radius = radius;
    slot.spinSpeed = spinSpeed;
    for (let r = 0; r < slot.mats.length; r++) {
      slot.mats[r].color.setHex(r === 1 ? accentHex : colorHex);
      slot.mats[r].opacity = ENGINE_TUNING_100.vfxHdr.orbitalOpacity;
    }
    slot.group.position.set(x, y + 1.35, z);
    slot.group.scale.setScalar(radius * 0.45);
    slot.group.visible = true;
  }

  public spawnPlasmaBeam(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    colorHex: number,
    width = 1.2,
    duration = 0.45,
  ) {
    let slot = this.beams.find((b) => !b.active);
    if (!slot) slot = this.beams[0];
    this._startVec.set(sx, sy, sz);
    this._endVec.set(tx, ty, tz);
    this._dirVec.subVectors(this._endVec, this._startVec);
    const len = Math.max(0.5, this._dirVec.length());
    this._dirVec.normalize();
    this._midVec.addVectors(this._startVec, this._endVec).multiplyScalar(0.5);
    this._quat.setFromUnitVectors(this._upVec, this._dirVec);

    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.width = width;
    slot.uniforms.uColor.value.setHex(colorHex);
    slot.uniforms.uProgress.value = 0;
    slot.coreMat.opacity = ENGINE_TUNING_100.vfxHdr.plasmaBeamCoreOpacity;
    slot.group.position.copy(this._midVec);
    slot.group.quaternion.copy(this._quat);
    slot.group.scale.set(width, len, width);
    slot.group.visible = true;
  }

  /**
   * Stage 1–3 Cast & Charging Windup VFX (triggered right when casting starts)
   */
  public triggerCastWindup(
    skill: SkillDefinition,
    casterPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    yaw: number,
    isPlayer = false,
  ) {
    const maxWindupDist = 92;
    if (!this.isWithinVfxDistance(casterPos, maxWindupDist * maxWindupDist, isPlayer)) {
      return;
    }
    if (!isPlayer) {
      const nowMs = performance.now();
      const minGap = 24;
      if (nowMs - this._lastAiWindupMs < minGap) return;
      this._lastAiWindupMs = nowMs;
    }

    const { vfx, combat } = skill;
    const radScale = SkillRegistry.getLevelRadiusScale(skill.skillId);
    const r = combat.hitboxRadius * radScale;

    const vfxMode = getEteruVfxMode();
    const useEteru = vfxMode !== 'classic';
    const useLegacy = vfxMode !== 'eteru_replace';
    const lv = useLegacy ? this.vfx : null;
    const ev = useEteru ? this.eteru : null;

    const eteruPal = this.eteru.getPalette(skill.element);
    lv?.spawnMagicCircle(casterPos.x, casterPos.y, casterPos.z, vfx.edgeColorHex, Math.max(2.4, r * 0.55), 0.9);
    ev?.spawnRunicRing(
      casterPos.x,
      casterPos.y,
      casterPos.z,
      eteruPal,
      Math.max(2.8, r * 0.58),
      Math.max(0.85, combat.castTime + 0.5),
      1.35,
      vfx.isNineStageUltimate ? 16 : 12,
      isPlayer,
    );
    lv?.spawnChargeInward(
      casterPos.x,
      casterPos.y,
      casterPos.z,
      vfx.coreColorHex,
      this.budget.scaledCount(vfx.isNineStageUltimate ? 28 : 14),
      2.6,
    );

    if (useLegacy && vfx.hasOrbitalArcs && this.budget.allowSecondaryLayers()) {
      this.spawnOrbitalArcs(
        casterPos.x,
        casterPos.y,
        casterPos.z,
        vfx.edgeColorHex,
        vfx.accentColorHex,
        Math.max(2.0, r * 0.42),
        Math.max(0.65, combat.castTime + 0.35),
        7.0,
      );
    }

    if (vfx.isNineStageUltimate) {
      // Launch 9-stage cinematic timeline
      this.startNineStageUltimate(skill, casterPos, targetPos, yaw, radScale);
    } else if (vfx.hasEnergyCore && this.budget.allowSecondaryLayers()) {
      if (vfx.shaderType === 'black_hole' || skill.element === 'void') {
        ev?.spawnPortalGate(
          casterPos.x + Math.sin(yaw) * 1.4,
          casterPos.y,
          casterPos.z + Math.cos(yaw) * 1.4,
          eteruPal,
          2.2,
          Math.max(0.65, combat.castTime + 0.45),
          yaw,
          false,
          isPlayer,
        );
      } else if (vfx.pattern === 'time_crystal' || vfx.pattern === 'orbital_arcs') {
        ev?.spawnAstrolabeRings(
          casterPos.x,
          casterPos.y,
          casterPos.z,
          eteruPal,
          Math.max(2.4, r * 0.42),
          Math.max(0.65, combat.castTime + 0.4),
          4.2,
          isPlayer,
        );
      } else {
        ev?.spawnSolarOrb(
          casterPos.x + Math.sin(yaw) * 1.1,
          casterPos.y + 1.35,
          casterPos.z + Math.cos(yaw) * 1.1,
          eteruPal,
          1.45,
          Math.max(0.5, combat.castTime + 0.3),
          isPlayer,
        );
      }
      if (useLegacy) {
        this.spawnEnergyCore(
          casterPos.x + Math.sin(yaw) * 1.1,
          casterPos.y + 0.4,
          casterPos.z + Math.cos(yaw) * 1.1,
          vfx.coreColorHex,
          vfx.edgeColorHex,
          1.65,
          Math.max(0.45, combat.castTime + 0.25),
          vfx.shaderType === 'black_hole',
        );
      }
    }
  }

  public startNineStageUltimate(
    skill: SkillDefinition,
    casterPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    yaw: number,
    scale: number,
    onStageEvent?: (stage: UltimateStageIndex, skill: SkillDefinition, targetPos: THREE.Vector3) => void,
  ) {
    let seq = this.sequences[0];
    for (let i = 0; i < this.sequences.length; i++) {
      if (!this.sequences[i].active) {
        seq = this.sequences[i];
        break;
      }
    }
    seq.active = true;
    seq.skill = skill;
    seq.casterPos.copy(casterPos);
    seq.targetPos.copy(targetPos);
    seq.yaw = yaw;
    seq.scale = scale;
    seq.elapsed = 0;
    seq.duration = Math.max(1.85, skill.vfx.durationSec);
    seq.currentStage = 1;
    seq.onStageEvent = onStageEvent;

    // STAGE 1: CASTING
    this.vfx.spawnTelegraph(
      targetPos.x,
      this.terrain.getHeightAt(targetPos.x, targetPos.z),
      targetPos.z,
      skill.combat.hitboxRadius * scale,
      seq.duration * 0.55,
      skill.vfx.edgeColorHex,
    );
    seq.onStageEvent?.(1, skill, targetPos);
    this.stageAudioCb?.(1, skill, targetPos);
  }

  /**
   * Main Skill Impact VFX Dispatch — distinct multi-layer choreography across ALL Eteru families!
   */
  public triggerSkillImpactVFX(
    skill: SkillDefinition,
    casterPos: THREE.Vector3,
    impactPos: THREE.Vector3,
    yaw: number,
    isPlayer = false,
  ) {
    const maxImpactDist = 112;
    const maxImpSq = maxImpactDist * maxImpactDist;
    if (
      !this.isWithinVfxDistance(impactPos, maxImpSq, isPlayer) &&
      !this.isWithinVfxDistance(casterPos, maxImpSq, isPlayer)
    ) {
      return;
    }
    if (!isPlayer) {
      const nowMs = performance.now();
      const minGap = 22;
      if (nowMs - this._lastAiImpactMs < minGap) return;
      this._lastAiImpactMs = nowMs;
    }

    const { vfx, combat } = skill;
    const radScale = SkillRegistry.getLevelRadiusScale(skill.skillId);
    const radius = combat.hitboxRadius * radScale;
    const coreCol = vfx.coreColorHex;
    const edgeCol = vfx.edgeColorHex;
    const accCol = vfx.accentColorHex;
    const pCount = this.budget.scaledCount(vfx.particleCount);
    const secondary = this.budget.allowSecondaryLayers();
    const nearWater = this.terrain.isWaterAt(impactPos.x, impactPos.z);

    const vfxMode = getEteruVfxMode();
    const useEteru = vfxMode !== 'classic';
    const useLegacy = vfxMode !== 'eteru_replace';
    const lv = useLegacy ? this.vfx : null;
    const ev = useEteru ? this.eteru : null;

    if (useLegacy && (radius >= 4.2 || vfx.hasGroundCrack || nearWater)) {
      this.vfx.spawnEnvironmentShock(impactPos.x, impactPos.y, impactPos.z, radius, skill.element, nearWater);
    }

    const eteruPal = this.eteru.getPalette(skill.element);
    const isHydroElement =
      skill.element === 'water' ||
      skill.element === 'ice' ||
      skill.element === 'holy' ||
      skill.element === 'light';

    // In Eteru modes, NEVER trigger dynamic vendor core.createVFX() shader compilation on 'fast' mode
    // (even when a preset override is saved in localStorage). Only run live vendor effects when the user
    // explicitly switches to 'hero_live' in Kho VFX Eteru.
    const shouldPlayHeroEteru =
      useEteru &&
      this.budget.quality !== 'low' &&
      isPlayer &&
      getEteruLiveMode() === 'hero_live';

    if (shouldPlayHeroEteru) {
      const customOverride = getSkillEteruOverrides()[skill.skillId];
      const liveScale = Math.max(0.75, Math.min(1.65, radius * 0.22));
      if (skill.eteruAttackId) {
        this.eteruWarehouse.spawnAttackAt(
          skill.eteruAttackId,
          impactPos,
          yaw,
          skill.element,
          liveScale,
        );
      } else if (skill.eteruKind === 'block' && skill.eteruBlockId) {
        this.eteruWarehouse.spawnBlockAt(
          skill.eteruBlockId,
          impactPos,
          yaw,
          skill.element,
          liveScale,
          2.1,
        );
      } else if (skill.eteruKind === 'part' && skill.eteruBlockId && skill.eteruPartKey) {
        this.eteruWarehouse.spawnBlockAt(
          skill.eteruBlockId,
          impactPos,
          yaw,
          skill.element,
          liveScale,
          2.0,
          skill.eteruPartKey,
        );
      } else if (skill.eteruKind === 'reaction' && skill.eteruReactionKey) {
        this.eteruWarehouse.spawnReactionAt(
          skill.eteruReactionKey as EteruReactionKey,
          impactPos,
          yaw,
          skill.element,
          liveScale,
        );
      } else if (skill.eteruKind === 'mini' && skill.eteruMiniId) {
        this.eteruWarehouse.spawnMiniAt(
          skill.eteruMiniId,
          impactPos,
          yaw,
          skill.element,
          liveScale,
        );
      } else if (skill.eteruKind === 'preset' && skill.eteruPresetId) {
        this.eteruWarehouse.spawnPresetAt(
          skill.eteruPresetId,
          impactPos,
          yaw,
          skill.element,
          liveScale,
          2.2,
          false,
        );
      } else {
        const binding = resolveSkillEteruBinding(skill.skillId, skill.element, vfx.pattern, skill);
        if (customOverride?.blockId && !customOverride.presetId) {
          this.eteruWarehouse.spawnBlockAt(
            customOverride.blockId,
            impactPos,
            yaw,
            skill.element,
            liveScale,
            2.0,
          );
        } else if (customOverride?.miniId && !customOverride.presetId) {
          this.eteruWarehouse.spawnMiniAt(
            customOverride.miniId,
            impactPos,
            yaw,
            skill.element,
            liveScale,
          );
        } else if (binding.presetId) {
          this.eteruWarehouse.spawnPresetAt(
            binding.presetId,
            impactPos,
            yaw,
            skill.element,
            liveScale,
            2.2,
            false,
          );
        }
      }
    }

    // 1. Bespoke fast-shader choreography for ALL 39 Eteru Attack skills (all 22 distinct silhouettes!)
    if (ev && skill.eteruAttackId) {
      const atkId = skill.eteruAttackId;
      switch (atkId) {
        case 'special-angelic':
          ev.spawnAngelicWings(casterPos.x, casterPos.y + 0.5, casterPos.z, yaw, eteruPal, 2.1, 1.35, isPlayer);
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y + 1.4, impactPos.z, yaw, eteruPal, Math.max(4.4, radius * 0.85), 1.05, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.4, radius * 0.2), 20, 0.95, 0, yaw, 0, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.5, radius * 1.1), 1.25, 1.6, 16, isPlayer);
          break;
        case 'special-phoenix':
          ev.spawnPhoenixBird(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.9, 1.1, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.2, radius * 1.05), 0.72, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.2, radius * 0.52), Math.max(8.5, radius * 1.15), 1.15, isPlayer);
          ev.spawnWindCrescent(impactPos.x, impactPos.y + 1.4, impactPos.z, yaw, eteruPal, Math.max(4.4, radius * 0.8), 16, 0.52, 0.25, isPlayer);
          break;
        case 'slash-chain':
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 2.2, 0.54, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 11.0, 1.05, 0.72, true, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.8, casterPos.z, yaw, eteruPal, 3.8, 22, 0.45, -0.45, isPlayer);
          break;
        case 'slash-rise':
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw + 0.4, eteruPal, 1.95, 0.5, isPlayer);
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.65, 0.82, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.6, casterPos.z, yaw, eteruPal, 3.6, 20, 0.46, 0.85, isPlayer);
          break;
        case 'slash-plunge':
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.0, radius), 0.65, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.15, 16, 0.68, 0, yaw, 0, isPlayer);
          ev.spawnBladeFurrows(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 8.5, 1.1, 0.72, false, isPlayer);
          break;
        case 'slash-drive':
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 1.8, 0.46, isPlayer);
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 2.4, 0.58, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.8, casterPos.z, yaw, eteruPal, 3.5, 24, 0.36, 0.05, isPlayer);
          break;
        case 'wave-direct':
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.6, radius), 0.62, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 14.5, 1.25, 0.74, false, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.6, casterPos.z, yaw, eteruPal, 4.6, 24, 0.52, -0.1, isPlayer);
          break;
        case 'wave-sway':
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw + 0.22, eteruPal, 13.0, 0.95, 0.7, true, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.7, casterPos.z, yaw - 0.18, eteruPal, 4.2, 23, 0.48, 0.32, isPlayer);
          break;
        case 'wave-spiral':
          ev.spawnSpiralVortexCone(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.8, 8.5, 0.92, isPlayer);
          ev.spawnPortalGate(casterPos.x, casterPos.y + 1.8, casterPos.z, eteruPal, 2.8, 0.85, yaw, false, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 13.5, 1.0, 0.72, true, isPlayer);
          break;
        case 'wave-furrows':
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 15.5, 1.35, 0.84, true, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.8, radius), 0.68, isPlayer);
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.9, 0.88, isPlayer);
          break;
        case 'beam-channel':
          ev.spawnAstrolabeRings(casterPos.x, casterPos.y, casterPos.z, eteruPal, 2.8, 0.92, 4.4, isPlayer);
          ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, 0.85, 17, 0.74, Math.PI / 2, yaw, 0, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.8, 0.78, 1.6, 12, isPlayer);
          break;
        case 'beam-pulse':
          ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, 0.95, 16, 0.65, Math.PI / 2, yaw, 0, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, 4.5, 0.58, isPlayer);
          ev.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.6, 0.72, isPlayer);
          break;
        case 'beam-vortex':
          ev.spawnSpiralVortexCone(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.2, 10.5, 1.0, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.3, 18, 0.82, 0, yaw, 0, isPlayer);
          ev.spawnPortalGate(impactPos.x, impactPos.y + 0.2, impactPos.z, eteruPal, 3.6, 0.92, yaw, true, isPlayer);
          break;
        case 'beam-pillar':
          ev.spawnPortalGate(impactPos.x, impactPos.y + 11.5, impactPos.z, eteruPal, 4.2, 0.98, yaw, true, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.65, 22, 0.92, 0, yaw, 0, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.4, radius * 1.05), 0.75, isPlayer);
          break;
        case 'beam-sweep':
          ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.4, casterPos.z, eteruPal, 1.25, 19, 0.88, Math.PI / 2, yaw, 1.15, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 16.0, 1.3, 0.76, true, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.0, 7.5, 0.95, isPlayer);
          break;
        case 'lightning-arc':
          ev.spawnArcLightning(casterPos.x, casterPos.y + 1.5, casterPos.z, impactPos.x, impactPos.y + 1.1, impactPos.z, eteruPal, 0.42, 0.36, 0.95, isPlayer);
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.2, 0.56, isPlayer);
          break;
        case 'lightning-chain':
          ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.65, 1.05, isPlayer);
          ev.spawnArcLightning(casterPos.x, casterPos.y + 1.5, casterPos.z, impactPos.x, impactPos.y + 1.1, impactPos.z, eteruPal, 0.42, 0.44, 1.1, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 1.2, impactPos.z, impactPos.x + 3.2, impactPos.y + 0.8, impactPos.z - 2.6, eteruPal, 0.36, 0.4, 1.05, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 1.2, impactPos.z, impactPos.x - 3.0, impactPos.y + 0.8, impactPos.z + 2.4, eteruPal, 0.36, 0.4, 1.05, isPlayer);
          break;
        case 'lightning-cloud':
          ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.9, 1.25, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 8.8, impactPos.z, impactPos.x, impactPos.y + 0.3, impactPos.z, eteruPal, 0.52, 0.48, 1.2, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.6, radius), 0.65, isPlayer);
          break;
        case 'lightning-thunder':
          ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.25, 1.35, isPlayer);
          ev.spawnArcLightning(impactPos.x - 2.0, impactPos.y + 9.0, impactPos.z, impactPos.x - 1.6, impactPos.y, impactPos.z, eteruPal, 0.5, 0.46, 1.2, isPlayer);
          ev.spawnArcLightning(impactPos.x + 2.0, impactPos.y + 9.0, impactPos.z, impactPos.x + 1.6, impactPos.y, impactPos.z, eteruPal, 0.5, 0.46, 1.2, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.15, 16, 0.72, 0, yaw, 0, isPlayer);
          break;
        case 'lightning-urchin':
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.95, 0.88, isPlayer);
          ev.spawnArcLightning(casterPos.x, casterPos.y + 1.4, casterPos.z, impactPos.x, impactPos.y + 0.9, impactPos.z, eteruPal, 0.38, 0.38, 1.0, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.8, 0.78, 2.2, 14, isPlayer);
          break;
        case 'lightning-tempest':
          ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.9, 1.2, isPlayer);
          ev.spawnSpiralVortexCone(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.1, 10.5, 1.15, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 9.0, impactPos.z, impactPos.x, impactPos.y + 0.2, impactPos.z, eteruPal, 0.48, 0.42, 1.15, isPlayer);
          break;
        case 'meteor-fall':
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.65, 0.76, 6.0, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.0, radius), 0.72, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.8, radius * 1.0), 1.05, 1.2, 14, isPlayer);
          break;
        case 'meteor-comet':
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.85, 0.68, 11.5, isPlayer);
          ev.spawnBladeFurrows(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 10.0, 1.2, 0.75, false, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.1, 7.8, 0.98, isPlayer);
          break;
        case 'meteor-cataclysm':
          ev.spawnPortalGate(impactPos.x, impactPos.y + 11.5, impactPos.z, eteruPal, 4.4, 1.05, yaw, true, isPlayer);
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.35, 0.82, 8.5, isPlayer);
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(5.0, radius), 1.05, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, 4.0, 10.5, 1.25, isPlayer);
          break;
        case 'orb-direct':
          ev.spawnSolarOrb(impactPos.x, impactPos.y + 1.4, impactPos.z, eteruPal, 1.45, 0.58, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 9.0, 0.65, 0.48, false, isPlayer);
          break;
        case 'orb-lob':
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.1, 0.62, 5.5, isPlayer);
          ev.spawnMeteorStrike(impactPos.x + 2.2, impactPos.y, impactPos.z - 1.6, eteruPal, 1.0, 0.72, -5.0, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.4, radius * 0.92), 0.7, isPlayer);
          break;
        case 'orb-spiral':
          ev.spawnAstrolabeRings(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.8, 0.92, 5.0, isPlayer);
          ev.spawnSolarOrb(impactPos.x, impactPos.y + 1.6, impactPos.z, eteruPal, 1.8, 0.78, isPlayer);
          ev.spawnPortalGate(impactPos.x, impactPos.y + 1.2, impactPos.z, eteruPal, 2.8, 0.85, yaw, false, isPlayer);
          break;
        case 'orb-detonate':
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 3.8, 0.78, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, 3.6, 8.2, 1.0, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.0, radius * 1.05), 0.72, isPlayer);
          break;
        case 'orb-supernova':
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 5.4, 1.15, isPlayer);
          ev.spawnSolarOrb(impactPos.x, impactPos.y + 2.0, impactPos.z, eteruPal, 3.1, 1.05, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.75, 22, 0.95, 0, yaw, 0, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(6.0, radius * 1.15), 1.25, 1.6, 16, isPlayer);
          break;
        case 'orb-orchard':
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.25, 1.05, isPlayer);
          ev.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 0.85), 0.9, isPlayer);
          ev.spawnSolarOrb(impactPos.x, impactPos.y + 1.6, impactPos.z, eteruPal, 1.65, 0.72, isPlayer);
          break;
        case 'volley-crown':
          ev.spawnSwordRainHalo(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.4, radius * 0.75), 0.95, isPlayer);
          ev.spawnPortalGate(casterPos.x, casterPos.y + 4.4, casterPos.z, eteruPal, 3.1, 0.9, yaw, false, isPlayer);
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 4.4, 0.82, isPlayer);
          break;
        case 'volley-fan':
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 6.2, 0.85, isPlayer);
          ev.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.2, radius * 0.9), 0.85, isPlayer);
          break;
        case 'volley-rain':
          ev.spawnSwordRainHalo(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.88), 1.0, isPlayer);
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, true, 5.4, 0.88, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.6, radius * 0.96), 0.92, 1.4, 14, isPlayer);
          break;
        case 'bow-direct':
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 1.4, 0.56, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 1.0, casterPos.z, yaw, eteruPal, 2.8, 26, 0.4, 0, isPlayer);
          break;
        case 'bow-lob':
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, true, 3.0, 0.72, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 0.8, 16, 0.62, 0, yaw, 0, isPlayer);
          break;
        case 'bow-spiral':
          ev.spawnAstrolabeRings(casterPos.x, casterPos.y, casterPos.z, eteruPal, 2.4, 0.78, 5.2, isPlayer);
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 3.2, 0.7, isPlayer);
          break;
        case 'crossbow-direct':
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 1.2, 0.52, isPlayer);
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.25, 0.58, isPlayer);
          break;
        case 'crossbow-pierce':
          ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, 0.78, 19, 0.72, Math.PI / 2, yaw, 0, isPlayer);
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 1.6, 0.58, isPlayer);
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 1.7, 0.45, isPlayer);
          break;
        case 'crossbow-burst':
          ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, false, 3.6, 0.72, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, 4.2, 0.65, isPlayer);
          break;
      }
      if (!useLegacy) {
        return;
      }
    }

    // 2. Bespoke fast-shader choreography for ALL 7 Surface Reactions!
    if (ev && skill.eteruReactionKey) {
      switch (skill.eteruReactionKey) {
        case 'dissolve':
          ev.spawnPortalGate(impactPos.x, impactPos.y + 1.1, impactPos.z, eteruPal, Math.max(2.6, radius * 0.58), 1.0, yaw, false, isPlayer);
          ev.spawnAstrolabeRings(casterPos.x, casterPos.y, casterPos.z, eteruPal, 2.4, 0.85, 5.2, isPlayer);
          break;
        case 'conduct':
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.4, radius * 0.95), 0.72, isPlayer);
          ev.spawnArcLightning(casterPos.x, casterPos.y + 1.4, casterPos.z, impactPos.x, impactPos.y + 0.6, impactPos.z, eteruPal, 0.46, 0.42, 1.15, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 0.7, impactPos.z, impactPos.x + 2.8, impactPos.y + 0.3, impactPos.z - 2.4, eteruPal, 0.36, 0.4, 1.05, isPlayer);
          break;
        case 'freeze':
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.9, radius * 0.38), 1.0, isPlayer);
          ev.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.9), 0.95, isPlayer);
          break;
        case 'cuts':
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(2.1, radius * 0.52), 0.55, isPlayer);
          ev.spawnBladeFurrows(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 10.5, 1.0, 0.65, true, isPlayer);
          break;
        case 'shore':
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.5, radius * 0.3), 0.72, 7.5, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(5.0, radius), 0.78, isPlayer);
          break;
        case 'drain':
          ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, 0.9, Math.max(10, casterPos.distanceTo(impactPos)), 0.72, Math.PI / 2, yaw, 0, isPlayer);
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 3.6, 0.85, isPlayer);
          break;
        case 'bloom':
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.2, radius * 0.95), 1.15, 1.4, 16, isPlayer);
          ev.spawnSwordRainHalo(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.2, radius * 0.75), 0.92, isPlayer);
          break;
      }
      if (!useLegacy) return;
    }

    // 3. Bespoke fast-shader choreography for ALL 59 Blocks & 200 Block Parts!
    if (ev && (skill.eteruKind === 'block' || skill.eteruKind === 'part') && skill.eteruBlockId) {
      const bid = skill.eteruBlockId;
      if (bid === 'blk-chrono-astrolabe' || bid === 'blk-orbital-helix' || bid === 'blk-aether-loom' || bid === 'blk-aurora-weave') {
        ev.spawnAstrolabeRings(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.0, radius * 0.78), 1.05, 4.4, isPlayer);
        ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.95), 1.05, 1.5, 16, isPlayer);
      } else if (bid === 'blk-solar-lensing' || bid === 'blk-nova-burst' || bid === 'blk-sun-orb' || bid === 'blk-aura-halo') {
        ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(4.0, radius * 0.85), 0.95, isPlayer);
        ev.spawnSolarOrb(impactPos.x, impactPos.y + 1.5, impactPos.z, eteruPal, Math.max(1.9, radius * 0.42), 0.85, isPlayer);
      } else if (bid === 'blk-zoltraak-barrage' || bid === 'blk-homing-ribbons') {
        ev.spawnSwordRainHalo(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.4, radius * 0.82), 0.95, isPlayer);
        ev.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, true, 4.2, 0.78, isPlayer);
      } else if (bid === 'blk-twin-vortex' || bid === 'blk-vortex-singularity' || bid === 'blk-water-serpent' || bid === 'blk-inferno-plume') {
        ev.spawnSpiralVortexCone(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.62), Math.max(8.0, radius * 1.4), 1.08, isPlayer);
        ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.4, radius * 0.52), 7.2, 1.0, isPlayer);
      } else if (bid === 'blk-ribbon-slash' || bid === 'blk-crescent-wave' || bid === 'blk-wind-crescent' || bid === 'blk-force-clash') {
        ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(2.0, radius * 0.48), 0.52, isPlayer);
        ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.8, casterPos.z, yaw, eteruPal, Math.max(3.8, radius * 0.85), 21, 0.48, -0.25, isPlayer);
        ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 11.0, 1.0, 0.66, true, isPlayer);
      } else if (bid === 'blk-shockwave-ring' || bid === 'blk-ground-wave' || bid === 'blk-crater-burst') {
        ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.8, radius * 1.02), 0.72, isPlayer);
        ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.4, radius * 0.55), 6.5, 0.9, isPlayer);
      } else if (bid === 'blk-hex-barrier' || bid === 'blk-ward-glass' || bid === 'blk-rune-shell') {
        ev.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.95), 0.95, isPlayer);
        ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.95), 1.0, 1.3, 14, isPlayer);
      } else if (bid === 'blk-angelic-strike') {
        ev.spawnAngelicWings(casterPos.x, casterPos.y + 0.4, casterPos.z, yaw, eteruPal, 1.85, 1.2, isPlayer);
        ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.35, 19, 0.88, 0, yaw, 0, isPlayer);
      } else if (bid === 'blk-arc-lightning' || bid === 'blk-spark-burst' || bid === 'blk-impact-burst') {
        ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.7, 1.0, isPlayer);
        ev.spawnArcLightning(casterPos.x, casterPos.y + 1.4, casterPos.z, impactPos.x, impactPos.y + 0.9, impactPos.z, eteruPal, 0.46, 0.4, 1.1, isPlayer);
      } else if (bid === 'blk-beam-tube' || bid === 'blk-force-beam') {
        ev.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, 1.1, Math.max(12, casterPos.distanceTo(impactPos)), 0.72, Math.PI / 2, yaw, 0, isPlayer);
        ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, 3.6, 0.78, isPlayer);
      } else if (bid === 'blk-comet-volley' || bid === 'blk-fire-stream') {
        ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.65, 0.72, 8.5, isPlayer);
        ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.4, radius * 0.95), 0.7, isPlayer);
      } else if (bid === 'blk-ice-ribbons' || bid === 'blk-crystal-vein') {
        ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.85, radius * 0.35), 0.95, isPlayer);
        ev.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius * 0.85), 0.9, isPlayer);
      } else if (bid === 'blk-portal-gate' || bid === 'blk-event-horizon' || bid === 'blk-butterfly-flower') {
        ev.spawnPortalGate(impactPos.x, impactPos.y + 1.0, impactPos.z, eteruPal, Math.max(2.9, radius * 0.6), 1.15, yaw, false, isPlayer);
        ev.spawnAstrolabeRings(impactPos.x, impactPos.y, impactPos.z, eteruPal, 2.6, 0.9, 3.8, isPlayer);
      } else {
        ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius * 0.95), 1.0, 1.5, 14, isPlayer);
        ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.2, radius * 0.92), 0.66, isPlayer);
      }
      if (!useLegacy) return;
    }

    // 4. Deterministic Multi-Silhouette Variation for ALL 561 Minis & 5,064 Presets!
    if (ev && (skill.eteruKind === 'preset' || skill.eteruKind === 'mini')) {
      const seed = (skill.eteruPresetId ?? skill.slot * 17) & 7;
      switch (seed) {
        case 0:
          ev.spawnSolarLensingNova(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(3.8, radius * 0.82), 0.88, isPlayer);
          ev.spawnShockwaveDisk(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.5, radius), 0.68, isPlayer);
          break;
        case 1:
          ev.spawnAstrolabeRings(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.9, radius * 0.72), 0.98, 4.5, isPlayer);
          ev.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.1, 16, 0.72, 0, yaw, 0, isPlayer);
          break;
        case 2:
          ev.spawnSlashXMark(impactPos.x, impactPos.y, impactPos.z, yaw, eteruPal, Math.max(2.0, radius * 0.48), 0.52, isPlayer);
          ev.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, 11.5, 1.05, 0.68, true, isPlayer);
          break;
        case 3:
          ev.spawnSpiralVortexCone(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.62), 8.6, 0.98, isPlayer);
          ev.spawnWindCrescent(casterPos.x, casterPos.y + 0.9, casterPos.z, yaw, eteruPal, 3.8, 22, 0.46, 0.25, isPlayer);
          break;
        case 4:
          ev.spawnSwordRainHalo(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.2, radius * 0.78), 0.92, isPlayer);
          ev.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 0.95), 0.95, 1.5, 14, isPlayer);
          break;
        case 5:
          ev.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.5, radius * 0.28), 0.72, 7.5, isPlayer);
          ev.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.56), 7.2, 0.96, isPlayer);
          break;
        case 6:
          ev.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.75, 1.05, isPlayer);
          ev.spawnArcLightning(impactPos.x, impactPos.y + 8.5, impactPos.z, impactPos.x, impactPos.y + 0.2, impactPos.z, eteruPal, 0.48, 0.42, 1.15, isPlayer);
          ev.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, 1.75, 0.82, isPlayer);
          break;
        default:
          ev.spawnPortalGate(impactPos.x, impactPos.y + 0.9, impactPos.z, eteruPal, Math.max(2.8, radius * 0.6), 1.05, yaw, false, isPlayer);
          ev.spawnSolarOrb(impactPos.x, impactPos.y + 1.5, impactPos.z, eteruPal, Math.max(1.8, radius * 0.42), 0.82, isPlayer);
          break;
      }
      if (!useLegacy) return;
    }

    switch (vfx.pattern) {
      case 'pierce_thrust': {
        if (useLegacy || isPlayer) {
          this.spawnPlasmaBeam(
            casterPos.x,
            casterPos.y + 1.25,
            casterPos.z,
            impactPos.x + Math.sin(yaw) * 2.5,
            impactPos.y + 1.25,
            impactPos.z + Math.cos(yaw) * 2.5,
            edgeCol,
            0.95,
            0.32,
          );
        }
        ev?.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, Math.max(7.5, radius * 1.8), 0.75, 0.56, false);
        ev?.spawnWindCrescent(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, Math.max(2.6, radius * 0.72), 22, 0.36, 0.1);
        if (skill.element === 'lightning' || skill.element === 'cosmic' || skill.element === 'void') {
          ev?.spawnArcLightning(casterPos.x, casterPos.y + 1.25, casterPos.z, impactPos.x, impactPos.y + 1.25, impactPos.z, eteruPal, 0.36, 0.3, 0.75);
        }
        lv?.spawnSlashArc(casterPos.x, casterPos.y, casterPos.z, yaw, 0, coreCol, 1.1, 3.6, 22, 0.34);
        lv?.spawnShockwave(impactPos.x, impactPos.y, impactPos.z, edgeCol, 0.35, radius * 1.1, 0.36);
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.1, impactPos.z, coreCol, pCount, 8.5, 1.0);
        break;
      }

      case 'crescent_slash': {
        ev?.spawnBladeFurrows(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, Math.max(9.5, radius * 1.9), 0.95, 0.62, secondary);
        ev?.spawnWindCrescent(casterPos.x, casterPos.y, casterPos.z, yaw, eteruPal, Math.max(3.6, radius * 0.92), 19, 0.48, -0.28);
        if (secondary) {
          ev?.spawnWindCrescent(casterPos.x, casterPos.y + 0.35, casterPos.z, yaw, eteruPal, Math.max(3.0, radius * 0.78), 21, 0.42, 0.34);
        }
        lv?.spawnSlashArc(casterPos.x, casterPos.y, casterPos.z, yaw, -0.35, edgeCol, 1.4, Math.max(4.0, radius * 1.2), 18, 0.42);
        if (secondary) {
          lv?.spawnSlashArc(casterPos.x, casterPos.y + 0.3, casterPos.z, yaw, 0.48, coreCol, 1.2, Math.max(3.6, radius), 20, 0.36);
        }
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.1, impactPos.z, accCol, pCount, 7.5, 0.95);
        lv?.spawnShockwave(impactPos.x, impactPos.y, impactPos.z, edgeCol, 0.4, radius * 1.1, 0.38);
        break;
      }

      case 'plasma_beam': {
        ev?.spawnSkyBeam(casterPos.x, casterPos.y + 1.3, casterPos.z, eteruPal, Math.max(0.85, radius * 0.16), Math.max(12, casterPos.distanceTo(impactPos)), 0.66, Math.PI / 2, yaw, 0);
        if (useLegacy) {
          this.spawnPlasmaBeam(
            casterPos.x,
            casterPos.y + 1.35,
            casterPos.z,
            impactPos.x,
            impactPos.y + 1.25,
            impactPos.z,
            edgeCol,
            Math.max(1.2, radius * 0.25),
            0.48,
          );
          this.spawnEnergyCore(impactPos.x, impactPos.y, impactPos.z, coreCol, edgeCol, radius * 0.55, 0.52);
        }
        ev?.spawnSolarOrb(impactPos.x, impactPos.y + 1.25, impactPos.z, eteruPal, Math.max(1.8, radius * 0.45), 0.56);
        if (secondary) {
          ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.0, radius * 0.45), 5.2, 1.0);
        }
        lv?.spawnShockwave(impactPos.x, impactPos.y, impactPos.z, edgeCol, 0.4, radius * 1.15, 0.42);
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.2, impactPos.z, coreCol, pCount, 9.0, 1.1);
        break;
      }

      case 'lightning_spear': {
        ev?.spawnStormCloud(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.35, radius * 0.26), 1.05);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.2, radius * 1.05), 1.05, 2.0, 12);
        ev?.spawnArcLightning(impactPos.x + 1.2, impactPos.y + 14, impactPos.z - 0.8, impactPos.x, impactPos.y, impactPos.z, eteruPal, 0.52, 0.42, 1.25);
        ev?.spawnArcLightning(impactPos.x - 2.0, impactPos.y + 12, impactPos.z + 1.4, impactPos.x + 0.8, impactPos.y, impactPos.z - 0.5, eteruPal, 0.42, 0.36, 1.1);
        if (secondary) {
          ev?.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.3, radius * 0.28), 0.78);
          if (useLegacy) this.spawnOrbitalArcs(impactPos.x, impactPos.y, impactPos.z, edgeCol, coreCol, radius * 0.55, 0.72, 9.5);
        }
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 1.1, 0.95);
        lv?.spawnLightningBolt(impactPos.x, impactPos.y, impactPos.z, edgeCol);
        lv?.spawnLightningBolt(impactPos.x + 1.2, impactPos.y, impactPos.z - 0.9, coreCol);
        lv?.spawnChiExplosion(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius);
        break;
      }

      case 'meteor_drop': {
        ev?.spawnMeteorStrike(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.4, radius * 0.26), 0.76, 8.0);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 1.15), 1.35, 1.1, 14);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.8, radius * 0.65), Math.max(6.8, radius * 1.25), 1.35);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 1.2, 1.2);
        if (useLegacy) {
          const count = Math.min(6, Math.max(3, Math.round(radius * 0.55)));
          for (let i = 0; i < count; i++) {
            const ox = i === 0 ? 0 : (Math.random() - 0.5) * radius * 1.2;
            const oz = i === 0 ? 0 : (Math.random() - 0.5) * radius * 1.2;
            this.vfx.spawnMeteor(impactPos.x + ox, impactPos.y, impactPos.z + oz, edgeCol, false);
          }
        }
        this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.92, true);
        lv?.spawnDebrisDust(impactPos.x, impactPos.y, impactPos.z, radius * 0.75, this.budget.scaledCount(12));
        lv?.spawnChiExplosion(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius);
        break;
      }

      case 'fire_tornado':
      case 'ice_storm': {
        if (vfx.pattern === 'ice_storm') {
          ev?.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.8, radius * 0.34), 1.0);
        }
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius * 0.95), 1.4, 2.2, 12);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.58), Math.max(8.0, radius * 1.55), 1.35);
        if (secondary) {
          ev?.spawnWindCrescent(impactPos.x, impactPos.y + 0.6, impactPos.z, yaw, eteruPal, Math.max(2.8, radius * 0.68), 10, 0.7, 0.2);
          ev?.spawnWindCrescent(impactPos.x, impactPos.y + 1.4, impactPos.z, yaw + Math.PI, eteruPal, Math.max(2.5, radius * 0.6), 10, 0.7, -0.2);
          lv?.spawnElementalPillar(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 0.28, 15, 0.95);
        }
        lv?.spawnVortex(impactPos.x, impactPos.y, impactPos.z, edgeCol, Math.max(3.4, radius * 0.65), 12.5, 1.35);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, accCol, radius, 1.2);
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.5, impactPos.z, coreCol, pCount, 8.5, 1.15, -3);
        break;
      }

      case 'dragon_breath': {
        ev?.spawnPhoenixBird(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.25, radius * 0.22), 0.95);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.5, radius * 1.05), 1.25, 1.4, 14);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.58), 7.5, 1.25);
        lv?.spawnSkyDragon(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, edgeCol, false);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, accCol, radius * 1.1, 1.15);
        this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.78, skill.element === 'fire');
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.2, impactPos.z, coreCol, pCount, 9.0, 1.15);
        break;
      }

      case 'phoenix_rebirth': {
        ev?.spawnPhoenixBird(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.55, radius * 0.25), 1.05);
        ev?.spawnAngelicWings(casterPos.x, casterPos.y + 0.5, casterPos.z, yaw, eteruPal, 1.5, 1.05);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 1.05), 1.35, 1.6, 16);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.0, radius * 0.5), 8.2, 1.15);
        lv?.spawnSkyDragon(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, edgeCol, true);
        lv?.spawnElementalPillar(impactPos.x, impactPos.y, impactPos.z, edgeCol, 1.8, 16, 1.0);
        lv?.spawnEnergyDome(impactPos.x, impactPos.y, impactPos.z, accCol, radius * 0.9, 0.68);
        break;
      }

      case 'black_hole_devour': {
        ev?.spawnPortalGate(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.0, radius * 0.62), 1.45, yaw, true);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 0.95), 1.4, -1.8, 16);
        if (secondary) {
          ev?.spawnArcLightning(impactPos.x - 3.5, impactPos.y + 6, impactPos.z + 2.5, impactPos.x, impactPos.y + 1.0, impactPos.z, eteruPal, 0.36, 0.55, 1.0);
        }
        if (useLegacy) {
          this.spawnEnergyCore(impactPos.x, impactPos.y + 0.5, impactPos.z, coreCol, edgeCol, radius * 0.45, 1.25, true);
        }
        lv?.spawnVortex(impactPos.x, impactPos.y, impactPos.z, accCol, radius * 0.75, 11, 1.3);
        lv?.spawnTimeFreezeDome(impactPos.x, impactPos.y, impactPos.z, radius * 0.9);
        this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.85, false);
        break;
      }

      case 'cosmic_explosion': {
        ev?.spawnSkyBeam(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.5, radius * 0.22), 20, 0.92, 0, yaw);
        ev?.spawnSolarOrb(impactPos.x, impactPos.y + 1.4, impactPos.z, eteruPal, Math.max(2.6, radius * 0.58), 1.05);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.8, radius * 0.62), Math.max(7.2, radius * 1.3), 1.35);
        if (isHydroElement) {
          ev?.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 1.08), 0.9);
        } else {
          ev?.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 1.08), 0.88);
        }
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(4.0, radius * 1.05), 1.3, 1.5, 16);
        if (useLegacy) {
          this.spawnEnergyCore(impactPos.x, impactPos.y + 0.6, impactPos.z, coreCol, edgeCol, radius * 0.68, 1.1, false);
        }
        lv?.spawnEnergyDome(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 1.12, 0.78);
        if (secondary && useLegacy) {
          this.spawnOrbitalArcs(impactPos.x, impactPos.y, impactPos.z, accCol, coreCol, radius * 0.72, 1.15, 7.5);
          lv?.spawnSpiralStreams(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, edgeCol, accCol, 2.2, 1.6);
        }
        lv?.spawnChiExplosion(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius);
        this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.95, false);
        break;
      }

      case 'sword_rain': {
        ev?.spawnPortalGate(impactPos.x, impactPos.y + 10.5, impactPos.z, eteruPal, Math.max(3.2, radius * 0.55), 0.95, yaw, true);
        ev?.spawnProjectileVolley(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, eteruPal, true, Math.max(4.0, radius * 0.82), 0.82);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 1.05), 1.25, 1.4, 16);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 1.1, 1.25);
        lv?.spawnOrbitingSwordVolley(impactPos.x, impactPos.y, impactPos.z, edgeCol, Math.min(8, Math.max(4, Math.round(radius * 0.75))), Math.max(2.8, radius * 0.62));
        this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.85, false);
        break;
      }

      case 'energy_dome': {
        if (isHydroElement) {
          ev?.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius), 1.05);
        } else {
          ev?.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius), 1.0);
        }
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius * 0.96), 1.15, 1.1, 12);
        lv?.spawnEnergyDome(impactPos.x, impactPos.y, impactPos.z, edgeCol, Math.max(3.5, radius), 0.75);
        if (secondary && useLegacy) {
          this.spawnOrbitalArcs(impactPos.x, impactPos.y, impactPos.z, coreCol, edgeCol, radius * 0.65, 0.9, 6.2);
        }
        lv?.spawnShockwave(impactPos.x, impactPos.y, impactPos.z, coreCol, 0.5, radius * 1.2, 0.5);
        break;
      }

      case 'orbital_arcs': {
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.4, radius * 0.95), 1.2, 2.0, 14);
        ev?.spawnArcLightning(casterPos.x, casterPos.y + 1.3, casterPos.z, impactPos.x, impactPos.y + 1.2, impactPos.z, eteruPal, 0.4, 0.45, 0.95);
        ev?.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.3, radius * 0.25), 0.76);
        if (useLegacy) {
          this.spawnOrbitalArcs(impactPos.x, impactPos.y, impactPos.z, edgeCol, accCol, Math.max(2.6, radius * 0.65), 1.15, 8.2);
        }
        lv?.spawnSpiralStreams(casterPos.x, casterPos.y, casterPos.z, impactPos.x, impactPos.y, impactPos.z, edgeCol, accCol, 1.8, 1.35);
        lv?.spawnOrbitingSwordVolley(impactPos.x, impactPos.y, impactPos.z, edgeCol, 5, Math.max(2.4, radius * 0.52));
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius, 1.0);
        lv?.spawnChiExplosion(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 0.85);
        break;
      }

      case 'time_crystal': {
        ev?.spawnCrystalBurst(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(1.75, radius * 0.34), 1.05);
        ev?.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius), 1.15);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.8, radius * 1.02), 1.45, 0.75, 16);
        lv?.spawnTimeFreezeDome(impactPos.x, impactPos.y, impactPos.z, radius);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius, 1.35);
        if (secondary && useLegacy) {
          this.spawnOrbitalArcs(impactPos.x, impactPos.y, impactPos.z, coreCol, edgeCol, radius * 0.5, 1.2, 3.2);
        }
        break;
      }

      case 'void_rift': {
        ev?.spawnPortalGate(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.8, radius * 0.58), 1.25, yaw, false);
        ev?.spawnArcLightning(impactPos.x - 1.5, impactPos.y + 4.5, impactPos.z, impactPos.x + 1.5, impactPos.y + 0.5, impactPos.z, eteruPal, 0.36, 0.42, 1.05);
        lv?.spawnVortex(impactPos.x, impactPos.y, impactPos.z, edgeCol, Math.max(2.0, radius * 0.45), 9, 0.85);
        lv?.spawnShockwave(impactPos.x, impactPos.y, impactPos.z, accCol, 0.4, radius * 1.1, 0.45);
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.0, impactPos.z, edgeCol, pCount, 7.2, 1.0);
        break;
      }

      case 'avatar_transform':
      case 'qi_meridian': {
        ev?.spawnRunicRing(casterPos.x, casterPos.y, casterPos.z, eteruPal, Math.max(3.8, radius * 0.95), 1.4, 1.5, 16);
        ev?.spawnSolarOrb(casterPos.x, casterPos.y + 1.5, casterPos.z, eteruPal, 2.2, 0.95);
        if (isHydroElement) {
          ev?.spawnWaterBarrier(casterPos.x, casterPos.y, casterPos.z, eteruPal, Math.max(3.8, radius * 0.95), 0.95);
        } else {
          ev?.spawnHexBarrier(casterPos.x, casterPos.y, casterPos.z, eteruPal, Math.max(3.8, radius * 0.95), 0.95);
        }
        if (useLegacy) {
          this.spawnEnergyCore(casterPos.x, casterPos.y + 0.3, casterPos.z, coreCol, edgeCol, 2.4, 0.95);
        }
        lv?.spawnElementalPillar(casterPos.x, casterPos.y, casterPos.z, edgeCol, 2.2, 18, 1.05);
        lv?.spawnEnergyDome(casterPos.x, casterPos.y, casterPos.z, edgeCol, radius * 0.95, 0.72);
        if (secondary && useLegacy) {
          this.spawnOrbitalArcs(casterPos.x, casterPos.y, casterPos.z, edgeCol, accCol, 3.2, 1.35, 7.5);
        }
        this.vfx.spawnGroundCrack(casterPos.x, casterPos.y, casterPos.z, radius * 0.8, skill.element === 'fire');
        break;
      }

      case 'spirit_summon': {
        ev?.spawnPortalGate(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.6, radius * 0.55), 1.35, yaw, false);
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.6, radius * 1.05), 1.25, 1.3, 14);
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius * 1.05, 1.15);
        lv?.spawnElementalPillar(impactPos.x, impactPos.y, impactPos.z, edgeCol, 1.4, 13, 0.85);
        lv?.spawnBurst(impactPos.x, impactPos.y + 1.2, impactPos.z, coreCol, pCount, 6.8, 1.0);
        break;
      }

      default: {
        // shockwave_nova & fallback
        ev?.spawnRunicRing(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.2, radius * 0.98), 1.05, 1.35, 12);
        ev?.spawnVolumePlume(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(2.2, radius * 0.52), Math.max(5.5, radius * 1.1), 1.2);
        if (isHydroElement) {
          ev?.spawnWaterBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.4, radius * 0.95), 0.78);
        } else {
          ev?.spawnHexBarrier(impactPos.x, impactPos.y, impactPos.z, eteruPal, Math.max(3.4, radius * 0.95), 0.78);
        }
        lv?.spawnMagicCircle(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius, 1.0);
        lv?.spawnChiExplosion(impactPos.x, impactPos.y, impactPos.z, edgeCol, radius);
        if (vfx.hasGroundCrack) {
          this.vfx.spawnGroundCrack(impactPos.x, impactPos.y, impactPos.z, radius * 0.82, skill.element === 'fire' || skill.element === 'earth');
        }
        if (vfx.hasDebris) {
          lv?.spawnDebrisDust(impactPos.x, impactPos.y, impactPos.z, radius * 0.65, this.budget.scaledCount(10));
        }
        break;
      }
    }
  }

  public update(dt: number, elapsed: number, camPos?: THREE.Vector3, frustum?: THREE.Frustum) {
    if (camPos) {
      this._camPos.copy(camPos);
      this._hasCamPos = true;
    }
    const vfxScale = getVfxIntensity();
    this.eteru.update(dt, elapsed, frustum);
    this.eteruWarehouse.update(dt);

    // 1. Update Energy Core & Singularity shaders (with camera-frustum visibility culling)
    for (let i = 0; i < MAX_ENERGY_CORES; i++) {
      const c = this.cores[i];
      if (!c.active) continue;
      c.life += dt;
      const t = c.life / c.maxLife;
      if (t >= 1) {
        c.active = false;
        c.mesh.visible = false;
      } else {
        if (frustum) {
          this._cullSphere.set(c.mesh.position, Math.max(2, c.maxRadius * 1.45));
          if (!frustum.intersectsSphere(this._cullSphere)) {
            c.mesh.visible = false;
            continue;
          }
        }
        c.mesh.visible = true;
        c.uniforms.uTime.value = elapsed;
        c.uniforms.uProgress.value = t;
        const grow = t < 0.45 ? t / 0.45 : 1 + (t - 0.45) * 0.35;
        c.mesh.scale.setScalar(Math.max(0.2, c.maxRadius * grow));
      }
    }

    // 2. Update 3D Gyroscopic Orbital Energy Arcs
    for (let i = 0; i < MAX_ORBITAL_ARCS; i++) {
      const o = this.orbitals[i];
      if (!o.active) continue;
      o.life += dt;
      const t = o.life / o.maxLife;
      if (t >= 1) {
        o.active = false;
        o.group.visible = false;
      } else {
        if (frustum) {
          this._cullSphere.set(o.group.position, Math.max(2.5, o.radius * 1.55));
          if (!frustum.intersectsSphere(this._cullSphere)) {
            o.group.visible = false;
            continue;
          }
        }
        o.group.visible = true;
        o.group.rotation.y += dt * o.spinSpeed * 1.25;
        o.group.rotation.x += dt * o.spinSpeed * 0.55;
        o.group.rotation.z += dt * o.spinSpeed * 0.35;
        for (let r = 0; r < o.rings.length; r++) {
          o.rings[r].rotation.z += dt * (r % 2 === 0 ? 5.6 : -6.8);
          o.mats[r].opacity = (1 - Math.max(0, (t - 0.55) / 0.45)) * ENGINE_TUNING_100.vfxHdr.orbitalOpacity * vfxScale;
        }
        const sc = THREE.MathUtils.lerp(o.radius * 0.45, o.radius, Math.min(1, t * 2.8));
        o.group.scale.setScalar(sc);
      }
    }

    // 3. Update Volumetric Plasma Beams
    for (let i = 0; i < MAX_PLASMA_BEAMS; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      b.life += dt;
      const t = b.life / b.maxLife;
      if (t >= 1) {
        b.active = false;
        b.group.visible = false;
      } else {
        if (frustum) {
          this._cullSphere.set(b.group.position, Math.max(4, b.group.scale.y * 0.6 + b.width));
          if (!frustum.intersectsSphere(this._cullSphere)) {
            b.group.visible = false;
            continue;
          }
        }
        b.group.visible = true;
        b.uniforms.uTime.value = elapsed;
        b.uniforms.uProgress.value = t;
        b.coreMat.opacity = (1 - t) * ENGINE_TUNING_100.vfxHdr.plasmaBeamCoreOpacity * vfxScale;
      }
    }

    // 4. Advance 9-Stage Ultimate Timelines
    for (let i = 0; i < MAX_SEQUENCES; i++) {
      const seq = this.sequences[i];
      if (!seq.active) continue;
      seq.elapsed += dt;
      const p = Math.min(1, seq.elapsed / seq.duration);
      const { skill, casterPos, targetPos, scale } = seq;
      const { vfx, combat } = skill;
      const rad = combat.hitboxRadius * scale;
      const ty = this.terrain.getHeightAt(targetPos.x, targetPos.z);

      // Stage progression milestones (1..9) respecting EteruVfxMode (default: pure Eteru replacement)
      const ultMode = getEteruVfxMode();
      const ultEteru = ultMode !== 'classic' ? this.eteru : null;
      const ultLegacy = ultMode !== 'eteru_replace' ? this.vfx : null;
      const ultPal = this.eteru.getPalette(skill.element);
      if (seq.currentStage < 2 && p >= 0.14) {
        seq.currentStage = 2; // CHARGING
        ultEteru?.spawnRunicRing(targetPos.x, ty, targetPos.z, ultPal, Math.max(4.2, rad * 1.05), seq.duration * 0.82, 1.65, 16);
        ultLegacy?.spawnChargeInward(casterPos.x, casterPos.y, casterPos.z, vfx.coreColorHex, this.budget.scaledCount(26), 3.4);
        seq.onStageEvent?.(2, skill, targetPos);
        this.stageAudioCb?.(2, skill, casterPos);
      }
      if (seq.currentStage < 3 && p >= 0.28) {
        seq.currentStage = 3; // FORMATION
        if (vfx.shaderType === 'black_hole' || skill.element === 'void') {
          ultEteru?.spawnPortalGate(targetPos.x, ty, targetPos.z, ultPal, Math.max(3.2, rad * 0.55), seq.duration * 0.62, seq.yaw, true);
        } else {
          ultEteru?.spawnSolarOrb(targetPos.x, ty + 2.4, targetPos.z, ultPal, Math.max(2.6, rad * 0.42), seq.duration * 0.6);
        }
        if (ultLegacy) {
          this.spawnEnergyCore(
            targetPos.x,
            ty + 1.8,
            targetPos.z,
            vfx.coreColorHex,
            vfx.edgeColorHex,
            rad * 0.42,
            seq.duration * 0.55,
            vfx.shaderType === 'black_hole',
          );
          if (this.budget.allowSecondaryLayers()) {
            this.spawnOrbitalArcs(targetPos.x, ty, targetPos.z, vfx.edgeColorHex, vfx.accentColorHex, rad * 0.58, seq.duration * 0.6, 8.0);
          }
        }
        seq.onStageEvent?.(3, skill, targetPos);
      }
      if (seq.currentStage < 4 && p >= 0.42) {
        seq.currentStage = 4; // RELEASE
        ultEteru?.spawnArcLightning(casterPos.x, casterPos.y + 1.4, casterPos.z, targetPos.x, ty + 1.8, targetPos.z, ultPal, 0.58, 0.52, 1.15);
        ultEteru?.spawnWindCrescent(casterPos.x, casterPos.y + 0.5, casterPos.z, seq.yaw, ultPal, Math.max(3.6, rad * 0.72), 20, 0.5, 0.15);
        this.spawnPlasmaBeam(
          casterPos.x,
          casterPos.y + 1.4,
          casterPos.z,
          targetPos.x,
          ty + 1.8,
          targetPos.z,
          vfx.edgeColorHex,
          1.75,
          0.45,
        );
        seq.onStageEvent?.(4, skill, targetPos);
        this.stageAudioCb?.(4, skill, targetPos);
      }
      if (seq.currentStage < 5 && p >= 0.54) {
        seq.currentStage = 5; // IMPACT
        ultEteru?.spawnArcLightning(targetPos.x, ty + 24, targetPos.z, targetPos.x, ty, targetPos.z, ultPal, 0.68, 0.45, 1.4);
        ultLegacy?.spawnBurst(targetPos.x, ty + 1.5, targetPos.z, vfx.coreColorHex, this.budget.scaledCount(36), 12.5, 1.35);
        seq.onStageEvent?.(5, skill, targetPos);
        this.stageAudioCb?.(5, skill, targetPos);
      }
      if (seq.currentStage < 6 && p >= 0.64) {
        seq.currentStage = 6; // EXPLOSION (Multi-layer)
        ultEteru?.spawnVolumePlume(targetPos.x, ty, targetPos.z, ultPal, Math.max(3.5, rad * 0.68), Math.max(9.0, rad * 1.4), 1.65);
        ultLegacy?.spawnElementalPillar(targetPos.x, ty, targetPos.z, vfx.edgeColorHex, 2.5, 22, 1.05);
        this.vfx.spawnGroundCrack(targetPos.x, ty, targetPos.z, rad * 0.96, skill.element === 'fire' || skill.element === 'earth');
        seq.onStageEvent?.(6, skill, targetPos);
        this.stageAudioCb?.(6, skill, targetPos);
      }
      if (seq.currentStage < 7 && p >= 0.74) {
        seq.currentStage = 7; // SHOCKWAVE
        if (skill.element === 'water' || skill.element === 'ice' || skill.element === 'holy' || skill.element === 'light') {
          ultEteru?.spawnWaterBarrier(targetPos.x, ty, targetPos.z, ultPal, rad * 1.15, 0.98);
        } else {
          ultEteru?.spawnHexBarrier(targetPos.x, ty, targetPos.z, ultPal, rad * 1.15, 0.95);
        }
        ultLegacy?.spawnEnergyDome(targetPos.x, ty, targetPos.z, vfx.edgeColorHex, rad * 1.18, 0.78);
        ultLegacy?.spawnShockwave(targetPos.x, ty, targetPos.z, vfx.coreColorHex, 0.6, rad * 1.35, 0.58);
        this.vfx.spawnEnvironmentShock(targetPos.x, ty, targetPos.z, rad, skill.element, this.terrain.isWaterAt(targetPos.x, targetPos.z));
        seq.onStageEvent?.(7, skill, targetPos);
        this.stageAudioCb?.(7, skill, targetPos);
      }
      if (seq.currentStage < 8 && p >= 0.86) {
        seq.currentStage = 8; // AFTERMATH
        ultLegacy?.spawnBurst(targetPos.x, ty + 0.8, targetPos.z, vfx.accentColorHex, this.budget.scaledCount(18), 5.5, 0.9, 2.2);
        seq.onStageEvent?.(8, skill, targetPos);
        this.stageAudioCb?.(8, skill, targetPos);
      }
      if (p >= 1.0) {
        seq.currentStage = 9; // RECOVERY
        seq.active = false;
        seq.onStageEvent?.(9, skill, targetPos);
      }
    }
  }

  public triggerWarehouseEffect(payload: {
    kind: 'preset' | 'mini' | 'block' | 'part' | 'attack' | 'reaction';
    id: string;
    presetId?: number;
    blockId?: string;
    partKey?: string;
    partKeys?: string[];
    pos: THREE.Vector3;
    yaw: number;
    element: SkillElement;
    scale?: number;
    useElementTint?: boolean;
  }) {
    const scale = payload.scale ?? 1.0;
    if (payload.kind === 'preset') {
      const pid = payload.presetId ?? Number(payload.id);
      if (Number.isFinite(pid)) {
        this.eteruWarehouse.spawnPresetAt(
          pid,
          payload.pos,
          payload.yaw,
          payload.element,
          scale,
          3.0,
          Boolean(payload.useElementTint),
        );
      }
    } else if (payload.kind === 'block') {
      this.eteruWarehouse.spawnBlockAt(payload.id, payload.pos, payload.yaw, payload.element, scale, 2.8);
    } else if (payload.kind === 'part' && payload.blockId && payload.partKey) {
      this.eteruWarehouse.spawnBlockAt(
        payload.blockId,
        payload.pos,
        payload.yaw,
        payload.element,
        scale,
        2.8,
        payload.partKey,
        payload.partKeys,
      );
    } else if (payload.kind === 'mini') {
      this.eteruWarehouse.spawnMiniAt(payload.id, payload.pos, payload.yaw, payload.element, scale);
    } else if (payload.kind === 'attack') {
      this.eteruWarehouse.spawnAttackAt(payload.id, payload.pos, payload.yaw, payload.element, scale);
    } else if (payload.kind === 'reaction') {
      this.eteruWarehouse.spawnReactionAt(
        payload.id as EteruReactionKey,
        payload.pos,
        payload.yaw,
        payload.element,
        scale,
      );
    }
  }

  public dispose() {
    this.vfx.setEteruLibrary(null);
    this.eteru.dispose();
    this.eteruWarehouse.dispose();
    this.geosToDispose.forEach((g) => g.dispose());
    this.matsToDispose.forEach((m) => m.dispose());
  }
}
