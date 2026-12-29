/**
 * EteruWarehouse — Lazy-Loaded Full Bridge for SunneV/Eteru-ThreeJS-VFX (Apache 2.0)
 *
 * Exposes ALL assets from https://sunnev.github.io/Eteru-ThreeJS-VFX/index.html:
 *   - 5,064 Full VFX Presets across 49 packs & 70 categories
 *   - 561 Minis (sub-effect recipes)
 *   - 59 Blocks (native procedural VFX blocks)
 *   - 200 Block Parts (individually isolatable render parts)
 *   - 39 Attacks (choreographed combat attack sequences)
 *   - 7 Surface Reactions (Disintegration, Charged Puddle, Frozen Wave, Perfect Parry,
 *                          Heart of the Asteroid, Mana Drain, Regrowth)
 *
 * ZERO static imports of the heavy Eteru runtime so game boot stays instant and lag-free!
 */
import * as THREE from 'three';
import eteruManifest from './eteruSkillManifest.json';
import type { SkillArchetypeVfxPattern, SkillElement } from './SkillCore';

export type EteruItemKind = 'preset' | 'mini' | 'block' | 'part' | 'attack' | 'reaction';
export type EteruLiveMode = 'fast' | 'hero_live';
export type EteruVfxMode = 'eteru_replace' | 'eteru_hybrid' | 'classic';

export interface EteruPresetItem {
  id: number;
  short: string;
  name: string;
  cat: number;
  category: string;
  pack: string;
  kind: string;
  duration: number;
  colors: string[];
  seed: number;
}

export interface EteruMiniItem {
  id: string;
  presetId: number;
  presetName: string;
  key: string;
  label: string;
  kind: string;
  pack: string;
  duration: number;
  colors: string[];
  params: Record<string, any>;
}

export interface EteruBlockItem {
  id: string;
  name: string;
  description: string;
  type: string;
  role: string;
  archetype: string;
  element: string;
  scale: string;
  playback: string;
  duration: number;
}

export interface EteruBlockPartItem {
  id: string;
  blockId: string;
  blockName: string;
  partKey: string;
  partKeys: string[];
  name: string;
  type: string;
  role: string;
  duration: number;
}

export interface EteruAttackItem {
  id: string;
  type: string;
  variant: string;
  family: string;
  school: string;
  title: string;
  summary: string;
  tags: string[];
  config: Record<string, any>;
}

export type EteruReactionKey =
  | 'dissolve'
  | 'conduct'
  | 'freeze'
  | 'cuts'
  | 'shore'
  | 'drain'
  | 'bloom';

export interface EteruReactionItem {
  key: EteruReactionKey;
  presetId: number;
  title: string;
  titleVi: string;
  trigger: string;
  summary: string;
  surfaceLabel: string;
}

export interface EteruSkillBinding {
  miniId?: string;
  miniLabel?: string;
  blockId: string;
  secondaryBlockId?: string;
  partId?: string;
  partKey?: string;
  attackId: string;
  reactionKey?: EteruReactionKey;
  presetId?: number;
  presetLabel?: string;
  overrideLabel?: string;
}

export interface EteruSkillBindingMeta {
  eteruKind?: 'attack' | 'block' | 'part' | 'reaction' | 'mini' | 'preset';
  eteruAttackId?: string;
  eteruBlockId?: string;
  eteruPartKey?: string;
  eteruReactionKey?: string;
  eteruPresetId?: number;
  eteruMiniId?: string;
}

export const ALL_39_ETERU_ATTACK_IDS: ReadonlyArray<string> = [
  'special-angelic', 'special-phoenix', 'slash-chain', 'slash-rise', 'slash-plunge', 'slash-drive',
  'wave-direct', 'wave-sway', 'wave-spiral', 'wave-furrows', 'beam-channel', 'beam-pulse',
  'beam-vortex', 'beam-pillar', 'beam-sweep', 'lightning-arc', 'lightning-chain', 'lightning-cloud',
  'lightning-thunder', 'lightning-urchin', 'lightning-tempest', 'meteor-fall', 'meteor-comet',
  'meteor-cataclysm', 'orb-direct', 'orb-lob', 'orb-spiral', 'orb-detonate', 'orb-supernova',
  'orb-orchard', 'volley-crown', 'volley-fan', 'volley-rain', 'bow-direct', 'bow-lob', 'bow-spiral',
  'crossbow-direct', 'crossbow-pierce', 'crossbow-burst',
];

const ALL_7_REACTION_KEYS: ReadonlyArray<EteruReactionKey> = [
  'dissolve', 'conduct', 'freeze', 'cuts', 'shore', 'drain', 'bloom',
];

type ManifestPresetRow = [number, string, string, string, string, string, number, string];
type ManifestBlockRow = [string, string, string, string, string, string, string, number];
type ManifestPartRow = [string, string, string, string, string, string, string, number];
type ManifestMiniRow = [string, number, string, string, string, string, string, number];

interface ManifestFullIndex {
  presetById: Map<number, ManifestPresetRow>;
  allPresetIds: number[];
  presetIdsByElement: Record<SkillElement, number[]>;
  allBlockIds: string[];
  blockById: Map<string, ManifestBlockRow>;
  allParts: ManifestPartRow[];
  partsByBlock: Map<string, ManifestPartRow[]>;
  allMinis: ManifestMiniRow[];
  miniById: Map<string, ManifestMiniRow>;
  minisByPreset: Map<number, ManifestMiniRow[]>;
}

let _manifestIdx: ManifestFullIndex | null = null;

function mapManifestElement(rawEl: string, textHint: string): SkillElement {
  const s = `${rawEl} ${textHint}`.toLowerCase();
  if (s.includes('fire') || s.includes('flame') || s.includes('pyre') || s.includes('ember') || s.includes('lava') || s.includes('kiln')) return 'fire';
  if (s.includes('ice') || s.includes('frost') || s.includes('snow') || s.includes('glacier') || s.includes('freeze')) return 'ice';
  if (s.includes('lightning') || s.includes('thunder') || s.includes('electric') || s.includes('volt') || s.includes('spark')) return 'lightning';
  if (s.includes('water') || s.includes('tide') || s.includes('ocean') || s.includes('wave') || s.includes('rain')) return 'water';
  if (s.includes('wind') || s.includes('gust') || s.includes('tempest') || s.includes('breath') || s.includes('gale')) return 'wind';
  if (s.includes('earth') || s.includes('rock') || s.includes('stone') || s.includes('sand') || s.includes('fracture')) return 'earth';
  if (s.includes('holy') || s.includes('sacred') || s.includes('angel') || s.includes('divine') || s.includes('aureole')) return 'holy';
  if (s.includes('light') || s.includes('solar') || s.includes('dawn') || s.includes('prism') || s.includes('celestia')) return 'light';
  if (s.includes('nature') || s.includes('leaf') || s.includes('grove') || s.includes('bloom') || s.includes('vine')) return 'nature';
  if (s.includes('shadow') || s.includes('dark') || s.includes('umbra') || s.includes('crypt')) return 'shadow';
  if (s.includes('void') || s.includes('rift') || s.includes('abyss') || s.includes('curse')) return 'void';
  if (s.includes('dragon') || s.includes('mythos') || s.includes('phoenix')) return 'dragon';
  if (s.includes('qi') || s.includes('spirit') || s.includes('ritual') || s.includes('soul')) return 'qi';
  if (s.includes('physical') || s.includes('iron') || s.includes('blade') || s.includes('sword') || s.includes('duel')) return 'physical';
  return 'cosmic';
}

function ensureManifestIndex(): ManifestFullIndex {
  if (_manifestIdx) return _manifestIdx;
  const presetRows = eteruManifest.presets as ManifestPresetRow[];
  const blockRows = eteruManifest.blocks as ManifestBlockRow[];
  const partRows = eteruManifest.parts as ManifestPartRow[];
  const miniRows = eteruManifest.minis as ManifestMiniRow[];

  const presetById = new Map<number, ManifestPresetRow>();
  const allPresetIds: number[] = new Array(presetRows.length);
  const presetIdsByElement: Record<SkillElement, number[]> = {
    fire: [], ice: [], lightning: [], water: [], wind: [], earth: [], holy: [],
    light: [], nature: [], shadow: [], void: [], cosmic: [], dragon: [], qi: [], physical: [],
  };

  for (let i = 0; i < presetRows.length; i++) {
    const row = presetRows[i];
    presetById.set(row[0], row);
    allPresetIds[i] = row[0];
    const el = mapManifestElement(row[5], `${row[3]} ${row[2]} ${row[1]} ${row[4]}`);
    presetIdsByElement[el].push(row[0]);
  }

  const allBlockIds: string[] = new Array(blockRows.length);
  const blockById = new Map<string, ManifestBlockRow>();
  for (let i = 0; i < blockRows.length; i++) {
    const row = blockRows[i];
    allBlockIds[i] = row[0];
    blockById.set(row[0], row);
  }

  const partsByBlock = new Map<string, ManifestPartRow[]>();
  for (let i = 0; i < partRows.length; i++) {
    const row = partRows[i];
    let list = partsByBlock.get(row[1]);
    if (!list) {
      list = [];
      partsByBlock.set(row[1], list);
    }
    list.push(row);
  }

  const miniById = new Map<string, ManifestMiniRow>();
  const minisByPreset = new Map<number, ManifestMiniRow[]>();
  for (let i = 0; i < miniRows.length; i++) {
    const row = miniRows[i];
    miniById.set(row[0], row);
    let list = minisByPreset.get(row[1]);
    if (!list) {
      list = [];
      minisByPreset.set(row[1], list);
    }
    list.push(row);
  }

  _manifestIdx = {
    presetById,
    allPresetIds,
    presetIdsByElement,
    allBlockIds,
    blockById,
    allParts: partRows,
    partsByBlock,
    allMinis: miniRows,
    miniById,
    minisByPreset,
  };
  return _manifestIdx;
}

export const ETERU_FULL_CONNECTED_COUNTS = {
  presets: (eteruManifest.presets as unknown[]).length,
  blocks: (eteruManifest.blocks as unknown[]).length,
  parts: (eteruManifest.parts as unknown[]).length,
  minis: (eteruManifest.minis as unknown[]).length,
  attacks: ALL_39_ETERU_ATTACK_IDS.length,
  reactions: ALL_7_REACTION_KEYS.length,
};

export interface EteruHandle {
  group: THREE.Group;
  update: (t: number, dt: number) => void;
  duration: number;
  dispose: () => void;
  kind: EteruItemKind;
  refId: string;
}

export const ETERU_SURFACE_REACTIONS: ReadonlyArray<EteruReactionItem> = [
  {
    key: 'dissolve',
    presetId: 977,
    title: 'Disintegration',
    titleVi: 'Phân Rã Dịch Chuyển',
    trigger: 'Teleport / Blink',
    summary: 'Cắt phân rã đồng bộ cơ thể, viền sáng và vũ khí khi dịch chuyển hoặc lướt biến ảnh.',
    surfaceLabel: 'Actor / Cloud',
  },
  {
    key: 'conduct',
    presetId: 518,
    title: 'Charged Puddle',
    titleVi: 'Vũng Nước Dẫn Điện',
    trigger: 'Lightning / Chain',
    summary: 'Dòng điện phụ lan dọc theo bề mặt ẩm ướt giữa các mục tiêu khi đánh trúng trực tiếp.',
    surfaceLabel: 'Island / Strip / Split / Dry',
  },
  {
    key: 'freeze',
    presetId: 476,
    title: 'Frozen Wave',
    titleVi: 'Sóng Băng Đóng Cứng',
    trigger: 'Blade wave / Ice skin',
    summary: 'Làn sóng đang chuyển động hóa băng cục bộ; trúng khiên lần hai sẽ tách mảnh băng.',
    surfaceLabel: 'Crest Contact',
  },
  {
    key: 'cuts',
    presetId: 317,
    title: 'Perfect Parry',
    titleVi: 'Đỡ Đòn Hoàn Hảo',
    trigger: 'Sword vs Shield / Ward',
    summary: 'Vết chém có hướng in trực tiếp lên khiên thép hoặc kính trước khi vỡ vụn.',
    surfaceLabel: 'Steel / Glass',
  },
  {
    key: 'shore',
    presetId: 4601,
    title: 'Heart of the Asteroid',
    titleVi: 'Thiên Thạch Chạm Mặt Nước',
    trigger: 'Meteor / Comet',
    summary: 'Thiên thạch lao xuống theo mực nước thay đổi từ đất khô đến ngập sâu tạo sóng trào.',
    surfaceLabel: 'Shoreline Waterline',
  },
  {
    key: 'drain',
    presetId: 678,
    title: 'Mana Drain',
    titleVi: 'Hút Linh Lực',
    trigger: 'Beam / Channel',
    summary: 'Gây sát thương sẽ rút xung năng lượng chạy ngược theo dải sáng về bàn tay thi triển.',
    surfaceLabel: 'Channel Return Ribbon',
  },
  {
    key: 'bloom',
    presetId: 577,
    title: 'Regrowth',
    titleVi: 'Sinh Trưởng Hồi Sinh',
    trigger: 'Sky volley / Rain',
    summary: 'Mỗi đòn trúng đích gieo hạt mầm nở hoa trên đồng cỏ; trượt làm gián đoạn rễ cây.',
    surfaceLabel: 'Meadow / Stone / Mixed',
  },
];

export const ETERU_ELEMENT_HEX_PALETTES: Record<SkillElement, [string, string, string]> = {
  fire: ['#6b1408', '#ff5a1f', '#ffe49e'],
  ice: ['#0b3a66', '#38bdf8', '#e0f7ff'],
  lightning: ['#262078', '#60a5fa', '#f4f8ff'],
  water: ['#08385c', '#0ea5e9', '#bae6fd'],
  wind: ['#0d4f4a', '#34d399', '#dcfce7'],
  earth: ['#452b12', '#d97706', '#fde68a'],
  holy: ['#6e4f0e', '#fbbf24', '#fffbe6'],
  light: ['#7c5c10', '#fde047', '#ffffff'],
  nature: ['#0f3d1e', '#22c55e', '#d9f99d'],
  shadow: ['#120821', '#6d28d9', '#d8b4fe'],
  void: ['#1e083b', '#9333ea', '#f0abfc'],
  cosmic: ['#131954', '#6366f1', '#e0e7ff'],
  dragon: ['#5c1118', '#f97316', '#fef08a'],
  qi: ['#0c4a6e', '#2dd4bf', '#e6fffb'],
  physical: ['#475569', '#94a3b8', '#f8fafc'],
};

const PATTERN_TO_BLOCKS: Record<SkillArchetypeVfxPattern, [string, string]> = {
  pierce_thrust: ['blk-ribbon-slash', 'blk-impact-flash'],
  crescent_slash: ['blk-crescent-wave', 'blk-wind-crescent'],
  plasma_beam: ['blk-beam-tube', 'blk-force-beam'],
  lightning_spear: ['blk-arc-lightning', 'blk-impact-burst'],
  meteor_drop: ['blk-comet-volley', 'blk-crater-burst'],
  fire_tornado: ['blk-twin-vortex', 'blk-inferno-plume'],
  ice_storm: ['blk-ice-ribbons', 'blk-crystal-vein'],
  dragon_breath: ['blk-fire-stream', 'blk-water-serpent'],
  cosmic_explosion: ['blk-nova-burst', 'blk-solar-lensing'],
  black_hole_devour: ['blk-event-horizon', 'blk-vortex-singularity'],
  sword_rain: ['blk-zoltraak-barrage', 'blk-homing-ribbons'],
  shockwave_nova: ['blk-shockwave-ring', 'blk-ground-wave'],
  energy_dome: ['blk-hex-barrier', 'blk-ward-glass'],
  orbital_arcs: ['blk-orbital-helix', 'blk-aurora-weave'],
  spirit_summon: ['blk-portal-gate', 'blk-butterfly-flower'],
  phoenix_rebirth: ['blk-angelic-strike', 'blk-sun-orb'],
  avatar_transform: ['blk-aura-halo', 'blk-rune-shell'],
  void_rift: ['blk-portal-gate', 'blk-force-clash'],
  time_crystal: ['blk-chrono-astrolabe', 'blk-aether-loom'],
  qi_meridian: ['blk-runic-ring', 'blk-spell-circle'],
};

const ELEMENT_TO_REACTION: Partial<Record<SkillElement, EteruReactionKey>> = {
  lightning: 'conduct',
  ice: 'freeze',
  water: 'freeze',
  void: 'dissolve',
  shadow: 'dissolve',
  fire: 'shore',
  earth: 'shore',
  nature: 'bloom',
  wind: 'bloom',
  physical: 'cuts',
  holy: 'drain',
  light: 'drain',
  cosmic: 'shore',
  dragon: 'shore',
  qi: 'drain',
};

const PATTERN_TO_REACTION: Partial<Record<SkillArchetypeVfxPattern, EteruReactionKey>> = {
  lightning_spear: 'conduct',
  ice_storm: 'freeze',
  crescent_slash: 'cuts',
  pierce_thrust: 'cuts',
  meteor_drop: 'shore',
  cosmic_explosion: 'shore',
  plasma_beam: 'drain',
  black_hole_devour: 'drain',
  void_rift: 'dissolve',
  spirit_summon: 'bloom',
  phoenix_rebirth: 'bloom',
};

// Signature pack affinities per element so auto-mapping picks rich matching presets across all 49 packs!
const ELEMENT_PACK_KEYWORDS: Record<SkillElement, string[]> = {
  fire: ['pyre', 'kiln', 'bolide', 'cataclysm', 'elemental', 'fire'],
  ice: ['elemental', 'prism', 'crystal', 'frost', 'ice'],
  lightning: ['electric', 'tempest', 'conflux', 'lightning'],
  water: ['tide', 'elemental', 'water', 'fluid'],
  wind: ['tempest', 'breath', 'wind', 'plumes'],
  earth: ['fracture', 'siege', 'bolide', 'earth', 'rock'],
  holy: ['celestia', 'aureole', 'judgment', 'light', 'heal'],
  light: ['celestia', 'aureole', 'prism', 'judgment', 'light'],
  nature: ['grove', 'spirit', 'biome', 'nature', 'leaf'],
  shadow: ['umbra', 'curse', 'rift', 'shadow', 'dark'],
  void: ['rift', 'umbra', 'curse', 'space', 'void'],
  cosmic: ['space', 'atlas', 'celestia', 'wonders', 'ultimates', 'babylon'],
  dragon: ['mythos', 'legends', 'pyre', 'cataclysm', 'duel'],
  qi: ['spirit', 'ritual', 'grimoire', 'empower', 'gesture', 'archmage'],
  physical: ['blade', 'duel', 'volley', 'siege', 'bastion', 'tracks'],
};

const OVERRIDES_STORAGE_KEY = 'omega_eteru_skill_overrides_v1';
const LIVE_MODE_STORAGE_KEY = 'omega_eteru_live_mode_v2';
const VFX_MODE_STORAGE_KEY = 'omega_eteru_vfx_mode_v2';

// Verified real Eteru preset IDs (out of 5,064) per element for instant O(1) default replacement
// across EVERY skill in the game with zero startup scanning!
export const ETERU_VERIFIED_ELEMENT_PRESETS: Record<SkillElement, ReadonlyArray<{ id: number; label: string }>> = {
  fire: [
    { id: 3601, label: 'Twin Recoil (pyre)' },
    { id: 3602, label: 'Forge Leap (pyre)' },
    { id: 3603, label: 'Comet Dash (pyre)' },
    { id: 4773, label: 'Cinder Sphere (kiln)' },
    { id: 4774, label: 'Noon Eclipse (kiln)' },
    { id: 4775, label: 'Twin White Dwarfs (kiln)' },
  ],
  ice: [
    { id: 3701, label: 'Ignition Crown (prism)' },
    { id: 3702, label: 'Solar Turbine (prism)' },
    { id: 3703, label: 'Great Moth (prism)' },
    { id: 1741, label: 'Tidal Braid · Source' },
    { id: 1742, label: 'Tidal Braid · Reverse' },
    { id: 1743, label: 'Tidal Braid · Sweep' },
  ],
  lightning: [
    { id: 4785, label: 'Summit Thunderstorm' },
    { id: 4786, label: 'Vertical Lightning' },
    { id: 4787, label: 'Sky Strike (electric)' },
    { id: 3901, label: 'Dewshot (tempest)' },
    { id: 3902, label: 'Living Spring (tempest)' },
    { id: 3903, label: 'Aquifer Trail (tempest)' },
  ],
  water: [
    { id: 4541, label: 'Throat of the Ocean' },
    { id: 4542, label: 'Waterspout (tide)' },
    { id: 4543, label: 'Hot Springs (tide)' },
    { id: 1741, label: 'Tidal Braid · Source' },
    { id: 1742, label: 'Tidal Braid · Reverse' },
    { id: 1743, label: 'Tidal Braid · Sweep' },
  ],
  wind: [
    { id: 3901, label: 'Dewshot (tempest)' },
    { id: 3902, label: 'Living Spring (tempest)' },
    { id: 3903, label: 'Aquifer Trail (tempest)' },
    { id: 3801, label: 'Rising Breaker (breath)' },
    { id: 3802, label: 'Current at My Back' },
    { id: 3803, label: 'Waterfall Edge (breath)' },
  ],
  earth: [
    { id: 4721, label: 'Firmament Cleaver' },
    { id: 4722, label: "Orion's Belt (fracture)" },
    { id: 4723, label: 'World Crossing' },
    { id: 4641, label: 'Aegis Reversal (siege)' },
    { id: 4642, label: 'Battery Splitter (siege)' },
    { id: 4643, label: 'Double Guard (siege)' },
  ],
  holy: [
    { id: 3101, label: 'Zenith Wings (celestia)' },
    { id: 3102, label: 'Storm Fan (celestia)' },
    { id: 3103, label: 'Midnight Plume' },
    { id: 4761, label: 'Golden Firmament' },
    { id: 4762, label: 'Conjunction (aureole)' },
    { id: 4763, label: 'Winter Glass (aureole)' },
  ],
  light: [
    { id: 3101, label: 'Zenith Wings (celestia)' },
    { id: 3102, label: 'Storm Fan (celestia)' },
    { id: 3103, label: 'Midnight Plume' },
    { id: 4761, label: 'Golden Firmament' },
    { id: 4762, label: 'Conjunction (aureole)' },
    { id: 4763, label: 'Winter Glass (aureole)' },
  ],
  nature: [
    { id: 4928, label: 'Watercolor Tree (grove)' },
    { id: 4929, label: 'Spreading Tree (grove)' },
    { id: 4930, label: 'Watercolor Bush (grove)' },
    { id: 2801, label: 'Lacquered Dusk (spirit)' },
    { id: 2802, label: 'Breath Edge (spirit)' },
    { id: 2803, label: 'Return Angle (spirit)' },
  ],
  shadow: [
    { id: 4101, label: "Shadow's First Breath" },
    { id: 4102, label: 'Crypt Whisper (umbra)' },
    { id: 4103, label: 'Smouldering Battlefield' },
    { id: 3501, label: 'Weight of Absence' },
    { id: 3502, label: 'Broken Poles (curse)' },
    { id: 3503, label: 'Floating Cobblestones' },
  ],
  void: [
    { id: 2501, label: 'Spatial Rift · Andromeda' },
    { id: 2502, label: 'Spatial Rift · Eclipse' },
    { id: 2503, label: 'Spatial Rift · Orion' },
    { id: 4101, label: "Shadow's First Breath" },
    { id: 4102, label: 'Crypt Whisper (umbra)' },
    { id: 4103, label: 'Smouldering Battlefield' },
  ],
  cosmic: [
    { id: 5017, label: 'Ion Honeycomb (space)' },
    { id: 5018, label: 'Viridian Bow (space)' },
    { id: 5019, label: 'Quasar Lattice (space)' },
    { id: 4826, label: 'Copper Loom (atlas)' },
    { id: 4827, label: 'Pulse Relay (atlas)' },
    { id: 4828, label: 'Dawn Cannon (atlas)' },
  ],
  dragon: [
    { id: 3201, label: 'Twinheart Comet (mythos)' },
    { id: 3202, label: 'Atlas of Dead Suns' },
    { id: 3203, label: 'Mirror of the Moon' },
    { id: 4817, label: 'Fire Sweep (legends)' },
    { id: 4818, label: 'Ice Ridge (legends)' },
    { id: 4819, label: 'Kitsunebi (legends)' },
  ],
  qi: [
    { id: 2801, label: 'Lacquered Dusk (spirit)' },
    { id: 2802, label: 'Breath Edge (spirit)' },
    { id: 2803, label: 'Return Angle (spirit)' },
    { id: 4201, label: 'Red Star Oath (ritual)' },
    { id: 4202, label: 'Scripture of Skies' },
    { id: 4203, label: 'Spell of Last Spark' },
  ],
  physical: [
    { id: 1981, label: 'Rock Splitter · Iron' },
    { id: 1982, label: 'Rock Splitter · Gust' },
    { id: 1983, label: 'Rock Splitter · Ember' },
    { id: 4301, label: 'Tempering Trial (duel)' },
    { id: 4302, label: 'Under Ice (duel)' },
    { id: 4303, label: 'Frost on Guard (duel)' },
  ],
};

interface EteruCoreModules {
  BLOCK_BY_ID: Record<string, any>;
  BLOCK_CATALOG: any[];
  byId: Map<number, any>;
  effects: any[];
  categories: string[];
  packKeyOf: (e: any) => string;
  combatCatalog: any[];
  responseExample: (opts: any) => any;
  createBlockLayer: (id: string, opts?: any) => any;
  stateFor: (record: any) => any;
  ensureKind: (kind: string) => Promise<void>;
  ensureKinds: (kinds: string[]) => Promise<void>;
  packOf: (key: string) => any;
  searchOf: (preset: any) => any;
  createComposition: (doc: any, opts?: any) => any;
  renderParts: (group: THREE.Object3D) => Map<string, any>;
  createVFX: (state: any) => any;
  disposeTree: (group: THREE.Object3D) => void;
  createCombat: (input: any) => any;
}

let _corePromise: Promise<EteruCoreModules> | null = null;
let _presetsCache: EteruPresetItem[] | null = null;
let _presetPacksCache: Array<{ key: string; count: number }> | null = null;
let _presetCategoriesCache: Array<{ name: string; count: number }> | null = null;
let _minisCache: EteruMiniItem[] | null = null;
let _miniById: Map<string, EteruMiniItem> | null = null;
let _blocksCache: EteruBlockItem[] | null = null;
let _attacksCache: EteruAttackItem[] | null = null;
let _partsCache: EteruBlockPartItem[] | null = null;
let _partsPromise: Promise<EteruBlockPartItem[]> | null = null;
let _overridesCache: Record<string, Partial<EteruSkillBinding>> | null = null;
let _liveModeCache: EteruLiveMode | null = null;
let _vfxModeCache: EteruVfxMode | null = null;
const _bindingCache = new Map<string, EteruSkillBinding>();

function loadEteruCore(): Promise<EteruCoreModules> {
  if (_corePromise) return _corePromise;
  _corePromise = (async () => {
    const mod = await import('../vendor/eteruBundle.js');
    return {
      BLOCK_BY_ID: mod.BLOCK_BY_ID as Record<string, any>,
      BLOCK_CATALOG: mod.BLOCK_CATALOG as any[],
      byId: mod.byId as Map<number, any>,
      effects: mod.effects as any[],
      categories: (mod.categories as string[]) ?? [],
      packKeyOf: (mod.packKeyOf as (e: any) => string) ?? (() => 'classic'),
      combatCatalog: mod.combatCatalog as any[],
      responseExample: mod.responseExample as (opts: any) => any,
      createBlockLayer: mod.createBlockLayer as (id: string, opts?: any) => any,
      stateFor: mod.stateFor as (record: any) => any,
      ensureKind: mod.ensureKind as (kind: string) => Promise<void>,
      ensureKinds: mod.ensureKinds as (kinds: string[]) => Promise<void>,
      packOf: mod.packOf as (key: string) => any,
      searchOf: mod.searchOf as (preset: any) => any,
      createComposition: mod.createComposition as (doc: any, opts?: any) => any,
      renderParts: mod.renderParts as (group: THREE.Object3D) => Map<string, any>,
      createVFX: mod.createVFX as (state: any) => any,
      disposeTree: mod.disposeTree as (group: THREE.Object3D) => void,
      createCombat: mod.createCombat as (input: any) => any,
    };
  })();
  return _corePromise;
}

function prettyPartName(id: string): string {
  return id.replaceAll('-', ' ').replace(/^./, (x) => x.toUpperCase());
}

export function getEteruLiveMode(): EteruLiveMode {
  if (_liveModeCache) return _liveModeCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LIVE_MODE_STORAGE_KEY) : null;
    // Default to 'fast' (100% pre-compiled zero-alloc GPU pool) to eliminate mid-combat shader compile lag.
    // Users can still opt into 'hero_live' inside Kho VFX Eteru.
    _liveModeCache = raw === 'hero_live' ? 'hero_live' : 'fast';
  } catch {
    _liveModeCache = 'fast';
  }
  return _liveModeCache;
}

export function setEteruLiveMode(mode: EteruLiveMode): void {
  _liveModeCache = mode;
  try {
    localStorage.setItem(LIVE_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore quota
  }
}

export function getEteruVfxMode(): EteruVfxMode {
  if (_vfxModeCache) return _vfxModeCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VFX_MODE_STORAGE_KEY) : null;
    if (raw === 'classic' || raw === 'eteru_hybrid' || raw === 'eteru_replace') {
      _vfxModeCache = raw;
    } else {
      // NEW DEFAULT: replace ALL old skill VFX with Eteru-ThreeJS-VFX out of the box!
      _vfxModeCache = 'eteru_replace';
    }
  } catch {
    _vfxModeCache = 'eteru_replace';
  }
  return _vfxModeCache;
}

export function setEteruVfxMode(mode: EteruVfxMode): void {
  _vfxModeCache = mode;
  try {
    localStorage.setItem(VFX_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore quota
  }
}

export function getAllEteruReactions(): ReadonlyArray<EteruReactionItem> {
  return ETERU_SURFACE_REACTIONS;
}

/**
 * Lazy-loads ALL 5,064 full skill & world VFX presets across 49 packs and 70 categories.
 */
export async function loadAllEteruPresets(): Promise<{
  presets: EteruPresetItem[];
  packs: Array<{ key: string; count: number }>;
  categories: Array<{ name: string; count: number }>;
}> {
  if (_presetsCache && _presetPacksCache && _presetCategoriesCache) {
    return {
      presets: _presetsCache,
      packs: _presetPacksCache,
      categories: _presetCategoriesCache,
    };
  }
  const core = await loadEteruCore();
  const packCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();
  const rows: EteruPresetItem[] = new Array(core.effects.length);
  for (let i = 0; i < core.effects.length; i++) {
    const e = core.effects[i];
    const pack = String(core.packKeyOf(e) || 'classic');
    const catName = String(core.categories[e.cat] ?? 'Other');
    packCounts.set(pack, (packCounts.get(pack) ?? 0) + 1);
    catCounts.set(catName, (catCounts.get(catName) ?? 0) + 1);
    rows[i] = {
      id: Number(e.id),
      short: String(e.short ?? `#${e.id}`),
      name: String(e.name ?? ''),
      cat: Number(e.cat ?? 0),
      category: catName,
      pack,
      kind: String(e.kind ?? 'sparks'),
      duration: Number(e.duration ?? 2.6),
      colors: Array.isArray(e.colors) ? e.colors.slice(0, 3) : ['#201438', '#ff7722', '#fff4d0'],
      seed: Number(e.seed ?? e.id),
    };
  }
  _presetsCache = rows;
  _presetPacksCache = [...packCounts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);
  _presetCategoriesCache = [...catCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  return {
    presets: _presetsCache,
    packs: _presetPacksCache,
    categories: _presetCategoriesCache,
  };
}

export async function loadAllEteruMinis(): Promise<EteruMiniItem[]> {
  if (_minisCache) return _minisCache;
  const core = await loadEteruCore();
  const rows: EteruMiniItem[] = [];
  const map = new Map<string, EteruMiniItem>();
  for (const preset of core.byId.values()) {
    const list = core.searchOf(preset)?.minis?.(preset);
    if (!list) continue;
    const pack = core.packOf(preset.pack ?? preset.kind)?.key ?? preset.kind ?? 'core';
    for (const item of list) {
      const entry: EteruMiniItem = {
        id: `${preset.id}:${item.key}`,
        presetId: preset.id,
        presetName: preset.short ?? `#${preset.id}`,
        key: item.key,
        label: item.label ?? item.key,
        kind: preset.kind ?? 'sparks',
        pack: String(pack),
        duration: Number(preset.duration ?? 2.6),
        colors: Array.isArray(preset.colors) ? preset.colors.slice(0, 3) : ['#201438', '#ff7722', '#fff4d0'],
        params: item.params ?? {},
      };
      rows.push(entry);
      map.set(entry.id, entry);
    }
  }
  _minisCache = rows;
  _miniById = map;
  return rows;
}

export async function loadAllEteruBlocks(): Promise<EteruBlockItem[]> {
  if (_blocksCache) return _blocksCache;
  const core = await loadEteruCore();
  _blocksCache = core.BLOCK_CATALOG.map((b: any) => ({
    id: b.id,
    name: b.name,
    description: b.description ?? b.name,
    type: b.type ?? 'aura',
    role: b.role ?? 'attack',
    archetype: b.archetype ?? 'aura-trail',
    element: b.element ?? 'Arcane',
    scale: b.scale ?? 'medium',
    playback: b.playback ?? 'once',
    duration: Number(b.duration ?? 2.5),
  }));
  return _blocksCache;
}

export async function loadAllEteruAttacks(): Promise<EteruAttackItem[]> {
  if (_attacksCache) return _attacksCache;
  const core = await loadEteruCore();
  _attacksCache = core.combatCatalog.map((a: any) => ({
    id: a.id,
    type: a.type ?? 'slash',
    variant: a.variant ?? 'direct',
    family: a.family ?? 'Combat',
    school: a.school ?? 'Arts',
    title: a.title ?? a.id,
    summary: a.summary ?? '',
    tags: Array.isArray(a.tags) ? a.tags : [],
    config: a.config ?? {},
  }));
  return _attacksCache;
}

export async function loadAllEteruBlockParts(): Promise<EteruBlockPartItem[]> {
  if (_partsCache) return _partsCache;
  if (_partsPromise) return _partsPromise;
  _partsPromise = (async () => {
    const core = await loadEteruCore();
    const blocks = await loadAllEteruBlocks();
    const parts: EteruBlockPartItem[] = [];
    let sliceStart = performance.now();
    for (const block of blocks) {
      if (performance.now() - sliceStart > 8) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        sliceStart = performance.now();
      }
      try {
        await core.ensureKind(block.id);
        const layer = core.createBlockLayer(block.id, { duration: block.duration });
        const fx = core.createComposition(layer.effect, { splitParts: true });
        let keys: string[] = [];
        try {
          keys = [...core.renderParts(fx.group).keys()];
        } finally {
          fx.dispose?.();
        }
        for (const key of keys) {
          parts.push({
            id: `${block.id}.${key}`,
            blockId: block.id,
            blockName: block.name,
            partKey: key,
            partKeys: keys,
            name: prettyPartName(key),
            type: block.type,
            role: block.role,
            duration: block.duration,
          });
        }
      } catch {
        // skip unsupported probe
      }
    }
    _partsCache = parts;
    return parts;
  })();
  return _partsPromise;
}

export function getSkillEteruOverrides(): Record<string, Partial<EteruSkillBinding>> {
  if (_overridesCache) return _overridesCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(OVERRIDES_STORAGE_KEY) : null;
    _overridesCache = raw ? JSON.parse(raw) : {};
  } catch {
    _overridesCache = {};
  }
  return _overridesCache!;
}

export function setSkillEteruOverride(skillId: string, patch: Partial<EteruSkillBinding> | null): void {
  const map = { ...getSkillEteruOverrides() };
  if (!patch) {
    delete map[skillId];
  } else {
    map[skillId] = { ...(map[skillId] ?? {}), ...patch };
  }
  _overridesCache = map;
  _bindingCache.clear();
  try {
    localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function clearAllSkillEteruOverrides(): void {
  _overridesCache = {};
  _bindingCache.clear();
  try {
    localStorage.removeItem(OVERRIDES_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically assigns matched presets from ALL 5,064 Eteru presets across every
 * skill passed in (element + pack + category affinity), saves to localStorage, and clears cache.
 */
export async function autoAssignAllPresetsToSkills(
  skills: ReadonlyArray<{ skillId: string; element: SkillElement; pattern: SkillArchetypeVfxPattern }>,
): Promise<number> {
  const { presets } = await loadAllEteruPresets();
  if (presets.length === 0) return 0;

  // Group presets once per element for instant O(1) assignment
  const byElement = new Map<SkillElement, EteruPresetItem[]>();
  const elements = Object.keys(ELEMENT_PACK_KEYWORDS) as SkillElement[];
  for (const el of elements) {
    const kws = ELEMENT_PACK_KEYWORDS[el];
    const pool = presets.filter((p) => {
      const hay = `${p.pack} ${p.category} ${p.short} ${p.kind}`.toLowerCase();
      return kws.some((kw) => hay.includes(kw));
    });
    byElement.set(el, pool.length > 0 ? pool : presets);
  }

  const nextOverrides: Record<string, Partial<EteruSkillBinding>> = { ...getSkillEteruOverrides() };
  let count = 0;
  for (let i = 0; i < skills.length; i++) {
    const sk = skills[i];
    const pool = byElement.get(sk.element) ?? presets;
    const h = stableHash(`${sk.skillId}:${sk.element}:${sk.pattern}:${i}`);
    const chosen = pool[h % pool.length];
    nextOverrides[sk.skillId] = {
      ...(nextOverrides[sk.skillId] ?? {}),
      presetId: chosen.id,
      presetLabel: `${chosen.short} (${chosen.pack})`,
      overrideLabel: chosen.short,
    };
    count++;
  }

  _overridesCache = nextOverrides;
  _bindingCache.clear();
  try {
    localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
  } catch {
    // ignore quota errors
  }
  return count;
}

/**
 * Instant O(1) cached metadata binding across ALL 5,064 presets, 59 blocks,
 * 200 block parts, 561 minis, 39 attacks, and 7 surface reactions!
 */
export function resolveSkillEteruBinding(
  skillId: string,
  element: SkillElement,
  pattern: SkillArchetypeVfxPattern,
  skillMeta?: EteruSkillBindingMeta,
): EteruSkillBinding {
  const metaKey = skillMeta
    ? `${skillMeta.eteruPresetId ?? ''}|${skillMeta.eteruBlockId ?? ''}|${skillMeta.eteruPartKey ?? ''}|${skillMeta.eteruAttackId ?? ''}|${skillMeta.eteruReactionKey ?? ''}|${skillMeta.eteruMiniId ?? ''}`
    : '';
  const cacheKey = `${skillId}|${element}|${pattern}|${metaKey}`;
  const cached = _bindingCache.get(cacheKey);
  if (cached) return cached;

  const idx = ensureManifestIndex();
  const override = getSkillEteruOverrides()[skillId];
  const h = stableHash(`${skillId}:${element}:${pattern}`);
  const [fallbackBlock, fallbackSecondaryBlock] = PATTERN_TO_BLOCKS[pattern] ?? ['blk-shockwave-ring', 'blk-spark-burst'];

  // 1. Preset (ALL 5,064)
  const elPresets = idx.presetIdsByElement[element];
  const poolPresets = elPresets && elPresets.length > 0 ? elPresets : idx.allPresetIds;
  const resolvedPresetId =
    override?.presetId ??
    skillMeta?.eteruPresetId ??
    poolPresets[h % poolPresets.length];
  const presetRow = resolvedPresetId !== undefined ? idx.presetById.get(resolvedPresetId) : undefined;
  const resolvedPresetLabel =
    override?.presetLabel ??
    (presetRow ? `${presetRow[1]} (${presetRow[3]})` : undefined);

  // 2. Block (ALL 59)
  const resolvedBlockId =
    override?.blockId ??
    skillMeta?.eteruBlockId ??
    idx.allBlockIds[(h >>> 3) % idx.allBlockIds.length] ??
    fallbackBlock;
  const resolvedSecondaryBlockId =
    override?.secondaryBlockId ??
    idx.allBlockIds[(h >>> 5) % idx.allBlockIds.length] ??
    fallbackSecondaryBlock;

  // 3. Part (ALL 200)
  const blockParts = idx.partsByBlock.get(resolvedBlockId);
  let resolvedPartKey = skillMeta?.eteruPartKey;
  let resolvedPartId: string | undefined;
  if (resolvedPartKey) {
    resolvedPartId = `${resolvedBlockId}.${resolvedPartKey}`;
  } else if (blockParts && blockParts.length > 0) {
    const picked = blockParts[(h >>> 7) % blockParts.length];
    resolvedPartId = picked[0];
    resolvedPartKey = picked[3];
  } else if (idx.allParts.length > 0) {
    const picked = idx.allParts[(h >>> 7) % idx.allParts.length];
    resolvedPartId = picked[0];
    resolvedPartKey = picked[3];
  }

  // 4. Mini (ALL 561)
  const explicitMini = override?.miniId ?? skillMeta?.eteruMiniId;
  let resolvedMiniId = explicitMini;
  let resolvedMiniLabel: string | undefined;
  if (explicitMini) {
    const mRow = idx.miniById.get(explicitMini);
    if (mRow) resolvedMiniLabel = `${mRow[3]} · ${mRow[2]}`;
  } else {
    const presetMinis = resolvedPresetId !== undefined ? idx.minisByPreset.get(resolvedPresetId) : undefined;
    const pickedMini =
      presetMinis && presetMinis.length > 0
        ? presetMinis[(h >>> 9) % presetMinis.length]
        : idx.allMinis[(h >>> 9) % idx.allMinis.length];
    if (pickedMini) {
      resolvedMiniId = pickedMini[0];
      resolvedMiniLabel = `${pickedMini[3]} · ${pickedMini[2]}`;
    }
  }

  // 5. Attack (ALL 39)
  const resolvedAttackId =
    override?.attackId ??
    skillMeta?.eteruAttackId ??
    ALL_39_ETERU_ATTACK_IDS[(h >>> 11) % ALL_39_ETERU_ATTACK_IDS.length];

  // 6. Reaction (ALL 7)
  const resolvedReactionKey =
    override?.reactionKey ??
    (skillMeta?.eteruReactionKey as EteruReactionKey | undefined) ??
    PATTERN_TO_REACTION[pattern] ??
    ELEMENT_TO_REACTION[element] ??
    ALL_7_REACTION_KEYS[(h >>> 13) % ALL_7_REACTION_KEYS.length];

  const binding: EteruSkillBinding = {
    miniId: resolvedMiniId,
    miniLabel: resolvedMiniLabel,
    blockId: resolvedBlockId,
    secondaryBlockId: resolvedSecondaryBlockId,
    partId: resolvedPartId,
    partKey: resolvedPartKey,
    attackId: resolvedAttackId,
    reactionKey: resolvedReactionKey,
    presetId: resolvedPresetId,
    presetLabel: resolvedPresetLabel,
    overrideLabel: override?.overrideLabel,
  };
  _bindingCache.set(cacheKey, binding);
  return binding;
}

export async function instantiateEteruBlock(
  blockId: string,
  options: {
    palette?: [string, string, string];
    duration?: number;
    seed?: number;
    partKey?: string;
    partKeys?: string[];
    scale?: number;
  } = {},
): Promise<EteruHandle | null> {
  const core = await loadEteruCore();
  if (!core.BLOCK_BY_ID[blockId]) return null;
  try {
    await core.ensureKind(blockId);
    const meta = core.BLOCK_BY_ID[blockId];
    const duration = options.duration ?? meta.duration ?? 2.4;
    const layer = core.createBlockLayer(blockId, { duration, seed: options.seed ?? 179 });
    if (options.palette) {
      layer.effect.palette = options.palette.slice();
    }
    if (options.partKey) {
      const partKeys = options.partKeys ?? [options.partKey];
      const doc = {
        ...layer.effect,
        layers: [
          {
            ...layer,
            at: 0,
            part: { key: options.partKey, keys: partKeys, rest: false },
          },
        ],
      };
      const fx = core.createComposition(doc, { lod: 1, style: 'cinematic', splitParts: true });
      if (options.scale && options.scale !== 1) fx.group.scale.setScalar(options.scale);
      return {
        group: fx.group,
        update: (t: number, dt: number) => fx.update?.(t, dt),
        duration: fx.duration ?? duration,
        dispose: () => {
          try { fx.dispose?.(); } catch { core.disposeTree(fx.group); }
        },
        kind: 'part',
        refId: `${blockId}.${options.partKey}`,
      };
    }
    const fx = core.createComposition(layer.effect, { lod: 1, style: 'cinematic' });
    if (options.scale && options.scale !== 1) fx.group.scale.setScalar(options.scale);
    return {
      group: fx.group,
      update: (t: number, dt: number) => fx.update?.(t, dt),
      duration: fx.duration ?? duration,
      dispose: () => {
        try { fx.dispose?.(); } catch { core.disposeTree(fx.group); }
      },
      kind: 'block',
      refId: blockId,
    };
  } catch (err) {
    console.warn('[EteruWarehouse] Failed to instantiate block:', blockId, err);
    return null;
  }
}

export async function instantiateEteruMiniOrPreset(
  presetId: number,
  options: {
    miniParams?: Record<string, any>;
    palette?: [string, string, string];
    duration?: number;
    seed?: number;
    lod?: number;
    scale?: number;
    refId?: string;
  } = {},
): Promise<EteruHandle | null> {
  const core = await loadEteruCore();
  const preset = core.byId.get(presetId);
  if (!preset) return null;
  try {
    await core.ensureKind(preset.kind);
    const state = {
      ...core.stateFor(preset),
      ...(options.miniParams ?? {}),
      colors: options.palette
        ? options.palette.slice()
        : (preset.colors ?? ['#201438', '#ff7722', '#fff4d0']).slice(0, 3),
      duration: options.duration ?? preset.duration ?? 2.6,
      seed: options.seed ?? preset.seed ?? preset.id,
      lod: options.lod ?? 2,
      scale: options.scale ?? 1,
      style: 'clean',
      repeat: false,
      loop: false,
    };
    const fx = core.createVFX(state);
    return {
      group: fx.group,
      update: (t: number, dt: number) => fx.update?.(t, dt),
      duration: fx.duration ?? state.duration,
      dispose: () => {
        try { fx.dispose?.(); } catch { core.disposeTree(fx.group); }
      },
      kind: options.miniParams ? 'mini' : 'preset',
      refId: options.refId ?? String(presetId),
    };
  } catch (err) {
    console.warn('[EteruWarehouse] Failed to instantiate preset/mini:', presetId, err);
    return null;
  }
}

export async function instantiateEteruAttack(
  attackId: string,
  options: {
    palette?: [string, string, string];
    seed?: number;
    compact?: boolean;
    scale?: number;
  } = {},
): Promise<EteruHandle | null> {
  const core = await loadEteruCore();
  const attacks = await loadAllEteruAttacks();
  const attack = attacks.find((a) => a.id === attackId);
  if (!attack) return null;
  try {
    const input = {
      ...attack.config,
      seed: options.seed ?? attack.config.seed ?? 179,
      compact: options.compact ?? true,
      colors: options.palette ? [...options.palette, '#ffffff'] : attack.config.colors,
    };
    const fx = core.createCombat(input);
    if (options.scale && options.scale !== 1) fx.group.scale.setScalar(options.scale);
    return {
      group: fx.group,
      update: (t: number, dt: number) => fx.update?.(t, dt),
      duration: fx.duration ?? 4.0,
      dispose: () => {
        try { fx.dispose?.(); } catch { core.disposeTree(fx.group); }
      },
      kind: 'attack',
      refId: attackId,
    };
  } catch (err) {
    console.warn('[EteruWarehouse] Failed to instantiate attack:', attackId, err);
    return null;
  }
}

export async function instantiateEteruReaction(
  key: EteruReactionKey,
  options: {
    palette?: [string, string, string];
    seed?: number;
    compact?: boolean;
    scale?: number;
  } = {},
): Promise<EteruHandle | null> {
  const core = await loadEteruCore();
  try {
    const config = core.responseExample({
      surfaceResponse: key,
      seed: options.seed ?? 179,
      lod: options.compact === false ? 0 : 2,
      wetPath: 'strip',
      shore: 0.45,
      soil: 'meadow',
      guardSurface: 'glass',
      transferSpeed: 14,
    });
    if (options.palette) config.colors = [...options.palette, '#ffffff'];
    const fx = core.createCombat(config);
    if (options.scale && options.scale !== 1) fx.group.scale.setScalar(options.scale);
    return {
      group: fx.group,
      update: (t: number, dt: number) => fx.update?.(t, dt),
      duration: fx.duration ?? 4.2,
      dispose: () => {
        try { fx.dispose?.(); } catch { core.disposeTree(fx.group); }
      },
      kind: 'reaction',
      refId: key,
    };
  } catch (err) {
    console.warn('[EteruWarehouse] Failed to instantiate reaction:', key, err);
    return null;
  }
}

/**
 * Strictly-budgeted showcase spawner (maxActive = 2) so live Eteru presets/blocks/
 * minis/attacks/reactions can play smoothly on the player hero without FPS drops.
 */
interface ActiveLiveEteru {
  handle: EteruHandle;
  cacheKey: string;
  age: number;
  maxAge: number;
  speed: number;
}

const LIVE_SPAWN_COOLDOWN_MS = 1500;
const MAX_CACHED_LIVE_HANDLES = 6;

export class EteruLiveRuntimePool {
  public readonly group = new THREE.Group();
  private active: ActiveLiveEteru[] = [];
  private handleCache = new Map<string, EteruHandle>();
  private readonly maxActive: number;
  private pendingCount = 0;
  private lastSpawnAtMs = 0;

  constructor(maxActive = 2) {
    this.maxActive = maxActive;
    this.group.name = 'EteruLiveWarehousePool';
  }

  private canSpawnLive(): boolean {
    if (this.pendingCount >= 1) return false;
    const now = performance.now();
    if (now - this.lastSpawnAtMs < LIVE_SPAWN_COOLDOWN_MS) return false;
    this.lastSpawnAtMs = now;
    return true;
  }

  private parkOrDispose(entry: ActiveLiveEteru): void {
    this.group.remove(entry.handle.group);
    if (!entry.cacheKey) {
      entry.handle.dispose();
      return;
    }
    this.handleCache.delete(entry.cacheKey);
    this.handleCache.set(entry.cacheKey, entry.handle);
    while (this.handleCache.size > MAX_CACHED_LIVE_HANDLES) {
      const oldestKey = this.handleCache.keys().next().value;
      if (oldestKey === undefined) break;
      const old = this.handleCache.get(oldestKey);
      this.handleCache.delete(oldestKey);
      old?.dispose();
    }
  }

  private takeCached(cacheKey: string): EteruHandle | null {
    const cached = this.handleCache.get(cacheKey);
    if (!cached) return null;
    this.handleCache.delete(cacheKey);
    return cached;
  }

  private evictIfFull(): void {
    while (this.active.length >= this.maxActive) {
      const oldest = this.active.shift();
      if (oldest) {
        this.parkOrDispose(oldest);
      }
    }
  }

  private activateHandle(
    handle: EteruHandle,
    cacheKey: string,
    pos: THREE.Vector3,
    yaw: number,
    maxAge: number,
  ): void {
    this.evictIfFull();
    handle.group.position.copy(pos);
    handle.group.rotation.y = yaw;
    this.group.add(handle.group);
    this.active.push({
      handle,
      cacheKey,
      age: 0,
      maxAge,
      speed: 1.0,
    });
  }

  public spawnPresetAt(
    presetId: number,
    pos: THREE.Vector3,
    yaw: number,
    element: SkillElement,
    scale = 1.0,
    duration = 2.4,
    useElementTint = false,
  ): void {
    const cacheKey = `preset:${presetId}:${useElementTint ? element : 'raw'}`;
    const cached = this.takeCached(cacheKey);
    if (cached) {
      cached.group.scale.setScalar(scale);
      this.activateHandle(cached, cacheKey, pos, yaw, Math.min(3.8, cached.duration || duration));
      this.lastSpawnAtMs = performance.now();
      return;
    }
    if (!this.canSpawnLive()) return;
    this.pendingCount++;
    const palette = useElementTint
      ? (ETERU_ELEMENT_HEX_PALETTES[element] ?? ETERU_ELEMENT_HEX_PALETTES.cosmic)
      : undefined;
    void instantiateEteruMiniOrPreset(presetId, {
      palette,
      scale,
      duration,
      lod: 2,
      refId: String(presetId),
    })
      .then((handle) => {
        if (!handle) return;
        this.activateHandle(handle, cacheKey, pos, yaw, Math.min(3.8, handle.duration || duration));
      })
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  public spawnBlockAt(
    blockId: string,
    pos: THREE.Vector3,
    yaw: number,
    element: SkillElement,
    scale = 1.0,
    duration = 2.2,
    partKey?: string,
    partKeys?: string[],
  ): void {
    const cacheKey = `block:${blockId}:${partKey ?? ''}:${element}`;
    const cached = this.takeCached(cacheKey);
    if (cached) {
      cached.group.scale.setScalar(scale);
      this.activateHandle(cached, cacheKey, pos, yaw, Math.min(3.5, cached.duration || duration));
      this.lastSpawnAtMs = performance.now();
      return;
    }
    if (!this.canSpawnLive()) return;
    this.pendingCount++;
    const palette = ETERU_ELEMENT_HEX_PALETTES[element] ?? ETERU_ELEMENT_HEX_PALETTES.cosmic;
    void instantiateEteruBlock(blockId, {
      palette,
      duration,
      scale,
      partKey,
      partKeys,
      seed: 179,
    })
      .then((handle) => {
        if (!handle) return;
        this.activateHandle(handle, cacheKey, pos, yaw, Math.min(3.5, handle.duration || duration));
      })
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  public spawnMiniAt(
    miniId: string,
    pos: THREE.Vector3,
    yaw: number,
    element: SkillElement,
    scale = 1.0,
  ): void {
    const cacheKey = `mini:${miniId}:${element}`;
    const cached = this.takeCached(cacheKey);
    if (cached) {
      cached.group.scale.setScalar(scale);
      this.activateHandle(cached, cacheKey, pos, yaw, Math.min(3.2, cached.duration || 2.4));
      this.lastSpawnAtMs = performance.now();
      return;
    }
    if (!this.canSpawnLive()) return;
    this.pendingCount++;
    const palette = ETERU_ELEMENT_HEX_PALETTES[element] ?? ETERU_ELEMENT_HEX_PALETTES.cosmic;
    void loadAllEteruMinis()
      .then(() => {
        const mini = _miniById?.get(miniId);
        if (!mini) return null;
        return instantiateEteruMiniOrPreset(mini.presetId, {
          miniParams: mini.params,
          palette,
          scale,
          duration: Math.min(3.0, mini.duration),
          lod: 2,
          refId: miniId,
        });
      })
      .then((handle) => {
        if (!handle) return;
        this.activateHandle(handle, cacheKey, pos, yaw, Math.min(3.2, handle.duration || 2.4));
      })
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  public spawnAttackAt(
    attackId: string,
    pos: THREE.Vector3,
    yaw: number,
    element: SkillElement,
    scale = 0.85,
  ): void {
    const cacheKey = `attack:${attackId}:${element}`;
    const cached = this.takeCached(cacheKey);
    if (cached) {
      cached.group.scale.setScalar(scale);
      this.activateHandle(cached, cacheKey, pos, yaw, Math.min(4.8, cached.duration || 4.0));
      this.lastSpawnAtMs = performance.now();
      return;
    }
    if (!this.canSpawnLive()) return;
    this.pendingCount++;
    const palette = ETERU_ELEMENT_HEX_PALETTES[element] ?? ETERU_ELEMENT_HEX_PALETTES.cosmic;
    void instantiateEteruAttack(attackId, { palette, compact: true, scale })
      .then((handle) => {
        if (!handle) return;
        this.activateHandle(handle, cacheKey, pos, yaw, Math.min(4.8, handle.duration || 4.0));
      })
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  public spawnReactionAt(
    reactionKey: EteruReactionKey,
    pos: THREE.Vector3,
    yaw: number,
    element: SkillElement,
    scale = 0.85,
  ): void {
    const cacheKey = `reaction:${reactionKey}:${element}`;
    const cached = this.takeCached(cacheKey);
    if (cached) {
      cached.group.scale.setScalar(scale);
      this.activateHandle(cached, cacheKey, pos, yaw, Math.min(4.5, cached.duration || 4.0));
      this.lastSpawnAtMs = performance.now();
      return;
    }
    if (!this.canSpawnLive()) return;
    this.pendingCount++;
    const palette = ETERU_ELEMENT_HEX_PALETTES[element] ?? ETERU_ELEMENT_HEX_PALETTES.cosmic;
    void instantiateEteruReaction(reactionKey, { palette, compact: true, scale })
      .then((handle) => {
        if (!handle) return;
        this.activateHandle(handle, cacheKey, pos, yaw, Math.min(4.5, handle.duration || 4.0));
      })
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  public getActiveCount(): number {
    return this.active.length;
  }

  public update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const entry = this.active[i];
      entry.age += dt * entry.speed;
      if (entry.age >= entry.maxAge) {
        this.parkOrDispose(entry);
        this.active.splice(i, 1);
      } else {
        try {
          entry.handle.update(entry.age, dt);
        } catch {
          this.group.remove(entry.handle.group);
          entry.handle.dispose();
          this.active.splice(i, 1);
        }
      }
    }
  }

  public clear(): void {
    for (const entry of this.active) {
      this.group.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.active = [];
    this.handleCache.forEach((h) => h.dispose());
    this.handleCache.clear();
  }

  public dispose(): void {
    this.clear();
  }
}
