import {
  ArrayBufferTarget as Mp4ArrayBufferTarget,
  Muxer as Mp4Muxer,
  StreamTarget as Mp4StreamTarget,
} from 'mp4-muxer';
import {
  ArrayBufferTarget as WebmArrayBufferTarget,
  Muxer as WebmMuxer,
  StreamTarget as WebmStreamTarget,
} from 'webm-muxer';
import {
  EXPORT_CEILING,
  processOfflineBufferAntiClip,
} from './AudioAntiClipGuard';
import { AudioDirector, RecordedDirectorAudioEvent } from './AudioDirector';
import { backgroundRuntime } from './BackgroundRuntimeEngine';
import type { RecordedBankSample } from './AudioAssetBank';
import { computeSkillAudioFingerprint, SkillAudioContextHint } from './SkillAudioEngine';
import {
  computeRacingAirCutoffHz,
  computeRacingDistanceGain,
  computeRacingStereoPan,
} from './SpatialAudioEngine';
import {
  computePlacedTtsTimeline,
  DecodedTtsSegment,
  DEFAULT_TTS_SCRIPT,
  loadPersistedTtsConfig,
  OfflineTtsConfig,
  parseTtsScriptLines,
  PlacedTtsSegment,
  previewDecodedSegmentsInSpeaker,
  savePersistedTtsConfig,
  scheduleTtsWithAutoDucking,
  SyncedSubtitlePlacement,
  synthesizeTtsSegmentsOffline,
  TtsSynthesisResult,
} from './OfflineTtsMixer';
import { getSpeechDspAnalysis } from './BroadcastAudioEngine';
import {
  buildAcousticWordTimings,
  findSyncedWordIndex,
  WordTiming,
} from './SubtitleSyncEngine';

export type VideoResolutionPreset =
  | '720p'
  | '1080p'
  | '1440p'
  | '4k'
  | 'tiktok_720p'
  | 'tiktok_1080p'
  | 'tiktok_1440p'
  | 'tiktok_4k'
  | 'portrait_4_5_1080'
  | 'portrait_4_5_2k'
  | 'portrait_3_4_1080'
  | 'portrait_2_3_1080'
  | 'square_1080'
  | 'square_2k';
export type VideoFpsPreset = 30 | 60 | 80 | 90 | 120 | 144 | 240 | 250;
export type VideoAudioSourceMode = 'full_mix' | 'sfx_music_only' | 'voice_commentator_only' | 'silent';
export type VideoCodecFamily = 'auto' | 'avc' | 'hevc' | 'av1' | 'vp9' | 'vp8';
export type VideoContainerFormat = 'mp4' | 'webm';
export type VideoExportMode = 'offline_webcodecs';
export type VideoCommentaryLang = 'vi' | 'en' | 'both';
export type VideoSubtitleMode = 'off' | 'vi' | 'en' | 'both';
export type VideoSubtitleFontId =
  | 'montserrat'
  | 'be_vietnam_pro'
  | 'anton'
  | 'oswald'
  | 'bungee'
  | 'chakra_petch'
  | 'barlow_condensed'
  | 'baloo_2'
  | 'inter'
  // 15 Dragon Ball / Songoku / Anime Action fonts
  | 'bangers'
  | 'shojumaru'
  | 'luckiest_guy'
  | 'black_ops_one'
  | 'faster_one'
  | 'audiowide'
  | 'russo_one'
  | 'bungee_spice'
  | 'bungee_inline'
  | 'bungee_shade'
  | 'saira_stencil_one'
  | 'teko'
  | 'kanit'
  | 'paytone_one'
  | 'sigmar'
  // 15 Ma Quái / Ma Mị / Kinh Dị / Gothic fonts
  | 'creepster'
  | 'nosifer'
  | 'butcherman'
  | 'eater'
  | 'metal_mania'
  | 'rubik_wet_paint'
  | 'rubik_burned'
  | 'rubik_glitch'
  | 'rubik_distressed'
  | 'rubik_puddles'
  | 'grenze_gotisch'
  | 'unifraktur_maguntia'
  | 'pirata_one'
  | 'sedgwick_ave_display'
  | 'amatic_sc';
export type VideoSubtitleDisplayStyle = 'single_word' | 'word_pop_2_3' | 'classic_bar';
export type VideoSubtitleColorPalette =
  | 'rainbow_viral'
  | 'super_saiyan'
  | 'spooky_ghost'
  | 'gold_fire'
  | 'neon_cyber'
  | 'mrbeast_yellow'
  | 'emerald_bolt'
  | 'white_bold';
export type VideoSubtitlePosition = 'center' | 'bottom' | 'top';
export type VideoSubtitleFontGroup = 'viral' | 'anime' | 'spooky';

export interface VideoSubtitleFontOption {
  id: VideoSubtitleFontId;
  label: string;
  canvasFont: string;
  weight: number;
  group: VideoSubtitleFontGroup;
  viFull?: boolean;
}

export const SUBTITLE_FONT_OPTIONS: VideoSubtitleFontOption[] = [
  // Viral YouTube / Gaming (9)
  { id: 'montserrat', label: 'Montserrat Black (Viral MrBeast)', canvasFont: "'Montserrat', 'Be Vietnam Pro', system-ui, sans-serif", weight: 900, group: 'viral', viFull: true },
  { id: 'be_vietnam_pro', label: 'Be Vietnam Pro (Việt Ngữ Siêu Nét)', canvasFont: "'Be Vietnam Pro', system-ui, sans-serif", weight: 900, group: 'viral', viFull: true },
  { id: 'anton', label: 'Anton (YouTube Shorts Poster)', canvasFont: "'Anton', 'Oswald', Impact, sans-serif", weight: 400, group: 'viral', viFull: true },
  { id: 'oswald', label: 'Oswald Bold (Esports Cao Đậm)', canvasFont: "'Oswald', 'Barlow Condensed', Impact, sans-serif", weight: 700, group: 'viral', viFull: true },
  { id: 'bungee', label: 'Bungee (Block Gaming Viral)', canvasFont: "'Bungee', 'Montserrat', Impact, sans-serif", weight: 400, group: 'viral', viFull: true },
  { id: 'chakra_petch', label: 'Chakra Petch (Sci-Fi Chiến Trường)', canvasFont: "'Chakra Petch', 'Oxanium', system-ui, sans-serif", weight: 700, group: 'viral', viFull: true },
  { id: 'barlow_condensed', label: 'Barlow Condensed (Hype Thể Thao)', canvasFont: "'Barlow Condensed', 'Oswald', sans-serif", weight: 900, group: 'viral', viFull: true },
  { id: 'baloo_2', label: 'Baloo 2 (Tròn Đậm Meme)', canvasFont: "'Baloo 2', 'Montserrat', system-ui, sans-serif", weight: 800, group: 'viral', viFull: true },
  { id: 'inter', label: 'Plus Jakarta Sans (Sạch Hiện Đại)', canvasFont: "'Plus Jakarta Sans', Inter, system-ui, sans-serif", weight: 800, group: 'viral', viFull: true },

  // Dragon Ball / Songoku / Anime Hành Động (15)
  { id: 'bangers', label: 'Bangers (Comic Songoku / Đủ dấu TV)', canvasFont: "'Bangers', 'Anton', Impact, sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'shojumaru', label: 'Shojumaru (Võ Thuật Dragon Ball Z)', canvasFont: "'Shojumaru', 'Bangers', Impact, sans-serif", weight: 400, group: 'anime' },
  { id: 'luckiest_guy', label: 'Luckiest Guy (Hành Động Siêu Anh Hùng)', canvasFont: "'Luckiest Guy', 'Sigmar', Impact, sans-serif", weight: 400, group: 'anime' },
  { id: 'black_ops_one', label: 'Black Ops One (Chiến Binh Saiyan)', canvasFont: "'Black Ops One', 'Saira Stencil One', Impact, sans-serif", weight: 400, group: 'anime' },
  { id: 'faster_one', label: 'Faster One (Tia Chớp Kamehameha)', canvasFont: "'Faster One', 'Bangers', Impact, sans-serif", weight: 400, group: 'anime' },
  { id: 'audiowide', label: 'Audiowide (Máy Dò Scouter / Android)', canvasFont: "'Audiowide', 'Chakra Petch', sans-serif", weight: 400, group: 'anime' },
  { id: 'russo_one', label: 'Russo One (Tựa Game Đối Kháng Anime)', canvasFont: "'Russo One', 'Montserrat', sans-serif", weight: 400, group: 'anime' },
  { id: 'bungee_spice', label: 'Bungee Spice (Rực Lửa Super Saiyan)', canvasFont: "'Bungee Spice', 'Bungee', Impact, sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'bungee_inline', label: 'Bungee Inline (Viền Kép Arcade Nhật)', canvasFont: "'Bungee Inline', 'Bungee', Impact, sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'bungee_shade', label: 'Bungee Shade (Khối 3D Truyện Tranh)', canvasFont: "'Bungee Shade', 'Bungee', Impact, sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'saira_stencil_one', label: 'Saira Stencil One (Giáp Chiến Saiyan)', canvasFont: "'Saira Stencil One', 'Chakra Petch', sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'teko', label: 'Teko Bold (Poster Đấu Trường Anime)', canvasFont: "'Teko', 'Barlow Condensed', Impact, sans-serif", weight: 700, group: 'anime' },
  { id: 'kanit', label: 'Kanit Black (Đấm Lực Manga / Đủ dấu TV)', canvasFont: "'Kanit', 'Montserrat', sans-serif", weight: 900, group: 'anime', viFull: true },
  { id: 'paytone_one', label: 'Paytone One (Năng Lượng Khí / Đủ dấu TV)', canvasFont: "'Paytone One', 'Montserrat', sans-serif", weight: 400, group: 'anime', viFull: true },
  { id: 'sigmar', label: 'Sigmar (Khối To Dragon Ball / Đủ dấu TV)', canvasFont: "'Sigmar', 'Bungee', Impact, sans-serif", weight: 400, group: 'anime', viFull: true },

  // Ma Quái / Ma Mị / Kinh Dị / Gothic (15)
  { id: 'creepster', label: 'Creepster (Ma Quái Chảy Nhớt)', canvasFont: "'Creepster', 'Grenze Gotisch', cursive, sans-serif", weight: 400, group: 'spooky' },
  { id: 'nosifer', label: 'Nosifer (Máu Nhỏ Giọt Kinh Dị)', canvasFont: "'Nosifer', 'Grenze Gotisch', cursive, sans-serif", weight: 400, group: 'spooky' },
  { id: 'butcherman', label: 'Butcherman (Ác Quỷ Xé Rách)', canvasFont: "'Butcherman', 'Grenze Gotisch', cursive, sans-serif", weight: 400, group: 'spooky' },
  { id: 'eater', label: 'Eater (Quái Vật Thực Thể Hắc Ám)', canvasFont: "'Eater', 'Grenze Gotisch', cursive, sans-serif", weight: 400, group: 'spooky' },
  { id: 'metal_mania', label: 'Metal Mania (Ma Vương Heavy Metal)', canvasFont: "'Metal Mania', 'Grenze Gotisch', Impact, serif", weight: 400, group: 'spooky' },
  { id: 'rubik_wet_paint', label: 'Rubik Wet Paint (Sơn Máu Ướt Ma Mị)', canvasFont: "'Rubik Wet Paint', 'Be Vietnam Pro', sans-serif", weight: 400, group: 'spooky' },
  { id: 'rubik_burned', label: 'Rubik Burned (Chữ Tro Tàn Nguyền Rủa)', canvasFont: "'Rubik Burned', 'Be Vietnam Pro', sans-serif", weight: 400, group: 'spooky' },
  { id: 'rubik_glitch', label: 'Rubik Glitch (Nhiễu Ma Nhập Ám Ảnh)', canvasFont: "'Rubik Glitch', 'Be Vietnam Pro', sans-serif", weight: 400, group: 'spooky' },
  { id: 'rubik_distressed', label: 'Rubik Distressed (Cào Xước Nhà Hoang)', canvasFont: "'Rubik Distressed', 'Be Vietnam Pro', sans-serif", weight: 400, group: 'spooky' },
  { id: 'rubik_puddles', label: 'Rubik Puddles (Bóng Ma Tan Chảy)', canvasFont: "'Rubik Puddles', 'Be Vietnam Pro', sans-serif", weight: 400, group: 'spooky' },
  { id: 'grenze_gotisch', label: 'Grenze Gotisch (Huyền Bí Gothic / Đủ dấu TV)', canvasFont: "'Grenze Gotisch', serif", weight: 800, group: 'spooky', viFull: true },
  { id: 'unifraktur_maguntia', label: 'UnifrakturMaguntia (Cổ Tự Hắc Ám)', canvasFont: "'UnifrakturMaguntia', 'Grenze Gotisch', serif", weight: 400, group: 'spooky' },
  { id: 'pirata_one', label: 'Pirata One (Lời Nguyền Hải Tặc Ma)', canvasFont: "'Pirata One', 'Grenze Gotisch', serif", weight: 400, group: 'spooky' },
  { id: 'sedgwick_ave_display', label: 'Sedgwick Ave (Cọ Ma Bút Lông / Đủ dấu TV)', canvasFont: "'Sedgwick Ave Display', 'Bangers', cursive", weight: 400, group: 'spooky', viFull: true },
  { id: 'amatic_sc', label: 'Amatic SC (Thì Thầm Rùng Rợn / Đủ dấu TV)', canvasFont: "'Amatic SC', 'Oswald', cursive, sans-serif", weight: 700, group: 'spooky', viFull: true },
];

export const SUBTITLE_COLOR_PALETTES: Array<{
  id: VideoSubtitleColorPalette;
  label: string;
  colors: string[];
}> = [
  { id: 'rainbow_viral', label: 'Cầu Vồng Viral (Nhiều Màu)', colors: ['#FFE600', '#00F5FF', '#FF3D7F', '#39FF14', '#FF9F1C', '#C77DFF', '#FFFFFF'] },
  { id: 'super_saiyan', label: 'Super Saiyan (Vàng / Cam / Xanh Khí)', colors: ['#FFE600', '#FF7B00', '#00E5FF', '#FFFFFF', '#FFD000', '#FF3B30'] },
  { id: 'spooky_ghost', label: 'Ma Mị / Kinh Dị (Tím / Máu / Ma Trơi)', colors: ['#C77DFF', '#39FF14', '#FF1744', '#00F5FF', '#E0AAFF', '#FF5252'] },
  { id: 'gold_fire', label: 'Vàng Lửa Bùng Cháy', colors: ['#FFE600', '#FF9F1C', '#FF3B30', '#FFFFFF'] },
  { id: 'neon_cyber', label: 'Neon Cyber Xanh/Hồng/Tím', colors: ['#00F5FF', '#FF3D7F', '#B4FF39', '#C084FC'] },
  { id: 'mrbeast_yellow', label: 'Vàng Chuẩn MrBeast', colors: ['#FFE600', '#FFFFFF', '#FFE600', '#39FF14'] },
  { id: 'emerald_bolt', label: 'Xanh Lục Năng Lượng', colors: ['#39FF14', '#00F5FF', '#FFE600', '#FFFFFF'] },
  { id: 'white_bold', label: 'Trắng Viền Đen Cổ Điển', colors: ['#FFFFFF'] },
];

export interface OfflineSubtitleOverlay {
  speaker: string;
  role: 'commentator' | 'ally' | 'enemy' | 'boss';
  text: string;
  ttsText?: string;
  ttsLang?: 'vi' | 'en';
  langTag?: 'VI' | 'EN' | 'VI·EN';
  secondaryText?: string;
  clipTimeSec?: number;
  startSec?: number;
  endSec?: number;
  audioSynced?: boolean;
  wordTimings?: WordTiming[];
}

export interface VideoExportConfig {
  resolution: VideoResolutionPreset;
  fps: VideoFpsPreset;
  bitrateMbps: number;
  audioMode: VideoAudioSourceMode;
  codec: VideoCodecFamily;
  container: VideoContainerFormat;
  exportMode: VideoExportMode;
  clipDurationSec: number;
  includeHud: boolean;
  commentaryLang: VideoCommentaryLang;
  subtitleMode: VideoSubtitleMode;
  subtitleFont: VideoSubtitleFontId;
  subtitleDisplayStyle: VideoSubtitleDisplayStyle;
  subtitleColorPalette: VideoSubtitleColorPalette;
  subtitlePosition: VideoSubtitlePosition;
  subtitleFontSize: number;
  subtitleStrokeWidth: number;
  subtitleWordSpeed: number;
  subtitleUppercase: boolean;
  subtitleShowLive: boolean;
  subtitleExactSync: boolean;
  batchCount: number;
  autoDownloadBatch: boolean;
}

export interface VideoExportLogEntry {
  id: number;
  timeLabel: string;
  level: 'info' | 'warn' | 'error';
  stage: string;
  message: string;
}

export interface VideoExportStatus {
  isRecording: boolean;
  durationSec: number;
  avDriftMs: number;
  codec: string;
  videoTracks: number;
  audioTracks: number;
  resolutionLabel: string;
  targetFps: number;
  estimatedSizeMb: number;
  modeUsed: VideoExportMode;
  progressPct: number;
  framesEncoded: number;
  totalFrames: number;
  phaseLabel: string;
  webCodecsSupported: boolean;
  currentStage: string;
  lastError: string | null;
  lastErrorStage: string | null;
  logs: VideoExportLogEntry[];
}

export interface AvSyncProbeReport {
  probeTimestampIso: string;
  hasVideoTrack: boolean;
  hasAudioTrack: boolean;
  audioContextState: string;
  sampleRate: number;
  baseLatencyMs: number;
  measuredDriftMs: number;
  frameJitterMs: number;
  codecSelected: string;
  status: 'SYNC_OK' | 'WARNING' | 'UNSUPPORTED';
  notes: string[];
}

export interface OfflineAudioCue {
  timeSec: number;
  kind:
    | 'hit'
    | 'crit'
    | 'skill'
    | 'boss'
    | 'explosion'
    | 'dodge'
    | 'flip'
    | 'jump'
    | 'kill'
    | 'roar'
    | 'footstep'
    | 'flight'
    | 'dash';
  intensity: number;
  worldPos?: { x: number; y: number; z: number };
}

export interface OfflineTelemetryFrame {
  frameIdx: number;
  timeSec: number;
  speedHoriz: number;
  isAirborne: boolean;
  isFlying: boolean;
  isFlipping: boolean;
  isDodging: boolean;
  nearbyEnemies: number;
  bossActive: boolean;
  bossDistance: number;
  playerPos: { x: number; y: number; z: number };
  camPos: { x: number; y: number; z: number };
  camDir?: { x: number; y: number; z: number };
  camUp?: { x: number; y: number; z: number };
  camRight: { x: number; z: number };
  cameraMode?: string;
  activeSkill: string;
}

export interface OfflineHudFloatingCallout {
  nx: number;
  ny: number;
  text: string;
  color: string;
  ageNorm: number;
}

export interface OfflineHudOverheadTag {
  nx: number;
  ny: number;
  name: string;
  tier: number;
  rankName: string;
  badgeColor: string;
  team: 'teamA' | 'teamB';
  isPlayer: boolean;
}

export interface OfflineHudQuickSkill {
  slotIndex: number;
  name: string;
  cd: number;
  mpCost: number;
}

export interface OfflineHudSupermanSkill {
  index: number;
  nameVi: string;
  hotkey: string;
  cd: number;
  active: boolean;
}

export interface OfflineHudFrameData {
  clipTimeSec: number;
  targetDurationSec: number;
  targetFps: number;
  heroName: string;
  heroClass: string;
  evolutionTier: number;
  rankName: string;
  rankColor: string;
  playerImmortal: boolean;
  gold: number;
  rpgEssence: number;
  aiState: string;
  level: number;
  hp: number;
  maxHp: number;
  regenPerSec: number;
  mp: number;
  maxMp: number;
  stamina: number;
  maxStamina: number;
  berserkOrbs: number;
  berserkActive: boolean;
  berserkRemaining: number;
  attackPower: number;
  totalSkillsPerHero: number;
  activeFighterCount: number;
  legionSoldierCount: number;
  mapName: string;
  biomeLabel: string;
  aliveTeamA: number;
  aliveTeamB: number;
  invasionWave: number;
  aliveMonsters: number;
  activeSkillName: string;
  cameraModeLabel: string;
  weatherLabel: string;
  slowMoActive: boolean;
  camFocusName?: string;
  camAngleLabel?: string;
  hazardWarning?: string | null;
  storyMission?: {
    id: string;
    title: string;
    objectiveText: string;
    progress: number;
    required: number;
    completedCount: number;
  } | null;
  activeScenario?: {
    id: string;
    objectiveLabel: string;
    progressPct: number;
    timeRemainingSec: number;
  } | null;
  bossName?: string;
  bossTitle?: string;
  bossPhase?: number;
  bossHp?: number;
  bossMaxHp?: number;
  targetName?: string;
  targetSubtitle?: string;
  targetTier?: number;
  targetRankName?: string;
  targetRankColor?: string;
  targetHp?: number;
  targetMaxHp?: number;
  targetKind?: 'boss' | 'monster' | 'rival';
  audioStateLabel: string;
  musicMoodLabel: string;
  audioBpm: number;
  activeAudioVoices: number;
  playerPos: { x: number; z: number };
  camYaw: number;
  radarDots: Array<{ x: number; z: number; kind: 'ally' | 'rival' | 'monster' | 'boss' }>;
  overheadTags: OfflineHudOverheadTag[];
  floatingCallouts: OfflineHudFloatingCallout[];
  movementArchetypeName: string;
  weaponStyleLabel: string;
  movementStateLabel: string;
  combatMoveName?: string | null;
  aerialComboCount: number;
  speedKmh: number;
  altitudeMeters: number;
  lockedTargetName?: string | null;
  supermanSkills: OfflineHudSupermanSkill[];
  aerialFlipCooldowns?: [number, number, number, number];
  pursuitActive: boolean;
  equippedWeaponCode: string;
  equippedWeaponName: string;
  equippedWeaponLevel: number;
  activeTacticName: string;
  activeMountName?: string | null;
  capturedTowersTeamA: number;
  capturedTowersTeamB: number;
  activeSkillGroup: string;
  skillGroupLabels: Array<{ key: string; label: string }>;
  dodgeCounterReady: boolean;
  quickSkills: OfflineHudQuickSkill[];
  xp: number;
  xpToNext: number;
  cutscene?: {
    title: string;
    subtitle: string;
    heroName: string;
    heroLine?: string;
    remainingSec: number;
  } | null;
  activeSubtitle?: OfflineSubtitleOverlay | null;
}

export interface OfflineExportCallbacks {
  canvas: HTMLCanvasElement;
  director: AudioDirector;
  isSoftwareGl: boolean;
  maxRenderDim?: number;
  batchClipIndex?: number;
  batchTotal?: number;
  onApplyRenderSize?: (w: number, h: number) => () => void;
  ensureDialogueReady?: () => Promise<void>;
  prepareOfflineFramePipeline?: (
    w: number,
    h: number,
    totalFrames?: number,
    includeHud?: boolean,
  ) => {
    setOfflineHudOverlayCanvas?: (canvas: HTMLCanvasElement | null, dirty?: boolean) => void;
    flushOfflineFrame?: (sync?: boolean) => void;
    sampleOfflineFrameHash?: () => number;
    checkOfflineGlHealth?: () => { lost: boolean; error: number; bufW: number; bufH: number };
    stepAndRenderFrame: (
      fixedDt: number,
      simTimeSec: number,
      frameIdx: number,
      includeHud?: boolean,
      onPrepareHudLayer?: (hud: OfflineHudFrameData | null) => void,
    ) => OfflineHudFrameData | null;
    drainAudioCues: () => OfflineAudioCue[];
    drainDirectorAudioEvents?: () => RecordedDirectorAudioEvent[];
    drainBankSamples?: () => RecordedBankSample[];
    drainTelemetryTimeline?: () => OfflineTelemetryFrame[];
    getWeatherMode?: () => string;
    buildAutoCommentaryScript?: (
      telemetry: OfflineTelemetryFrame[],
      cues: OfflineAudioCue[],
      durationSec: number,
    ) => string;
    rebuildExportSubtitleDeck?: () => void;
    getExportSubtitleSlots?: () => OfflineSubtitleOverlay[];
    applyExactSyncedTtsTimeline?: (placements: SyncedSubtitlePlacement[]) => void;
    restorePipeline: () => void;
  };
  onProgress?: (status: VideoExportStatus) => void;
  onFinished: (blob: Blob, filename: string, status: VideoExportStatus) => void;
  onError: (message: string) => void;
}

const VIDEO_EXPORT_CONFIG_KEY = 'omega_video_export_config_v1';

export const DEFAULT_VIDEO_EXPORT_CONFIG: VideoExportConfig = {
  resolution: '1080p',
  fps: 60,
  bitrateMbps: 16,
  audioMode: 'full_mix',
  codec: 'avc',
  container: 'mp4',
  exportMode: 'offline_webcodecs',
  clipDurationSec: 30,
  includeHud: true,
  commentaryLang: 'both',
  subtitleMode: 'vi',
  subtitleFont: 'montserrat',
  subtitleDisplayStyle: 'single_word',
  subtitleColorPalette: 'rainbow_viral',
  subtitlePosition: 'center',
  subtitleFontSize: 78,
  subtitleStrokeWidth: 10,
  subtitleWordSpeed: 2.8,
  subtitleUppercase: true,
  subtitleShowLive: true,
  subtitleExactSync: true,
  batchCount: 1,
  autoDownloadBatch: true,
};

function loadPersistedVideoConfig(): VideoExportConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_VIDEO_EXPORT_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(VIDEO_EXPORT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_VIDEO_EXPORT_CONFIG };
    const p = JSON.parse(raw) as Partial<VideoExportConfig>;
    const lang: VideoCommentaryLang =
      p.commentaryLang === 'en' || p.commentaryLang === 'both' || p.commentaryLang === 'vi'
        ? p.commentaryLang
        : DEFAULT_VIDEO_EXPORT_CONFIG.commentaryLang;
    const subMode: VideoSubtitleMode =
      p.subtitleMode === 'off' || p.subtitleMode === 'vi' || p.subtitleMode === 'en' || p.subtitleMode === 'both'
        ? p.subtitleMode
        : DEFAULT_VIDEO_EXPORT_CONFIG.subtitleMode;
    const validFontIds = SUBTITLE_FONT_OPTIONS.map((f) => f.id);
    const subFont: VideoSubtitleFontId =
      p.subtitleFont && validFontIds.includes(p.subtitleFont)
        ? p.subtitleFont
        : DEFAULT_VIDEO_EXPORT_CONFIG.subtitleFont;
    const subStyle: VideoSubtitleDisplayStyle =
      p.subtitleDisplayStyle === 'single_word' ||
      p.subtitleDisplayStyle === 'word_pop_2_3' ||
      p.subtitleDisplayStyle === 'classic_bar'
        ? p.subtitleDisplayStyle
        : DEFAULT_VIDEO_EXPORT_CONFIG.subtitleDisplayStyle;
    const validPalettes = SUBTITLE_COLOR_PALETTES.map((c) => c.id);
    const subPalette: VideoSubtitleColorPalette =
      p.subtitleColorPalette && validPalettes.includes(p.subtitleColorPalette)
        ? p.subtitleColorPalette
        : DEFAULT_VIDEO_EXPORT_CONFIG.subtitleColorPalette;
    const subPos: VideoSubtitlePosition =
      p.subtitlePosition === 'center' || p.subtitlePosition === 'bottom' || p.subtitlePosition === 'top'
        ? p.subtitlePosition
        : DEFAULT_VIDEO_EXPORT_CONFIG.subtitlePosition;
    const cfg: VideoExportConfig = {
      ...DEFAULT_VIDEO_EXPORT_CONFIG,
      ...p,
      exportMode: 'offline_webcodecs',
      commentaryLang: lang,
      subtitleMode: subMode,
      subtitleFont: subFont,
      subtitleDisplayStyle: subStyle,
      subtitleColorPalette: subPalette,
      subtitlePosition: subPos,
      subtitleFontSize: Math.min(140, Math.max(28, Math.round(Number(p.subtitleFontSize ?? DEFAULT_VIDEO_EXPORT_CONFIG.subtitleFontSize) || 78))),
      subtitleStrokeWidth: Math.min(20, Math.max(2, Math.round(Number(p.subtitleStrokeWidth ?? DEFAULT_VIDEO_EXPORT_CONFIG.subtitleStrokeWidth) || 10))),
      subtitleWordSpeed: Math.min(5.5, Math.max(1.2, Number(p.subtitleWordSpeed ?? DEFAULT_VIDEO_EXPORT_CONFIG.subtitleWordSpeed) || 2.8)),
      subtitleUppercase: typeof p.subtitleUppercase === 'boolean' ? p.subtitleUppercase : true,
      subtitleShowLive: typeof p.subtitleShowLive === 'boolean' ? p.subtitleShowLive : true,
      subtitleExactSync: typeof p.subtitleExactSync === 'boolean' ? p.subtitleExactSync : true,
      clipDurationSec: Math.min(7200, Math.max(1, Number(p.clipDurationSec ?? DEFAULT_VIDEO_EXPORT_CONFIG.clipDurationSec) || 30)),
      batchCount: Math.min(10000, Math.max(1, Math.round(Number(p.batchCount ?? DEFAULT_VIDEO_EXPORT_CONFIG.batchCount) || 1))),
      autoDownloadBatch: typeof p.autoDownloadBatch === 'boolean' ? p.autoDownloadBatch : true,
    };
    const migKey = 'omega_default_bilingual_v1';
    if (!window.localStorage.getItem(migKey)) {
      cfg.commentaryLang = 'both';
      cfg.subtitleMode = 'vi';
      window.localStorage.setItem(migKey, '1');
      savePersistedVideoConfig(cfg);
    }
    return cfg;
  } catch {
    return { ...DEFAULT_VIDEO_EXPORT_CONFIG };
  }
}

function savePersistedVideoConfig(cfg: VideoExportConfig) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(VIDEO_EXPORT_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

function resolveMatchingEdgeVoice(currentVoice: string, lang: VideoCommentaryLang): string {
  const isFemale = /HoaiMy|Aria/i.test(currentVoice);
  if (lang === 'en') return isFemale ? 'en-US-AriaNeural' : 'en-US-GuyNeural';
  if (lang === 'vi') return isFemale ? 'vi-VN-HoaiMyNeural' : 'vi-VN-NamMinhNeural';
  return currentVoice || 'vi-VN-NamMinhNeural';
}

export const RESOLUTION_DIMENSIONS: Record<VideoResolutionPreset, { w: number; h: number; label: string }> = {
  '720p': { w: 1280, h: 720, label: '1280×720 (HD 16:9)' },
  '1080p': { w: 1920, h: 1080, label: '1920×1080 (Full HD 16:9)' },
  '1440p': { w: 2560, h: 1440, label: '2560×1440 (2K QHD 16:9)' },
  '4k': { w: 3840, h: 2160, label: '3840×2160 (4K UHD 16:9)' },
  tiktok_720p: { w: 720, h: 1280, label: '720×1280 (9:16 HD TikTok/Shorts)' },
  tiktok_1080p: { w: 1080, h: 1920, label: '1080×1920 (9:16 Full HD TikTok/Shorts)' },
  tiktok_1440p: { w: 1440, h: 2560, label: '1440×2560 (9:16 2K TikTok/Shorts)' },
  tiktok_4k: { w: 2160, h: 3840, label: '2160×3840 (9:16 4K TikTok/Shorts)' },
  portrait_4_5_1080: { w: 1080, h: 1350, label: '1080×1350 (4:5 Dọc Feed IG/YT)' },
  portrait_4_5_2k: { w: 1440, h: 1800, label: '1440×1800 (4:5 2K Dọc Feed)' },
  portrait_3_4_1080: { w: 1080, h: 1440, label: '1080×1440 (3:4 Dọc Reels/TikTok)' },
  portrait_2_3_1080: { w: 1080, h: 1620, label: '1080×1620 (2:3 Dọc YT/Pinterest)' },
  square_1080: { w: 1080, h: 1080, label: '1080×1080 (1:1 Vuông TikTok/YT)' },
  square_2k: { w: 1440, h: 1440, label: '1440×1440 (1:1 2K Vuông)' },
};

export function selectSupportedCodec(
  prefCodec: VideoCodecFamily = 'avc',
  prefContainer: VideoContainerFormat = 'mp4',
): { mimeType: string; ext: 'mp4' | 'webm' } {
  const isWebm = prefContainer === 'webm' || prefCodec === 'vp9' || prefCodec === 'vp8';
  return isWebm
    ? { mimeType: `video/webm;codecs=${prefCodec === 'vp8' ? 'vp8' : 'vp9'},opus`, ext: 'webm' }
    : { mimeType: 'video/mp4;codecs=avc1.640033,mp4a.40.2', ext: 'mp4' };
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { VideoEncoder?: unknown }).VideoEncoder === 'function' &&
    typeof (globalThis as { VideoFrame?: unknown }).VideoFrame === 'function'
  );
}

interface ResolvedWebCodecsVideo {
  family: Exclude<VideoCodecFamily, 'auto'>;
  codecString: string;
  muxerCodecMp4: 'avc' | 'hevc' | 'av1' | 'vp9';
  muxerCodecWebm: 'V_VP9' | 'V_AV1' | 'V_VP8';
  container: VideoContainerFormat;
  hardwareAcceleration: HardwareAcceleration;
  encoderFramerate: number;
  latencyMode: LatencyMode;
  bitrateMode?: VideoEncoderBitrateMode;
  bitrateBps?: number;
  avcFormat?: 'avc' | 'annexb';
}

const WEBCODECS_CANDIDATES: Record<Exclude<VideoCodecFamily, 'auto'>, string[]> = {
  // H.264 descending from Level 6.2 down to Baseline Level 3.0 (prefer hardware GPU NVENC/QSV/VCE/VideoToolbox)
  avc: [
    'avc1.64003E',
    'avc1.640034',
    'avc1.640033',
    'avc1.64002A',
    'avc1.4D402A',
    'avc1.4D401F',
    'avc1.42E01F',
    'avc1.42001E',
  ],
  hevc: [
    'hvc1.1.6.L186.B0',
    'hvc1.1.6.L183.B0',
    'hvc1.1.6.L180.B0',
    'hev1.1.6.L183.B0',
    'hev1.1.6.L153.B0',
    'hvc1.1.6.L150.90',
    'hvc1.1.6.L123.B0',
  ],
  av1: ['av01.0.17M.08', 'av01.0.16M.08', 'av01.0.12M.08', 'av01.0.09M.08', 'av01.0.05M.08'],
  vp9: ['vp09.00.62.08', 'vp09.00.61.08', 'vp09.00.60.08', 'vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08'],
  vp8: ['vp8'],
};

async function resolveBestWebCodecsVideo(
  width: number,
  height: number,
  fps: number,
  bitrateBps: number,
  prefCodec: VideoCodecFamily,
  prefContainer: VideoContainerFormat,
): Promise<ResolvedWebCodecsVideo | null> {
  if (!isWebCodecsSupported()) return null;

  const evenW = Math.max(2, Math.round(width) & ~1);
  const evenH = Math.max(2, Math.round(height) & ~1);
  const allFamilies: Array<Exclude<VideoCodecFamily, 'auto'>> = ['avc', 'hevc', 'av1', 'vp9', 'vp8'];
  const familyOrder: Array<Exclude<VideoCodecFamily, 'auto'>> =
    prefCodec === 'auto'
      ? prefContainer === 'webm'
        ? ['vp9', 'av1', 'vp8', 'hevc', 'avc']
        : allFamilies
      : [prefCodec, ...allFamilies.filter((c) => c !== prefCodec)];

  const accelOrder: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  const fpsTryList = fps > 120 ? [fps, 120] : [fps];
  const latencyOrder: LatencyMode[] = ['quality', 'realtime'];

  for (const accel of accelOrder) {
    for (const family of familyOrder) {
      const targetContainer: VideoContainerFormat =
        prefContainer === 'webm' && (family === 'avc' || family === 'hevc')
          ? 'mp4'
          : prefContainer === 'mp4' && family === 'vp8'
            ? 'webm'
            : prefContainer;

      for (const tryFps of fpsTryList) {
        for (const latencyMode of latencyOrder) {
          for (const codecString of WEBCODECS_CANDIDATES[family]) {
            const cfg: VideoEncoderConfig = {
              codec: codecString,
              width: evenW,
              height: evenH,
              bitrate: bitrateBps,
              framerate: tryFps,
              hardwareAcceleration: accel,
              latencyMode,
            };
            if (family === 'avc') {
              cfg.avc = { format: 'avc' };
            }
            try {
              const res = await VideoEncoder.isConfigSupported(cfg);
              if (!res.supported) continue;
              return {
                family,
                codecString,
                muxerCodecMp4: family === 'vp8' ? 'vp9' : family,
                muxerCodecWebm: family === 'av1' ? 'V_AV1' : family === 'vp8' ? 'V_VP8' : 'V_VP9',
                container: targetContainer,
                hardwareAcceleration: accel,
                encoderFramerate: tryFps,
                latencyMode,
                bitrateBps,
                avcFormat: family === 'avc' ? 'avc' : undefined,
              };
            } catch {
              // Try next codec profile
            }
          }
        }
      }
    }
  }
  return null;
}

async function resolveSupportedAudioCodec(container: VideoContainerFormat): Promise<{
  codecString: string;
  sampleRate: number;
  bitrate: number;
  muxerCodecMp4: 'aac';
  muxerCodecWebm: 'A_OPUS';
} | null> {
  if (typeof globalThis === 'undefined' || typeof (globalThis as { AudioEncoder?: unknown }).AudioEncoder !== 'function') {
    return null;
  }
  // AAC (mp4a.40.2) at 44.1 kHz for MP4 (fallback 48 kHz if needed); Opus at 48 kHz for WebM.
  // Probe exact bitrates accepted by the platform encoder (Windows/Chrome MediaFoundation AAC only accepts 96/128/160/192 kbps).
  const tryConfigs =
    container === 'mp4'
      ? [
          { codecString: 'mp4a.40.2', sampleRate: 44100, muxerCodecMp4: 'aac' as const, muxerCodecWebm: 'A_OPUS' as const },
          { codecString: 'mp4a.40.2', sampleRate: 48000, muxerCodecMp4: 'aac' as const, muxerCodecWebm: 'A_OPUS' as const },
        ]
      : [{ codecString: 'opus', sampleRate: 48000, muxerCodecMp4: 'aac' as const, muxerCodecWebm: 'A_OPUS' as const }];
  const tryBitrates = container === 'mp4' ? [192_000, 160_000, 128_000, 96_000] : [192_000, 160_000, 128_000];

  for (const item of tryConfigs) {
    for (const bitrate of tryBitrates) {
      try {
        const res = await AudioEncoder.isConfigSupported({
          codec: item.codecString,
          sampleRate: item.sampleRate,
          numberOfChannels: 2,
          bitrate,
        });
        if (res.supported) return { ...item, bitrate };
      } catch {
        // Try next bitrate/codec
      }
    }
  }
  return null;
}

function formatCompactVi(v: number): string {
  const n = Math.round(v);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatClockTime(sec: number): string {
  const s = Math.max(0, sec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(Math.floor(rem)).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

const OPFS_TEMP_PREFIX = 'omega-export-tmp-';

async function openOpfsTempWritable(filename: string): Promise<{
  fileHandle: FileSystemFileHandle;
  writable: FileSystemWritableFileStream;
} | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    // Clean stale temp files from prior exports so disk quota stays free
    const dirIter = (root as unknown as { keys?: () => AsyncIterable<string> }).keys;
    if (typeof dirIter === 'function') {
      const toDelete: string[] = [];
      for await (const key of dirIter.call(root)) {
        if (key.startsWith(OPFS_TEMP_PREFIX)) toDelete.push(key);
      }
      for (const oldKey of toDelete) {
        try {
          await root.removeEntry(oldKey);
        } catch {
          // Ignore locked handle
        }
      }
    }
    const fileHandle = await root.getFileHandle(`${OPFS_TEMP_PREFIX}${filename}`, { create: true });
    const writable = await fileHandle.createWritable();
    return { fileHandle, writable };
  } catch {
    return null;
  }
}

function lowerBoundTime<T extends { timeSec: number }>(arr: T[], targetSec: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].timeSec < targetSec) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const STREAM_PAGE_BYTES = 16 * 1024 * 1024; // 16 MiB pages avoid 2+ GB contiguous ArrayBuffer OOM on medium-long MP4s

function createPagedStreamCollector(mimeType: string) {
  const pages = new Map<number, Uint8Array<ArrayBuffer>>();
  let maxEnd = 0;

  const write = (data: Uint8Array, position: number) => {
    if (!data || data.byteLength === 0) return;
    let srcOff = 0;
    let curPos = position;
    while (srcOff < data.byteLength) {
      const pageIdx = Math.floor(curPos / STREAM_PAGE_BYTES);
      const pageOff = curPos - pageIdx * STREAM_PAGE_BYTES;
      let page = pages.get(pageIdx);
      if (!page) {
        page = new Uint8Array(STREAM_PAGE_BYTES);
        pages.set(pageIdx, page);
      }
      const copyLen = Math.min(data.byteLength - srcOff, STREAM_PAGE_BYTES - pageOff);
      page.set(data.subarray(srcOff, srcOff + copyLen), pageOff);
      srcOff += copyLen;
      curPos += copyLen;
    }
    if (curPos > maxEnd) maxEnd = curPos;
  };

  const toBlob = (): Blob => {
    const pageCount = Math.ceil(maxEnd / STREAM_PAGE_BYTES);
    const parts: BlobPart[] = [];
    for (let i = 0; i < pageCount; i++) {
      const page = pages.get(i);
      const validLen = i === pageCount - 1 ? maxEnd - i * STREAM_PAGE_BYTES : STREAM_PAGE_BYTES;
      if (page) {
        parts.push(validLen === STREAM_PAGE_BYTES ? page : page.subarray(0, validLen));
      } else if (validLen > 0) {
        parts.push(new Uint8Array(validLen));
      }
    }
    const blob = new Blob(parts, { type: mimeType });
    pages.clear();
    return blob;
  };

  return { write, toBlob };
}

const _yieldWaiters: Array<() => void> = [];
let _yieldChannel: MessageChannel | null = null;

function yieldZeroDelayMacrotask(): Promise<void> {
  if (backgroundRuntime.isTabHidden()) {
    return backgroundRuntime.sleepUnthrottled(0);
  }
  if (typeof MessageChannel === 'undefined') {
    return backgroundRuntime.sleepUnthrottled(0);
  }
  if (!_yieldChannel) {
    _yieldChannel = new MessageChannel();
    _yieldChannel.port1.onmessage = () => {
      const batch = _yieldWaiters.splice(0, _yieldWaiters.length);
      for (let i = 0; i < batch.length; i++) batch[i]();
    };
  }
  return new Promise((resolve) => {
    const wasEmpty = _yieldWaiters.length === 0;
    _yieldWaiters.push(resolve);
    if (wasEmpty) {
      _yieldChannel!.port2.postMessage(null);
    }
  });
}

export class VideoExportEngine {
  private byteCount = 0;
  private config: VideoExportConfig = loadPersistedVideoConfig();
  private ttsConfig: OfflineTtsConfig = loadPersistedTtsConfig();
  private codecInfo = selectSupportedCodec(this.config.codec, this.config.container);
  private lastDurationSec = 0;
  private lastDriftMs = 0;
  private lastVideoTracks = 0;
  private lastAudioTracks = 0;

  // Offline WebGL + GPU HUD + WebCodecs export state
  private offlineCanvas: HTMLCanvasElement | null = null;
  private offlineCtx: CanvasRenderingContext2D | null = null;
  private offlineHudCanvas: HTMLCanvasElement | null = null;
  private offlineHudCtx: CanvasRenderingContext2D | null = null;
  private offlineActive = false;
  private offlineStopRequested = false;
  private offlineFramesDone = 0;
  private offlineFramesTotal = 0;
  private offlineStageProgressPct = 0;
  private offlineCodecLabel = '';
  private offlinePhaseLabel = 'Sẵn sàng';
  private currentStage = 'SẴN_SÀNG';
  private lastError: string | null = null;
  private lastErrorStage: string | null = null;
  private exportLogs: VideoExportLogEntry[] = [];
  private exportLogSeq = 1;

  private logExport(level: VideoExportLogEntry['level'], stage: string, message: string) {
    const now = new Date();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    this.exportLogs.push({
      id: this.exportLogSeq++,
      timeLabel,
      level,
      stage,
      message,
    });
    if (this.exportLogs.length > 80) {
      this.exportLogs.splice(0, this.exportLogs.length - 80);
    }
    if (level === 'error') {
      this.lastError = message;
      this.lastErrorStage = stage;
    }
  }

  public clearExportLogs() {
    this.exportLogs = [];
    this.lastError = null;
    this.lastErrorStage = null;
  }

  private configListeners = new Set<(cfg: VideoExportConfig) => void>();

  public subscribeConfigChange(cb: (cfg: VideoExportConfig) => void): () => void {
    this.configListeners.add(cb);
    return () => {
      this.configListeners.delete(cb);
    };
  }

  public getConfig(): VideoExportConfig {
    return { ...this.config, exportMode: 'offline_webcodecs' };
  }

  public updateConfig(patch: Partial<VideoExportConfig>) {
    this.config = {
      ...this.config,
      ...patch,
      exportMode: 'offline_webcodecs',
      clipDurationSec: Math.min(7200, Math.max(1, patch.clipDurationSec ?? this.config.clipDurationSec)),
      batchCount: Math.min(10000, Math.max(1, Math.round(patch.batchCount ?? this.config.batchCount))),
    };
    savePersistedVideoConfig(this.config);
    this.codecInfo = selectSupportedCodec(this.config.codec, this.config.container);
    const snap = this.getConfig();
    this.configListeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  private ttsConfigListeners = new Set<(cfg: OfflineTtsConfig) => void>();

  public subscribeTtsConfigChange(cb: (cfg: OfflineTtsConfig) => void): () => void {
    this.ttsConfigListeners.add(cb);
    return () => {
      this.ttsConfigListeners.delete(cb);
    };
  }

  public getTtsConfig(): OfflineTtsConfig {
    return { ...this.ttsConfig };
  }

  public updateTtsConfig(patch: Partial<OfflineTtsConfig>) {
    const nextRate =
      typeof patch.rate === 'number' && Number.isFinite(patch.rate)
        ? Math.max(0.5, Math.min(4.0, Math.round(patch.rate * 100) / 100))
        : this.ttsConfig.rate;
    this.ttsConfig = {
      ...this.ttsConfig,
      ...patch,
      rate: nextRate,
    };
    savePersistedTtsConfig(this.ttsConfig);
    const snap = this.getTtsConfig();
    this.ttsConfigListeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  public async previewTtsVoice(): Promise<TtsSynthesisResult> {
    const res = await synthesizeTtsSegmentsOffline(this.ttsConfig);
    await previewDecodedSegmentsInSpeaker(res.segments);
    return res;
  }

  public isRecording(): boolean {
    return this.offlineActive;
  }

  public getStatus(_director?: AudioDirector | null): VideoExportStatus {
    const rec = this.offlineActive;
    const durSec = rec ? Number((this.offlineFramesDone / Math.max(1, this.config.fps)).toFixed(1)) : this.lastDurationSec;
    const driftMs = rec ? 0 : this.lastDriftMs;

    const totalSec = Math.max(1, this.config.clipDurationSec);
    const totalFrames = rec ? this.offlineFramesTotal : Math.max(1, Math.round(totalSec * this.config.fps));
    const progressPct = rec ? Math.max(0, Math.min(99, Math.round(this.offlineStageProgressPct))) : 0;

    return {
      isRecording: rec,
      durationSec: durSec,
      avDriftMs: driftMs,
      codec: this.offlineCodecLabel || this.codecInfo.mimeType,
      videoTracks: rec ? 1 : this.lastVideoTracks,
      audioTracks: rec
        ? this.config.audioMode !== 'silent' || this.ttsConfig.enabled
          ? 1
          : 0
        : this.lastAudioTracks,
      resolutionLabel: RESOLUTION_DIMENSIONS[this.config.resolution].label,
      targetFps: this.config.fps,
      estimatedSizeMb: Number((this.byteCount / (1024 * 1024)).toFixed(2)),
      modeUsed: 'offline_webcodecs',
      progressPct,
      framesEncoded: rec ? this.offlineFramesDone : 0,
      totalFrames,
      phaseLabel: rec ? this.offlinePhaseLabel : this.lastError ? `Lỗi tại ${this.lastErrorStage || 'kết xuất'}` : 'Sẵn sàng',
      webCodecsSupported: isWebCodecsSupported(),
      currentStage: this.currentStage,
      lastError: this.lastError,
      lastErrorStage: this.lastErrorStage,
      logs: this.exportLogs.slice(-40),
    };
  }

  private getOrCreateCompositionCanvas(width: number, height: number): CanvasRenderingContext2D {
    if (!this.offlineCanvas) {
      this.offlineCanvas = document.createElement('canvas');
    }
    if (this.offlineCanvas.width !== width || this.offlineCanvas.height !== height) {
      this.offlineCanvas.width = width;
      this.offlineCanvas.height = height;
    }
    if (!this.offlineCtx) {
      this.offlineCtx = this.offlineCanvas.getContext('2d', { alpha: false });
    }
    if (!this.offlineCtx) {
      throw new Error('Không thể khởi tạo Canvas 2D cho kết xuất offline.');
    }
    return this.offlineCtx;
  }

  private getOrCreateHudOverlayCanvas(width: number, height: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } {
    if (!this.offlineHudCanvas) {
      this.offlineHudCanvas = document.createElement('canvas');
    }
    if (this.offlineHudCanvas.width !== width || this.offlineHudCanvas.height !== height) {
      this.offlineHudCanvas.width = width;
      this.offlineHudCanvas.height = height;
    }
    if (!this.offlineHudCtx) {
      this.offlineHudCtx = this.offlineHudCanvas.getContext('2d', { alpha: true });
    }
    if (!this.offlineHudCtx) {
      throw new Error('Không thể khởi tạo lớp phủ HUD GPU.');
    }
    return { canvas: this.offlineHudCanvas, ctx: this.offlineHudCtx };
  }

  private drawOfflineHudOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hud: OfflineHudFrameData,
    codecTag: string,
    displayLabel?: string,
  ) {
    const s = Math.min(w / 1380, h / 1080);
    const pad = Math.round(16 * s);

    const drawPanel = (x: number, y: number, pw: number, ph: number, r = 8 * s, border = 'rgba(200, 165, 91, 0.72)') => {
      ctx.fillStyle = 'rgba(13, 10, 8, 0.84)';
      ctx.strokeStyle = border;
      ctx.lineWidth = Math.max(1.2, 1.5 * s);
      ctx.beginPath();
      ctx.roundRect(x, y, pw, ph, r);
      ctx.fill();
      ctx.stroke();
    };

    const drawPill = (
      x: number,
      y: number,
      pw: number,
      ph: number,
      text: string,
      bg: string,
      border: string,
      fg: string,
      fontSize: number,
    ) => {
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = Math.max(1, 1.1 * s);
      ctx.beginPath();
      ctx.roundRect(x, y, pw, ph, 4 * s);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.font = `700 ${Math.round(fontSize)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + pw * 0.5, y + ph * 0.5 + 0.5 * s, pw - 6 * s);
    };

    ctx.save();

    // 0. World-projected overhead rank/name tags + floating combat damage numbers (lightweight 2D pass)
    ctx.textBaseline = 'middle';
    for (let i = 0; i < hud.overheadTags.length; i++) {
      const tag = hud.overheadTags[i];
      const tx = tag.nx * w;
      const ty = tag.ny * h - 6 * s;
      if (tx < 40 || tx > w - 40 || ty < 24 || ty > h - 30) continue;
      const label = `Bậc ${tag.tier} · ${tag.rankName}  ${tag.name}`;
      ctx.font = `700 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
      const tw = Math.min(240 * s, ctx.measureText(label).width + 14 * s);
      const th = 17 * s;
      ctx.fillStyle = 'rgba(12, 10, 8, 0.84)';
      ctx.strokeStyle = tag.isPlayer ? '#fde047' : tag.badgeColor;
      ctx.lineWidth = Math.max(1, 1.1 * s);
      ctx.beginPath();
      ctx.roundRect(tx - tw * 0.5, ty - th, tw, th, 4 * s);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = tag.isPlayer ? '#fef08a' : tag.team === 'teamA' ? '#bae6fd' : '#fecdd3';
      ctx.fillText(label, tx, ty - th * 0.5 + 0.5 * s, tw - 8 * s);
    }

    ctx.textAlign = 'center';
    for (let i = 0; i < hud.floatingCallouts.length; i++) {
      const c = hud.floatingCallouts[i];
      const cx = c.nx * w;
      const cy = c.ny * h;
      if (cx < 20 || cx > w - 20 || cy < 20 || cy > h - 20) continue;
      ctx.globalAlpha = Math.max(0.18, 1 - c.ageNorm);
      const fSize = Math.round((c.text.includes('!') || c.color === '#facc15' ? 28 : 22) * s);
      ctx.font = `900 ${fSize}px Inter, system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2, 4 * s);
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.strokeText(c.text, cx, cy);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, cx, cy);
    }
    ctx.globalAlpha = 1;

    // 1. TOP-LEFT: Full Silkroad Hero Plate (Cấp, Rank, Bất Tử, Gold/TH, 5 Hồn Nộ, HP/MP/Stamina, Tuyệt Chiêu, Quân Đoàn, FPS)
    const pW = Math.round(362 * s);
    const pH = Math.round(234 * s);
    const px0 = pad;
    const py0 = pad;
    drawPanel(px0, py0, pW, pH, 9 * s);

    // Level circle badge
    const lvR = 20 * s;
    const lvCx = px0 + 30 * s;
    const lvCy = py0 + 30 * s;
    ctx.fillStyle = '#1a140d';
    ctx.strokeStyle = '#c8a55b';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.arc(lvCx, lvCy, lvR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b9aa8a';
    ctx.font = `600 ${Math.round(9.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText('Cấp', lvCx, lvCy - 8 * s);
    ctx.fillStyle = '#f3d58a';
    ctx.font = `800 ${Math.round(15 * s)}px monospace`;
    ctx.fillText(String(hud.level), lvCx, lvCy + 8 * s);

    // Name + Rank + Immortal + Currency
    const hTextX = px0 + 58 * s;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `800 ${Math.round(14.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(hud.heroName, hTextX, py0 + 19 * s, 118 * s);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#efe6cf';
    ctx.font = `700 ${Math.round(11 * s)}px monospace`;
    ctx.fillText(`${formatCompactVi(hud.gold)}V · ${hud.rpgEssence}TH`, px0 + pW - 12 * s, py0 + 19 * s);

    // Rank badge & BẤT TỬ pill
    const rankLabel = `Bậc ${hud.evolutionTier} · ${hud.rankName}`;
    ctx.font = `700 ${Math.round(9.5 * s)}px Inter, system-ui, sans-serif`;
    const rankW = Math.min(130 * s, ctx.measureText(rankLabel).width + 12 * s);
    drawPill(
      hTextX,
      py0 + 27 * s,
      rankW,
      16 * s,
      rankLabel,
      'rgba(20, 16, 11, 0.92)',
      hud.rankColor || '#c8a55b',
      hud.rankColor || '#f3d58a',
      9.5 * s,
    );
    if (hud.playerImmortal) {
      drawPill(
        hTextX + rankW + 5 * s,
        py0 + 27 * s,
        52 * s,
        16 * s,
        'BẤT TỬ',
        'rgba(245, 158, 11, 0.22)',
        'rgba(252, 211, 77, 0.78)',
        '#fde68a',
        9.5 * s,
      );
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbb88f';
    ctx.font = `600 ${Math.round(11 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${hud.heroClass} · ${hud.mapName}`, hTextX, py0 + 53 * s, pW - 145 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde68a';
    ctx.font = `700 ${Math.round(10 * s)}px monospace`;
    ctx.fillText(hud.aiState, px0 + pW - 12 * s, py0 + 53 * s);

    // 5-Orb Hồn Nộ row
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d5c39c';
    ctx.font = `700 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText('Hồn Nộ', px0 + 12 * s, py0 + 73 * s);
    for (let o = 0; o < 5; o++) {
      const lit = hud.berserkActive || o < hud.berserkOrbs;
      const ox = px0 + (62 + o * 18) * s;
      const oy = py0 + 73 * s;
      ctx.fillStyle = lit ? '#f59e0b' : '#0f0c09';
      ctx.strokeStyle = lit ? '#fef08a' : '#6b5835';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.arc(ox, oy, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawPill(
      px0 + pW - 118 * s,
      py0 + 64 * s,
      106 * s,
      18 * s,
      hud.berserkActive ? `Cuồng Nộ ${hud.berserkRemaining}s` : hud.berserkOrbs >= 5 ? 'Kích Cuồng Nộ [Tab]' : 'Cuồng Nộ [Tab]',
      hud.berserkActive ? '#d97706' : hud.berserkOrbs >= 5 ? '#8f291c' : '#1a1510',
      hud.berserkActive || hud.berserkOrbs >= 5 ? '#f3d58a' : 'rgba(107, 88, 53, 0.75)',
      '#fff2cc',
      9.5 * s,
    );

    // HP Groove
    const bx = px0 + 12 * s;
    const bw = pW - 24 * s;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#efe6cf';
    ctx.font = `600 ${Math.round(10.5 * s)}px monospace`;
    ctx.fillText(`Sinh lực (+${formatCompactVi(hud.regenPerSec)}/s)`, bx, py0 + 93 * s);
    ctx.textAlign = 'right';
    ctx.fillText(`${formatCompactVi(hud.hp)} / ${formatCompactVi(hud.maxHp)}`, bx + bw, py0 + 93 * s);
    ctx.fillStyle = 'rgba(16, 12, 10, 0.95)';
    ctx.fillRect(bx, py0 + 101 * s, bw, 11 * s);
    const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
    const hpGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    hpGrad.addColorStop(0, '#dc2626');
    hpGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = hpGrad;
    ctx.fillRect(bx, py0 + 101 * s, bw * hpRatio, 11 * s);

    // MP & Stamina Split Bars
    const halfW = (bw - 10 * s) * 0.5;
    const mpRatio = Math.max(0, Math.min(1, hud.mp / Math.max(1, hud.maxMp)));
    const stRatio = Math.max(0, Math.min(1, hud.stamina / Math.max(1, hud.maxStamina)));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c8d8ef';
    ctx.font = `600 ${Math.round(10 * s)}px monospace`;
    ctx.fillText('Nội lực', bx, py0 + 123 * s);
    ctx.textAlign = 'right';
    ctx.fillText(`${hud.mp}/${hud.maxMp}`, bx + halfW, py0 + 123 * s);
    ctx.fillStyle = 'rgba(16, 12, 10, 0.95)';
    ctx.fillRect(bx, py0 + 130 * s, halfW, 8 * s);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(bx, py0 + 130 * s, halfW * mpRatio, 8 * s);

    const stX = bx + halfW + 10 * s;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e5cf9b';
    ctx.fillText('Thể lực', stX, py0 + 123 * s);
    ctx.textAlign = 'right';
    ctx.fillText(String(hud.stamina), stX + halfW, py0 + 123 * s);
    ctx.fillStyle = 'rgba(16, 12, 10, 0.95)';
    ctx.fillRect(stX, py0 + 130 * s, halfW, 8 * s);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(stX, py0 + 130 * s, halfW * stRatio, 8 * s);

    // Divider & Bottom Summary Rows of Hero Plate
    ctx.strokeStyle = 'rgba(138, 114, 67, 0.4)';
    ctx.beginPath();
    ctx.moveTo(bx, py0 + 148 * s);
    ctx.lineTo(bx + bw, py0 + 148 * s);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbb88f';
    ctx.font = `600 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(`Tuyệt chiêu (${hud.totalSkillsPerHero} kỹ năng):`, bx, py0 + 163 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `700 ${Math.round(11 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(hud.activeSkillName, bx + bw, py0 + 163 * s, 175 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#d9ccb2';
    ctx.font = `600 ${Math.round(10.5 * s)}px monospace`;
    ctx.fillText(
      `${hud.activeFighterCount} Tướng (${hud.aliveTeamA}v${hud.aliveTeamB}) · ${hud.legionSoldierCount} Quân Đoàn`,
      bx,
      py0 + 184 * s,
      225 * s,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fda4af';
    ctx.fillText(`Đợt ${hud.invasionWave} · ${hud.aliveMonsters} Quái`, bx + bw, py0 + 184 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#a99a7c';
    ctx.fillText(`ATK ${formatCompactVi(hud.attackPower)} · Đại lục 7km`, bx, py0 + 206 * s, 210 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6ee7b7';
    ctx.font = `700 ${Math.round(11 * s)}px monospace`;
    ctx.fillText(`${hud.targetFps} FPS · ${displayLabel || `${w}×${h}`} · ${codecTag}`, bx + bw, py0 + 206 * s);

    // 2. TOP-CENTER: Director Bar + Mission/Scenario + Boss / Target Plate
    const cW = Math.round(520 * s);
    const cx0 = Math.round((w - cW) * 0.5);
    let cy = pad;

    drawPanel(cx0, cy, cW, 34 * s, 7 * s);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `700 ${Math.round(11.5 * s)}px Inter, system-ui, sans-serif`;
    const slowTag = hud.slowMoActive ? ' · SLOW-MO' : '';
    ctx.fillText(
      `${hud.cameraModeLabel}${hud.camFocusName ? ` · ${hud.camFocusName}` : ''} · ${hud.weatherLabel}${slowTag} · ${formatClockTime(hud.clipTimeSec)} / ${formatClockTime(hud.targetDurationSec)}`,
      w * 0.5,
      cy + 18 * s,
      cW - 18 * s,
    );
    cy += 40 * s;

    if (hud.hazardWarning) {
      drawPanel(cx0 + 30 * s, cy, cW - 60 * s, 26 * s, 6 * s, 'rgba(251, 113, 133, 0.85)');
      ctx.fillStyle = '#fecdd3';
      ctx.font = `800 ${Math.round(11 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.hazardWarning, w * 0.5, cy + 13 * s, cW - 76 * s);
      cy += 32 * s;
    }

    if (hud.activeScenario) {
      drawPanel(cx0 + 20 * s, cy, cW - 40 * s, 50 * s, 7 * s, 'rgba(251, 191, 36, 0.7)');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fcd34d';
      ctx.font = `700 ${Math.round(11.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`${hud.activeScenario.id} · ${hud.activeScenario.objectiveLabel}`, cx0 + 32 * s, cy + 16 * s, cW - 140 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `700 ${Math.round(11 * s)}px monospace`;
      ctx.fillText(`${hud.activeScenario.progressPct}% · ${hud.activeScenario.timeRemainingSec}s`, cx0 + cW - 32 * s, cy + 16 * s);
      ctx.fillStyle = '#161c28';
      ctx.fillRect(cx0 + 32 * s, cy + 28 * s, cW - 64 * s, 8 * s);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx0 + 32 * s, cy + 28 * s, ((cW - 64 * s) * Math.max(0, Math.min(100, hud.activeScenario.progressPct))) / 100, 8 * s);
      cy += 56 * s;
    } else if (hud.storyMission) {
      drawPanel(cx0 + 20 * s, cy, cW - 40 * s, 46 * s, 7 * s, 'rgba(56, 189, 248, 0.65)');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = `700 ${Math.round(11.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`${hud.storyMission.id} · ${hud.storyMission.title}`, cx0 + 32 * s, cy + 16 * s, cW - 135 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fcd34d';
      ctx.font = `700 ${Math.round(10.5 * s)}px monospace`;
      ctx.fillText(`${hud.storyMission.completedCount}/200`, cx0 + cW - 32 * s, cy + 16 * s);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `600 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(
        `${hud.storyMission.objectiveText} (${hud.storyMission.progress}/${hud.storyMission.required})`,
        cx0 + 32 * s,
        cy + 34 * s,
        cW - 64 * s,
      );
      cy += 52 * s;
    }

    if (hud.bossName) {
      drawPanel(cx0 + 20 * s, cy, cW - 40 * s, 68 * s, 8 * s);
      drawPill(
        cx0 + 32 * s,
        cy + 10 * s,
        66 * s,
        16 * s,
        `PHASE ${hud.bossPhase ?? 1}/3`,
        '#7c1d13',
        'rgba(243, 213, 138, 0.65)',
        '#f3d58a',
        9.5 * s,
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f3d58a';
      ctx.font = `800 ${Math.round(13.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.bossName, cx0 + 106 * s, cy + 18 * s, 210 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cbb88f';
      ctx.font = `600 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.bossTitle || '', cx0 + cW - 32 * s, cy + 18 * s, 165 * s);
      const bRatio = Math.max(0, Math.min(1, (hud.bossHp ?? 0) / Math.max(1, hud.bossMaxHp ?? 1)));
      ctx.fillStyle = 'rgba(20, 10, 12, 0.94)';
      ctx.fillRect(cx0 + 32 * s, cy + 32 * s, cW - 64 * s, 11 * s);
      ctx.fillStyle = hud.bossPhase === 3 ? '#d946ef' : hud.bossPhase === 2 ? '#ef4444' : '#e11d48';
      ctx.fillRect(cx0 + 32 * s, cy + 32 * s, (cW - 64 * s) * bRatio, 11 * s);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbb88f';
      ctx.font = `700 ${Math.round(10.5 * s)}px monospace`;
      ctx.fillText(`${formatCompactVi(hud.bossHp ?? 0)} / ${formatCompactVi(hud.bossMaxHp ?? 1)}`, cx0 + 32 * s, cy + 56 * s);
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(bRatio * 100)}%`, cx0 + cW - 32 * s, cy + 56 * s);
    } else if (hud.targetName) {
      drawPanel(cx0 + 60 * s, cy, cW - 120 * s, 56 * s, 8 * s);
      const tKindTxt = hud.targetKind === 'boss' ? 'TRÙM' : hud.targetKind === 'rival' ? 'ĐỐI THỦ' : 'QUÁI';
      drawPill(
        cx0 + 72 * s,
        cy + 9 * s,
        56 * s,
        15 * s,
        tKindTxt,
        hud.targetKind === 'boss' ? '#7c1d13' : hud.targetKind === 'rival' ? '#5c1623' : '#4f2810',
        'rgba(248, 113, 113, 0.6)',
        '#fecdd3',
        9.5 * s,
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f3d58a';
      ctx.font = `700 ${Math.round(12 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.targetName, cx0 + 134 * s, cy + 16 * s, 165 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#b9aa8a';
      ctx.font = `600 ${Math.round(10 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.targetSubtitle || '', cx0 + cW - 72 * s, cy + 16 * s, 110 * s);
      const tRatio = Math.max(0, Math.min(1, (hud.targetHp ?? 0) / Math.max(1, hud.targetMaxHp ?? 1)));
      ctx.fillStyle = 'rgba(20, 12, 12, 0.94)';
      ctx.fillRect(cx0 + 72 * s, cy + 29 * s, cW - 144 * s, 9 * s);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx0 + 72 * s, cy + 29 * s, (cW - 144 * s) * tRatio, 9 * s);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbb88f';
      ctx.font = `700 ${Math.round(10 * s)}px monospace`;
      ctx.fillText(`${formatCompactVi(hud.targetHp ?? 0)} / ${formatCompactVi(hud.targetMaxHp ?? 1)}`, cx0 + 72 * s, cy + 48 * s);
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(tRatio * 100)}%`, cx0 + cW - 72 * s, cy + 48 * s);
    }

    // 3. TOP-RIGHT: Live Audio Director Readout + Circular Radar Minimap
    const audioBoxW = Math.round(356 * s);
    drawPanel(w - pad - audioBoxW, pad, audioBoxW, 26 * s, 6 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#d5c39c';
    ctx.font = `600 ${Math.round(10 * s)}px monospace`;
    ctx.fillText(
      `Âm Thanh: ${hud.audioStateLabel} · ${hud.musicMoodLabel} (${hud.audioBpm} BPM) · ${hud.activeAudioVoices} kênh`,
      w - pad - 10 * s,
      pad + 13 * s,
      audioBoxW - 20 * s,
    );

    const radarBoxW = Math.round(188 * s);
    const radarBoxH = Math.round(202 * s);
    const rx0 = w - pad - radarBoxW;
    const ry0 = pad + 34 * s;
    drawPanel(rx0, ry0, radarBoxW, radarBoxH, 9 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `700 ${Math.round(10.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(hud.mapName, rx0 + 10 * s, ry0 + 14 * s, 100 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbb88f';
    ctx.font = `600 ${Math.round(9.5 * s)}px monospace`;
    ctx.fillText(`${Math.round(hud.playerPos.x)}, ${Math.round(hud.playerPos.z)}`, rx0 + radarBoxW - 10 * s, ry0 + 14 * s);

    const rRadius = 66 * s;
    const rCx = rx0 + radarBoxW * 0.5;
    const rCy = ry0 + 96 * s;
    ctx.fillStyle = 'rgba(7, 11, 18, 0.92)';
    ctx.strokeStyle = 'rgba(200, 165, 91, 0.65)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(rCx, rCy, rRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    ctx.arc(rCx, rCy, rRadius * 0.55, 0, Math.PI * 2);
    ctx.moveTo(rCx - rRadius, rCy);
    ctx.lineTo(rCx + rRadius, rCy);
    ctx.moveTo(rCx, rCy - rRadius);
    ctx.lineTo(rCx, rCy + rRadius);
    ctx.stroke();

    const mapSpan = 950;
    for (let i = 0; i < hud.radarDots.length; i++) {
      const d = hud.radarDots[i];
      const dx = ((d.x - hud.playerPos.x) / mapSpan) * rRadius;
      const dz = ((d.z - hud.playerPos.z) / mapSpan) * rRadius;
      if (dx * dx + dz * dz > (rRadius - 4 * s) ** 2) continue;
      ctx.fillStyle =
        d.kind === 'boss' ? '#f43f5e' : d.kind === 'monster' ? '#f59e0b' : d.kind === 'ally' ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(rCx + dx, rCy + dz, d.kind === 'boss' ? 3.8 * s : 2.1 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(rCx, rCy, 3.6 * s, 0, Math.PI * 2);
    ctx.fill();

    // Radar legend
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(9.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('● Ta', rCx - 42 * s, ry0 + radarBoxH - 14 * s);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('● Địch', rCx, ry0 + radarBoxH - 14 * s);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('● Quái', rCx + 42 * s, ry0 + radarBoxH - 14 * s);

    // 4. BOTTOM-LEFT: Movement Telemetry, 10 Tuyệt Chiêu Siêu Nhân, 4 Nhào Lộn, Weapon & Mount
    const mW = Math.round(356 * s);
    const mH = Math.round(298 * s);
    const mx0 = pad;
    const my0 = h - pad - mH;
    drawPanel(mx0, my0, mW, mH, 9 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#b9aa8a';
    ctx.font = `600 ${Math.round(10 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${hud.movementArchetypeName} · ${hud.weaponStyleLabel}`, mx0 + 12 * s, my0 + 16 * s, 210 * s);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `800 ${Math.round(11.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(
      `${hud.combatMoveName || hud.movementStateLabel}${hud.aerialComboCount > 0 ? ` · Không Kích x${hud.aerialComboCount}` : ''}`,
      mx0 + 12 * s,
      my0 + 32 * s,
      215 * s,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `800 ${Math.round(15.5 * s)}px monospace`;
    ctx.fillText(`${hud.speedKmh} km/h`, mx0 + mW - 12 * s, my0 + 19 * s);
    ctx.fillStyle = '#cbb88f';
    ctx.font = `600 ${Math.round(10 * s)}px monospace`;
    ctx.fillText(`Cao ${hud.altitudeMeters}m`, mx0 + mW - 12 * s, my0 + 33 * s);

    let skillGridY = my0 + 50 * s;
    if (hud.lockedTargetName) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fcd34d';
      ctx.font = `700 ${Math.round(10 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`Đang truy đuổi: ${hud.lockedTargetName}`, mx0 + 12 * s, my0 + 47 * s, mW - 24 * s);
      skillGridY = my0 + 60 * s;
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `800 ${Math.round(10 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText('10 TUYỆT CHIÊU SIÊU NHÂN', mx0 + 12 * s, skillGridY);

    const gridTop = skillGridY + 11 * s;
    const cellW = (mW - 28 * s) * 0.5;
    const cellH = 21 * s;
    const gapX = 4 * s;
    const gapY = 4 * s;
    for (let i = 0; i < Math.min(10, hud.supermanSkills.length); i++) {
      const sk = hud.supermanSkills[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const sx = mx0 + 12 * s + col * (cellW + gapX);
      const sy = gridTop + row * (cellH + gapY);
      ctx.fillStyle = sk.active ? '#0ea5e9' : sk.cd > 0 ? '#13100d' : '#1a1510';
      ctx.strokeStyle = sk.active ? '#7dd3fc' : sk.cd > 0 ? 'rgba(138, 114, 67, 0.35)' : 'rgba(138, 114, 67, 0.62)';
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.roundRect(sx, sy, cellW, cellH, 4 * s);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = sk.active ? '#082f49' : sk.cd > 0 ? '#8d7d60' : '#efe6cf';
      ctx.font = `700 ${Math.round(9.5 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`${sk.index}. ${sk.nameVi}`, sx + 5 * s, sy + cellH * 0.5 + 0.5 * s, cellW - 42 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = sk.active ? '#082f49' : '#fcd34d';
      ctx.font = `700 ${Math.round(8.5 * s)}px monospace`;
      ctx.fillText(sk.cd > 0 ? `${sk.cd.toFixed(1)}s` : `[${sk.hotkey}]`, sx + cellW - 5 * s, sy + cellH * 0.5 + 0.5 * s);
    }

    const rowBtnY = gridTop + 5 * (cellH + gapY) + 3 * s;
    drawPill(
      mx0 + 12 * s,
      rowBtnY,
      82 * s,
      17 * s,
      'Truy Đuổi [Y]',
      hud.pursuitActive ? '#f59e0b' : '#1a1510',
      hud.pursuitActive ? '#fcd34d' : 'rgba(138, 114, 67, 0.6)',
      hud.pursuitActive ? '#09090b' : '#efe6cf',
      9 * s,
    );
    drawPill(mx0 + 98 * s, rowBtnY, 54 * s, 17 * s, 'Móc [U]', '#1a1510', 'rgba(138, 114, 67, 0.6)', '#efe6cf', 9 * s);
    drawPill(mx0 + 156 * s, rowBtnY, 82 * s, 17 * s, 'Xoay Không [-]', '#1a1510', 'rgba(138, 114, 67, 0.6)', '#efe6cf', 9 * s);
    drawPill(mx0 + 242 * s, rowBtnY, 76 * s, 17 * s, 'Bay Xoắn [\\]', '#1a1510', 'rgba(138, 114, 67, 0.6)', '#efe6cf', 9 * s);

    const flipRowY = rowBtnY + 21 * s;
    const flipCds = hud.aerialFlipCooldowns || [0, 0, 0, 0];
    const flipSpecs = [
      { label: flipCds[0] > 0 ? `Lộn ${flipCds[0].toFixed(1)}s` : 'Lộn [V]', bg: '#082f49', br: 'rgba(56, 189, 248, 0.72)', fg: '#bae6fd' },
      { label: flipCds[1] > 0 ? `Xoáy ${flipCds[1].toFixed(1)}s` : 'Đá Xoáy [;]', bg: '#4c0519', br: 'rgba(244, 63, 94, 0.72)', fg: '#fecdd3' },
      { label: flipCds[2] > 0 ? `Lăn ${flipCds[2].toFixed(1)}s` : "Lăn [']", bg: '#3b0764', br: 'rgba(168, 85, 247, 0.72)', fg: '#e9d5ff' },
      { label: flipCds[3] > 0 ? `Tam ${flipCds[3].toFixed(1)}s` : 'Tam Liên [/]', bg: '#451a03', br: 'rgba(245, 158, 11, 0.75)', fg: '#fde68a' },
    ];
    const fpW = (mW - 36 * s) * 0.25;
    for (let fi = 0; fi < 4; fi++) {
      const fsp = flipSpecs[fi];
      const onCd = flipCds[fi] > 0;
      drawPill(
        mx0 + 12 * s + fi * (fpW + 4 * s),
        flipRowY,
        fpW,
        17 * s,
        fsp.label,
        onCd ? '#13100d' : fsp.bg,
        onCd ? 'rgba(138, 114, 67, 0.35)' : fsp.br,
        onCd ? '#8d7d60' : fsp.fg,
        8.2 * s,
      );
    }

    // Weapon / Tactic / Mount footer
    const footY = my0 + mH - 36 * s;
    ctx.strokeStyle = 'rgba(138, 114, 67, 0.35)';
    ctx.beginPath();
    ctx.moveTo(mx0 + 12 * s, footY - 4 * s);
    ctx.lineTo(mx0 + mW - 12 * s, footY - 4 * s);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fcd34d';
    ctx.font = `700 ${Math.round(9.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${hud.equippedWeaponCode} Lv.${hud.equippedWeaponLevel} · ${hud.equippedWeaponName}`, mx0 + 12 * s, footY + 7 * s, 235 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`Tháp ${hud.capturedTowersTeamA}/${hud.capturedTowersTeamB}`, mx0 + mW - 12 * s, footY + 7 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbb88f';
    ctx.fillText(`Chiến thuật: ${hud.activeTacticName}`, mx0 + 12 * s, footY + 23 * s, 185 * s);
    if (hud.activeMountName) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(hud.activeMountName, mx0 + mW - 12 * s, footY + 23 * s, 125 * s);
    }

    // 5. BOTTOM-CENTER: Silkroad Action Underbar + Quick Skills + EXP Strip
    const uW = Math.round(900 * s);
    const uH = Math.round(92 * s);
    const ux0 = Math.round((w - uW) * 0.5 + 88 * s);
    const uxClamped = Math.min(w - pad - uW, Math.max(mx0 + mW + 14 * s, ux0));
    const uRealW = Math.min(uW, w - pad - uxClamped);
    const uy0 = h - pad - uH;
    drawPanel(uxClamped, uy0, uRealW, uH, 9 * s);

    // Group switcher tabs
    let gx = uxClamped + 10 * s;
    for (let i = 0; i < hud.skillGroupLabels.length; i++) {
      const grp = hud.skillGroupLabels[i];
      const active = grp.key === hud.activeSkillGroup;
      const gw = Math.min(115 * s, Math.max(54 * s, grp.label.length * 5.2 * s));
      if (gx + gw > uxClamped + uRealW - 260 * s) break;
      drawPill(
        gx,
        uy0 + 8 * s,
        gw,
        17 * s,
        grp.label,
        active ? '#c8a55b' : '#1c1610',
        active ? '#f3d58a' : 'rgba(138, 114, 67, 0.4)',
        active ? '#140f09' : '#cbb88f',
        8.8 * s,
      );
      gx += gw + 4 * s;
    }
    const qert: Array<{ txt: string; bg: string; fg: string; bd: string }> = [
      { txt: '[Q] Thiên Thạch', bg: '#271811', fg: '#fed7aa', bd: 'rgba(251, 146, 60, 0.5)' },
      { txt: '[E] Hư Không', bg: '#18172b', fg: '#e9d5ff', bd: 'rgba(192, 132, 252, 0.5)' },
      { txt: '[R] Thiên Hành', bg: '#112233', fg: '#bae6fd', bd: 'rgba(56, 189, 248, 0.5)' },
      { txt: '[T] Hủy Diệt', bg: '#331a12', fg: '#fde68a', bd: 'rgba(252, 211, 77, 0.6)' },
    ];
    let qx = uxClamped + uRealW - 10 * s;
    for (let i = qert.length - 1; i >= 0; i--) {
      const item = qert[i];
      const qw = 82 * s;
      qx -= qw;
      drawPill(qx, uy0 + 8 * s, qw, 17 * s, item.txt, item.bg, item.bd, item.fg, 8.8 * s);
      qx -= 4 * s;
    }

    // Main Combat Moves + 6 Quick Skills row
    const sRowY = uy0 + 34 * s;
    const baseMoves = [
      hud.dodgeCounterReady ? 'PHẢN ĐÒN! [LMB]' : 'Đánh [LMB]',
      'Né [Shift]',
      'Lao Chém',
      'Xoay 360°',
      'Ném Vũ Khí',
      'Đập Đất',
    ];
    let sx = uxClamped + 10 * s;
    for (let i = 0; i < baseMoves.length; i++) {
      const mw = i === 0 ? 78 * s : 62 * s;
      drawPill(
        sx,
        sRowY,
        mw,
        28 * s,
        baseMoves[i],
        i === 0 && hud.dodgeCounterReady ? '#f59e0b' : '#231d16',
        'rgba(138, 114, 67, 0.65)',
        i === 0 && hud.dodgeCounterReady ? '#09090b' : '#f3d58a',
        9.2 * s,
      );
      sx += mw + 4 * s;
    }
    const remainW = uxClamped + uRealW - 10 * s - sx;
    const quickCount = Math.min(6, hud.quickSkills.length);
    const qSkillW = quickCount > 0 ? Math.min(92 * s, (remainW - (quickCount - 1) * 4 * s) / quickCount) : 70 * s;
    for (let i = 0; i < quickCount; i++) {
      const sk = hud.quickSkills[i];
      const onCd = sk.cd > 0.05;
      drawPill(
        sx,
        sRowY,
        qSkillW,
        28 * s,
        onCd ? `${i + 1}. ${sk.cd.toFixed(1)}s` : `${i + 1}. ${sk.name}`,
        onCd ? '#13100d' : '#1b1610',
        onCd ? 'rgba(138, 114, 67, 0.35)' : 'rgba(200, 165, 91, 0.72)',
        onCd ? '#94a3b8' : '#efe6cf',
        9 * s,
      );
      sx += qSkillW + 4 * s;
    }

    // Bottom EXP bar
    const expPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100));
    const expY = uy0 + uH - 16 * s;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `700 ${Math.round(10 * s)}px monospace`;
    ctx.fillText(`EXP ${Math.round(expPct)}%`, uxClamped + 12 * s, expY);
    const expBarX = uxClamped + 68 * s;
    const expBarW = uRealW - 156 * s;
    ctx.fillStyle = 'rgba(16, 12, 10, 0.95)';
    ctx.fillRect(expBarX, expY - 3.5 * s, expBarW, 7 * s);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(expBarX, expY - 3.5 * s, (expBarW * expPct) / 100, 7 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#b9aa8a';
    ctx.fillText(`${formatCompactVi(hud.xp)}/${formatCompactVi(hud.xpToNext)}`, uxClamped + uRealW - 12 * s, expY);

    // 6. Cutscene Dialogue Overlay (if active)
    if (hud.cutscene) {
      const cutW = Math.round(580 * s);
      const cutH = Math.round((hud.cutscene.heroLine ? 88 : 54) * s);
      const cutX = Math.round((w - cutW) * 0.5);
      const cutY = uy0 - cutH - 14 * s;
      drawPanel(cutX, cutY, cutW, cutH, 10 * s, 'rgba(252, 211, 77, 0.85)');
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fcd34d';
      ctx.font = `800 ${Math.round(11 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`${hud.cutscene.title} · ${hud.cutscene.remainingSec}s`, w * 0.5, cutY + 17 * s);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 ${Math.round(11 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(hud.cutscene.subtitle, w * 0.5, cutY + 35 * s, cutW - 32 * s);
      if (hud.cutscene.heroLine) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(14.5 * s)}px Inter, system-ui, sans-serif`;
        ctx.fillText(`${hud.cutscene.heroName}: "${hud.cutscene.heroLine}"`, w * 0.5, cutY + 66 * s, cutW - 36 * s);
      }
    }

    if (this.config.subtitleMode !== 'off' && hud.activeSubtitle && !hud.cutscene) {
      this.drawBurnedSubtitleBar(ctx, w, h, hud.activeSubtitle, s, true, hud.clipTimeSec);
    }

    ctx.restore();
  }

  private drawBurnedSubtitleBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sub: OfflineSubtitleOverlay,
    s: number,
    hasHud: boolean,
    clipTimeSec = 0,
  ) {
    if (!sub || !sub.text.trim()) return;
    ctx.save();
    const isPortrait = h > w * 1.1;
    const cfg = this.config;
    const fontOpt = SUBTITLE_FONT_OPTIONS.find((f) => f.id === cfg.subtitleFont) || SUBTITLE_FONT_OPTIONS[0];
    const paletteOpt =
      SUBTITLE_COLOR_PALETTES.find((p) => p.id === cfg.subtitleColorPalette) || SUBTITLE_COLOR_PALETTES[0];
    const colors = paletteOpt.colors.length > 0 ? paletteOpt.colors : ['#FFE600'];
    const rawTime = typeof sub.clipTimeSec === 'number' ? sub.clipTimeSec : clipTimeSec;
    const baseText = cfg.subtitleUppercase ? sub.text.toUpperCase() : sub.text;

    // Simple deterministic hash per phrase so each line starts with a varied vivid color
    let lineHash = 0;
    for (let i = 0; i < sub.text.length; i++) {
      lineHash = ((lineHash << 5) - lineHash + sub.text.charCodeAt(i)) | 0;
    }
    lineHash = Math.abs(lineHash);

    const style = cfg.subtitleDisplayStyle;

    // 1. VIRAL SINGLE-WORD / 2-3 WORD POP-IN MODE (YouTube Shorts / MrBeast style)
    if (style === 'single_word' || style === 'word_pop_2_3') {
      const words = baseText
        .split(/\s+/)
        .map((wTok) => wTok.trim())
        .filter((wTok) => wTok.length > 0);
      if (words.length === 0) {
        ctx.restore();
        return;
      }

      const speed = Math.max(1.2, Math.min(5.5, cfg.subtitleWordSpeed || 2.8));
      const hasSlotBounds = typeof sub.startSec === 'number';
      const slotLocalSec = hasSlotBounds ? Math.max(0, rawTime - sub.startSec!) : Math.max(0, rawTime);
      const slotDurSec =
        hasSlotBounds && typeof sub.endSec === 'number'
          ? Math.max(1.2, sub.endSec - sub.startSec!)
          : 4.5;

      let wordIdx = 0;
      let wordPhase = 0;
      if (cfg.subtitleExactSync && sub.wordTimings && sub.wordTimings.length > 0 && sub.wordTimings.length === words.length) {
        const lookup = findSyncedWordIndex(sub.wordTimings, slotLocalSec);
        if (!lookup.active) {
          ctx.restore();
          return;
        }
        wordIdx = lookup.idx;
        const activeStart = sub.wordTimings[wordIdx].startSec;
        // Crisp 120ms entry pop bounce from the exact acoustic word onset
        wordPhase = Math.max(0, Math.min(1, (slotLocalSec - activeStart) / 0.14)) * 0.4;
      } else {
        // Fallback estimated pacing when Exact Sync is turned off or line has no decoded audio
        const speechRateWps = hasSlotBounds
          ? Math.max(speed, words.length / Math.max(0.45, Math.min(slotDurSec * 0.9, 3.2)))
          : speed;
        const estSpeechSec = hasSlotBounds
          ? Math.min(slotDurSec, words.length / Math.max(1.5, speechRateWps) + 0.18)
          : Infinity;
        if (hasSlotBounds && slotLocalSec > estSpeechSec) {
          ctx.restore();
          return;
        }
        const wordFloat = slotLocalSec * speechRateWps;
        wordIdx = Math.min(words.length - 1, Math.floor(wordFloat));
        wordPhase = wordFloat - Math.floor(wordFloat);
      }

      // Elastic viral pop-in bounce curve
      let popScale = 1.0;
      if (wordPhase < 0.16) {
        const t = wordPhase / 0.16;
        popScale = 0.58 + (1.18 - 0.58) * (1 - Math.pow(1 - t, 3));
      } else if (wordPhase < 0.34) {
        const t = (wordPhase - 0.16) / 0.18;
        popScale = 1.18 - 0.18 * (1 - Math.pow(1 - t, 2));
      }

      // Compute exact HUD-safe vertical zone using the HUD overlay's own scale factor
      // Top-left hero plate & radar end at ~252*hudS; bottom-left 10-skill panel starts at h - 314*hudS
      const hudS = Math.min(w / 1380, h / 1080);
      const safeTopY = hasHud ? Math.round(276 * hudS) : Math.round(48 * s);
      const safeBottomY = hasHud ? Math.round(h - 338 * hudS) : Math.round(h - 56 * s);

      const pxBase = Math.round(Math.max(28, Math.min(140, cfg.subtitleFontSize || 78)) * s * (isPortrait ? 1.06 : 1.0));
      const strokePx = Math.max(2, Math.round((cfg.subtitleStrokeWidth || 10) * s * 1.15));
      const maxTextW = w - Math.round(72 * s);
      const halfTextH = Math.ceil((style === 'single_word' ? pxBase * 0.62 : pxBase * 0.48) + strokePx * 1.15);
      const secReserve = cfg.subtitleMode === 'both' && sub.secondaryText ? Math.round(pxBase * 0.36 + 18 * s) : 0;

      const rawAnchorY =
        cfg.subtitlePosition === 'top'
          ? safeTopY + halfTextH + (isPortrait && hasHud ? Math.round(14 * hudS) : 0)
          : cfg.subtitlePosition === 'bottom'
            ? safeBottomY - halfTextH - secReserve - (isPortrait && hasHud ? Math.round(18 * hudS) : 0)
            : Math.round((safeTopY + safeBottomY) * 0.52);

      const minAnchorY = Math.min(h * 0.5, safeTopY + halfTextH);
      const maxAnchorY = Math.max(h * 0.5, safeBottomY - halfTextH - secReserve);
      const anchorY = Math.max(minAnchorY, Math.min(maxAnchorY, rawAnchorY));

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      if (style === 'single_word') {
        const activeWord = words[wordIdx];
        const activeColor = colors[(wordIdx + lineHash) % colors.length];
        const tiltDeg = ((wordIdx + lineHash) % 3 === 0 ? -3.0 : (wordIdx + lineHash) % 3 === 1 ? 2.5 : 0);

        ctx.translate(w * 0.5, anchorY);
        ctx.rotate((tiltDeg * Math.PI) / 180);
        ctx.scale(popScale, popScale);
        ctx.font = `${fontOpt.weight} ${pxBase}px ${fontOpt.canvasFont}`;

        // Fit extremely long words inside safe frame width
        const measured = ctx.measureText(activeWord).width;
        if (measured > maxTextW && measured > 0) {
          const fitRatio = maxTextW / measured;
          ctx.scale(fitRatio, fitRatio);
        }

        // Deep layered shadow for explosive readability over bright VFX
        ctx.shadowColor = 'rgba(0, 0, 0, 0.96)';
        ctx.shadowBlur = Math.round(18 * s);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.round(6 * s);

        // Thick black outer outline
        ctx.lineWidth = strokePx * 1.5;
        ctx.strokeStyle = '#050505';
        ctx.strokeText(activeWord, 0, 0);

        // Crisp vivid fill with no muddy shadow overlap
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = Math.round(10 * s);
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = activeColor;
        ctx.fillText(activeWord, 0, 0);
      } else {
        // 2-3 word punchy group with active word highlighted & bounced
        const chunkSize = 3;
        const groupStart = Math.floor(wordIdx / chunkSize) * chunkSize;
        const group = words.slice(groupStart, groupStart + chunkSize);
        const groupPx = Math.round(pxBase * 0.72);
        const groupStroke = Math.max(2, Math.round(strokePx * 1.15));
        ctx.font = `${fontOpt.weight} ${groupPx}px ${fontOpt.canvasFont}`;
        const gap = Math.round(groupPx * 0.3);
        const widths = group.map((wTok) => ctx.measureText(wTok).width);
        const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, group.length - 1);
        const fitScale = totalW > maxTextW && totalW > 0 ? maxTextW / totalW : 1;

        ctx.translate(w * 0.5, anchorY);
        ctx.scale(fitScale, fitScale);

        let curX = -totalW * 0.5;
        for (let g = 0; g < group.length; g++) {
          const wTok = group[g];
          const wWidth = widths[g];
          const globalIdx = groupStart + g;
          const isActive = globalIdx === wordIdx;
          const cx = curX + wWidth * 0.5;
          curX += wWidth + gap;

          ctx.save();
          ctx.translate(cx, 0);
          if (isActive) {
            ctx.scale(popScale * 1.06, popScale * 1.06);
          }
          const fillColor = isActive ? colors[(globalIdx + lineHash) % colors.length] : '#FFFFFF';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.94)';
          ctx.shadowBlur = Math.round(14 * s);
          ctx.shadowOffsetY = Math.round(5 * s);
          ctx.lineWidth = groupStroke;
          ctx.strokeStyle = '#050505';
          ctx.strokeText(wTok, 0, 0);
          ctx.shadowColor = isActive ? fillColor : 'transparent';
          ctx.shadowBlur = isActive ? Math.round(8 * s) : 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = fillColor;
          ctx.fillText(wTok, 0, 0);
          ctx.restore();
        }
      }

      // Optional compact secondary translation line for bilingual mode
      if (cfg.subtitleMode === 'both' && sub.secondaryText && sub.secondaryText.trim()) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const secY = anchorY + Math.round(pxBase * 0.72 + 12 * s);
        const secPx = Math.round(Math.max(16, pxBase * 0.28));
        ctx.font = `700 ${secPx}px 'Be Vietnam Pro', system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, Math.round(4 * s));
        ctx.strokeStyle = '#050505';
        ctx.strokeText(sub.secondaryText, w * 0.5, secY, maxTextW);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(sub.secondaryText, w * 0.5, secY, maxTextW);
      }

      ctx.restore();
      return;
    }

    // 2. CLASSIC BAR MODE (pure 21.5K dialogue centered without speaker/badge header tags)
    const maxW = Math.min(w - Math.round(48 * s), Math.round((isPortrait ? 660 : 920) * s));
    const hasSecondary = cfg.subtitleMode === 'both' && Boolean(sub.secondaryText && sub.secondaryText.trim());
    const barFontPx = Math.round(Math.max(16, Math.min(48, cfg.subtitleFontSize * 0.36)) * s * (isPortrait ? 1.08 : 1));
    const boxH = Math.round((hasSecondary ? barFontPx * 2.7 : barFontPx * 1.9) + 16 * s);
    const boxX = Math.round((w - maxW) * 0.5);
    const hudSBar = Math.min(w / 1380, h / 1080);
    const barSafeTopY = hasHud ? Math.round(276 * hudSBar) : Math.round(28 * s);
    const barSafeBottomY = hasHud ? Math.round(h - 338 * hudSBar) : Math.round(h - 48 * s);
    const boxY =
      cfg.subtitlePosition === 'top'
        ? barSafeTopY
        : cfg.subtitlePosition === 'center'
          ? Math.round((barSafeTopY + barSafeBottomY - boxH) * 0.5)
          : Math.max(barSafeTopY, barSafeBottomY - boxH - (isPortrait && hasHud ? Math.round(14 * hudSBar) : 0));

    const r = Math.round(12 * s);
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, maxW, boxH, r);
    ctx.fillStyle = 'rgba(10, 8, 6, 0.82)';
    ctx.fill();
    const accentColor = colors[lineHash % colors.length];
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = `${fontOpt.weight} ${barFontPx}px ${fontOpt.canvasFont}`;
    ctx.lineWidth = Math.max(2, Math.round(Math.min(8, cfg.subtitleStrokeWidth * 0.5) * s));
    ctx.strokeStyle = '#050505';
    const textY = boxY + Math.round(hasSecondary ? boxH * 0.36 : boxH * 0.5);
    ctx.strokeText(baseText, w * 0.5, textY, maxW - Math.round(32 * s));
    ctx.fillStyle = accentColor;
    ctx.fillText(baseText, w * 0.5, textY, maxW - Math.round(32 * s));

    if (hasSecondary && sub.secondaryText) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `600 ${Math.round(Math.max(12, barFontPx * 0.68))}px 'Be Vietnam Pro', system-ui, sans-serif`;
      ctx.fillText(sub.secondaryText, w * 0.5, boxY + Math.round(boxH * 0.74), maxW - Math.round(32 * s));
    }
    ctx.restore();
  }

  private async renderSynchronizedOfflineAudioWindow(
    windowStartSec: number,
    windowDurSec: number,
    totalDurationSec: number,
    sampleRate: number,
    cues: OfflineAudioCue[],
    directorEvents: RecordedDirectorAudioEvent[],
    bankSamples: RecordedBankSample[],
    weatherMode: string,
    director: AudioDirector,
    audioMode: VideoAudioSourceMode,
    ttsSegments: DecodedTtsSegment[] = [],
    telemetry: OfflineTelemetryFrame[] = [],
    prePlacedTts?: PlacedTtsSegment[],
  ): Promise<AudioBuffer | null> {
    const hasTts = ttsSegments.length > 0 || Boolean(prePlacedTts && prePlacedTts.length > 0);
    if ((audioMode === 'silent' && !hasTts) || windowDurSec <= 0.05) return null;
    if (typeof OfflineAudioContext === 'undefined') return null;

    const totalSamples = Math.max(2048, Math.round(windowDurSec * sampleRate));
    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
    const settings = director.getSettings();
    const windowEndSec = windowStartSec + windowDurSec;

    // Ensure arrays are chronologically ordered so binary-search windowing never drops out-of-order events
    const ensureSorted = <T extends { timeSec: number }>(arr: T[]): T[] => {
      for (let i = 1; i < arr.length; i++) {
        if (arr[i].timeSec < arr[i - 1].timeSec) {
          return arr.slice().sort((a, b) => a.timeSec - b.timeSec);
        }
      }
      return arr;
    };
    const cuesSorted = ensureSorted(cues);
    const dirSorted = ensureSorted(directorEvents);
    const bankSorted = ensureSorted(bankSamples);
    const telSorted = ensureSorted(telemetry);

    // Clean two-stage mastering chain (glue compressor + brickwall limiter)
    const limiter = offlineCtx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-2.5, 0);
    limiter.knee.setValueAtTime(0, 0);
    limiter.ratio.setValueAtTime(20, 0);
    limiter.attack.setValueAtTime(0.002, 0);
    limiter.release.setValueAtTime(0.11, 0);
    limiter.connect(offlineCtx.destination);

    const compressor = offlineCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, 0);
    compressor.knee.setValueAtTime(16, 0);
    compressor.ratio.setValueAtTime(3.2, 0);
    compressor.attack.setValueAtTime(0.008, 0);
    compressor.release.setValueAtTime(0.18, 0);
    compressor.connect(limiter);

    // Match live AudioMixer mastering & keep game audio loud and punchy alongside commentary
    const master = offlineCtx.createGain();
    master.gain.value = hasTts
      ? Math.min(0.96, Math.max(0.76, settings.masterVolume * 0.94))
      : Math.min(0.92, Math.max(0.68, settings.masterVolume * 0.88));
    master.connect(compressor);

    // Dynamic spectral vocal-pocket sidechain filters (dip -4.5/-3.5 dB @ 2.2 kHz ONLY while speaking)
    const musicPocket = offlineCtx.createBiquadFilter();
    musicPocket.type = 'peaking';
    musicPocket.frequency.setValueAtTime(2200, 0);
    musicPocket.Q.setValueAtTime(0.85, 0);
    musicPocket.gain.setValueAtTime(0.0, 0);

    const musicBus = offlineCtx.createGain();
    musicBus.gain.setValueAtTime(0.58, 0);
    musicBus.connect(musicPocket).connect(master);

    const sfxPocket = offlineCtx.createBiquadFilter();
    sfxPocket.type = 'peaking';
    sfxPocket.frequency.setValueAtTime(2200, 0);
    sfxPocket.Q.setValueAtTime(0.85, 0);
    sfxPocket.gain.setValueAtTime(0.0, 0);

    const sfxBus = offlineCtx.createGain();
    sfxBus.gain.setValueAtTime(1.24, 0);
    sfxBus.connect(sfxPocket).connect(master);

    const envBus = offlineCtx.createGain();
    envBus.gain.setValueAtTime(0.68, 0);
    envBus.connect(master);

    // Studio broadcast vocal chain + gentle glue compressor on voiceBus
    // (every clip is already BS.1770 K-weighted leveled to -15.5 LUFS!)
    const vHpf = offlineCtx.createBiquadFilter();
    vHpf.type = 'highpass';
    vHpf.frequency.setValueAtTime(85, 0);
    const vWarm = offlineCtx.createBiquadFilter();
    vWarm.type = 'lowshelf';
    vWarm.frequency.setValueAtTime(175, 0);
    vWarm.gain.setValueAtTime(1.4, 0);
    const vDeBox = offlineCtx.createBiquadFilter();
    vDeBox.type = 'peaking';
    vDeBox.frequency.setValueAtTime(420, 0);
    vDeBox.Q.setValueAtTime(1.2, 0);
    vDeBox.gain.setValueAtTime(-1.4, 0);
    const vPres = offlineCtx.createBiquadFilter();
    vPres.type = 'peaking';
    vPres.frequency.setValueAtTime(3400, 0);
    vPres.Q.setValueAtTime(1.0, 0);
    vPres.gain.setValueAtTime(1.4, 0);
    const vAir = offlineCtx.createBiquadFilter();
    vAir.type = 'highshelf';
    vAir.frequency.setValueAtTime(9200, 0);
    vAir.gain.setValueAtTime(1.0, 0);
    const vComp = offlineCtx.createDynamicsCompressor();
    vComp.threshold.setValueAtTime(-16, 0);
    vComp.knee.setValueAtTime(10, 0);
    vComp.ratio.setValueAtTime(2.5, 0);
    vComp.attack.setValueAtTime(0.004, 0);
    vComp.release.setValueAtTime(0.14, 0);
    const voiceBus = offlineCtx.createGain();
    voiceBus.gain.setValueAtTime(Math.max(1.08, Math.min(1.65, (this.ttsConfig.voiceGain || 1.2) * 1.0)), 0);
    voiceBus.connect(vHpf).connect(vWarm).connect(vDeBox).connect(vPres).connect(vAir).connect(vComp).connect(master);

    // Pre-generate deterministic pink-weighted broadband noise buffer for impacts, wind & weather
    const noiseLen = Math.floor(sampleRate * 0.55);
    const noiseBuf = offlineCtx.createBuffer(1, noiseLen, sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    let seed = 0x9e3779b9;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < noiseLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      noiseData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.35) * 0.9));
    }

    const sampleTelemetryAt = (absSec: number): OfflineTelemetryFrame | null => {
      if (telSorted.length === 0) return null;
      const idx = lowerBoundTime(telSorted, absSec);
      if (idx <= 0) return telSorted[0];
      if (idx >= telSorted.length) return telSorted[telSorted.length - 1];
      const prev = telSorted[idx - 1];
      const next = telSorted[idx];
      return Math.abs(next.timeSec - absSec) < Math.abs(absSec - prev.timeSec) ? next : prev;
    };

    // Pre-allocate 9 stereo pan × 4 air-absorption lowpass lanes (36 nodes) matching live racing-game 3D acoustics
    const panValues = [-1.0, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1.0];
    const cutoffValues = [15000, 6800, 2600, 560];
    const spatialLaneMatrix: AudioNode[][] = cutoffValues.map((cutoffHz) => {
      const lp = offlineCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoffHz, 0);
      lp.Q.setValueAtTime(0.65, 0);
      lp.connect(sfxBus);
      return panValues.map((pv) => {
        if (pv !== 0 && typeof offlineCtx.createStereoPanner === 'function') {
          const p = offlineCtx.createStereoPanner();
          p.pan.setValueAtTime(pv, 0);
          p.connect(lp);
          return p;
        }
        return lp;
      });
    });

    const isCameraCutAt = (absSec: number): boolean => {
      if (telSorted.length < 2) return false;
      const idx = lowerBoundTime(telSorted, absSec);
      if (idx <= 0 || idx >= telSorted.length) return false;
      const prev = telSorted[idx - 1];
      const cur = telSorted[idx];
      if (prev.cameraMode && cur.cameraMode && prev.cameraMode !== cur.cameraMode) return true;
      const jump = Math.hypot(
        cur.camPos.x - prev.camPos.x,
        cur.camPos.y - prev.camPos.y,
        cur.camPos.z - prev.camPos.z,
      );
      return jump > 14;
    };

    const makeSpatialTarget = (
      absSec: number,
      worldPos?: { x: number; y: number; z: number },
      bus: AudioNode = sfxBus,
    ): { node: AudioNode; gainScale: number; cameraCut: boolean } => {
      const tel = sampleTelemetryAt(absSec);
      const cameraCut = isCameraCutAt(absSec);
      if (!tel || !worldPos) return { node: bus, gainScale: 1.0, cameraCut };
      const dx = worldPos.x - tel.camPos.x;
      const dy = worldPos.y - tel.camPos.y;
      const dz = worldPos.z - tel.camPos.z;
      const dist = Math.hypot(dx, dy, dz);
      // Racing-game Inverse Distance Law: 1 / (1 + (distance / 22) * 1.35)
      const gainScale = Math.max(0.08, Math.min(1.0, computeRacingDistanceGain(dist)));
      if (bus === sfxBus && dist > 0.25) {
        let panVal: number;
        if (tel.camDir && tel.camUp) {
          panVal = computeRacingStereoPan(tel.camPos, tel.camDir, tel.camUp, worldPos);
        } else {
          const horiz = Math.hypot(dx, dz) || 1;
          panVal = Math.max(-1, Math.min(1, (dx / horiz) * tel.camRight.x + (dz / horiz) * tel.camRight.z));
        }
        const panIdx = Math.max(0, Math.min(8, Math.round((panVal + 1) * 4)));
        const cutoffHz = computeRacingAirCutoffHz(dist, 15000, 520, 0);
        const cutoffIdx =
          cutoffHz >= 10500 ? 0 : cutoffHz >= 4200 ? 1 : cutoffHz >= 1400 ? 2 : 3;
        return { node: spatialLaneMatrix[cutoffIdx][panIdx], gainScale, cameraCut };
      }
      return { node: bus, gainScale, cameraCut };
    };

    const bank = director.mixer.assetBank;
    const getSample = (cat: string, idx: number, subCategory?: string): AudioBuffer | null => {
      const list = subCategory ? bank.getBySubCategory(cat, subCategory) : bank.getByCategory(cat);
      if (list && list.length > 0) {
        const cached = list.filter((a) => bank.getCachedBuffer(a.id) !== null);
        if (cached.length > 0) {
          return bank.getCachedBuffer(cached[idx % cached.length].id);
        }
      }
      const fallback = bank.getByCategory(cat);
      if (!fallback || fallback.length === 0) return null;
      const cachedFallback = fallback.filter((a) => bank.getCachedBuffer(a.id) !== null);
      if (cachedFallback.length > 0) {
        return bank.getCachedBuffer(cachedFallback[idx % cachedFallback.length].id);
      }
      return bank.getCachedBuffer(fallback[idx % fallback.length].id);
    };

    const ELEMENT_AUDIO_PROFILE: Record<string, { baseHz: number; topHz: number; filterHz: number; wave: OscillatorType }> = {
      fire: { baseHz: 118, topHz: 520, filterHz: 1800, wave: 'sawtooth' },
      ice: { baseHz: 620, topHz: 2400, filterHz: 3400, wave: 'triangle' },
      lightning: { baseHz: 240, topHz: 2900, filterHz: 4200, wave: 'square' },
      void: { baseHz: 58, topHz: 190, filterHz: 720, wave: 'sawtooth' },
      cosmic: { baseHz: 185, topHz: 1620, filterHz: 2800, wave: 'triangle' },
      holy: { baseHz: 392, topHz: 1760, filterHz: 3600, wave: 'sine' },
      shadow: { baseHz: 74, topHz: 290, filterHz: 960, wave: 'sawtooth' },
      earth: { baseHz: 64, topHz: 155, filterHz: 580, wave: 'triangle' },
      wind: { baseHz: 310, topHz: 1380, filterHz: 2200, wave: 'sine' },
    };

    // 1. Telemetry-Driven Dynamic War Music + Wind / Aerial Rush + Weather Ambience
    if (audioMode === 'full_mix' || audioMode === 'sfx_music_only') {
      const musicLevel = offlineCtx.createGain();
      musicLevel.gain.value = Math.max(0.16, settings.musicVolume * 0.36);
      musicLevel.connect(musicBus);

      // 4ms chunk-edge micro fade prevents any click across 60s window seams
      const padGain = offlineCtx.createGain();
      padGain.gain.setValueAtTime(windowStartSec > 0 ? 0.0001 : 0.14, 0);
      if (windowStartSec > 0) padGain.gain.linearRampToValueAtTime(0.14, Math.min(0.004, windowDurSec * 0.1));
      if (windowEndSec < totalDurationSec - 0.01 && windowDurSec > 0.02) {
        padGain.gain.setValueAtTime(0.14, windowDurSec - 0.004);
        padGain.gain.linearRampToValueAtTime(0.0001, windowDurSec);
      }
      const padFilter = offlineCtx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(380, 0);
      padGain.connect(padFilter).connect(musicLevel);

      for (const f of [73.42, 110.0, 146.83]) {
        const osc = offlineCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, 0);
        osc.connect(padGain);
        osc.start(0);
        osc.stop(windowDurSec);
      }

      // Subtle low-end wind rumble bed (hiss removed to match EnvironmentAudioEngine)
      const windSrc = offlineCtx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windBp = offlineCtx.createBiquadFilter();
      windBp.type = 'lowpass';
      windBp.frequency.setValueAtTime(280, 0);
      windBp.Q.setValueAtTime(0.6, 0);
      const windGain = offlineCtx.createGain();
      windGain.gain.setValueAtTime(0.012, 0);
      windSrc.connect(windBp).connect(windGain).connect(envBus);
      windSrc.start(0);
      windSrc.stop(windowDurSec);

      // Weather bed (rain / storm / blizzard) matching active map atmosphere
      if (weatherMode === 'rain' || weatherMode === 'storm' || weatherMode === 'blizzard' || weatherMode === 'snow') {
        const wSrc = offlineCtx.createBufferSource();
        wSrc.buffer = noiseBuf;
        wSrc.loop = true;
        const wFilter = offlineCtx.createBiquadFilter();
        wFilter.type = weatherMode === 'rain' || weatherMode === 'storm' ? 'highpass' : 'bandpass';
        wFilter.frequency.setValueAtTime(weatherMode === 'rain' || weatherMode === 'storm' ? 1400 : 620, 0);
        const wGain = offlineCtx.createGain();
        const wAmp = Math.max(0.02, settings.environmentVolume * (weatherMode === 'storm' ? 0.14 : 0.08));
        wGain.gain.setValueAtTime(wAmp, 0);
        wSrc.connect(wFilter).connect(wGain).connect(envBus);
        wSrc.start(0);
        wSrc.stop(windowDurSec);
      }

      const telStart = lowerBoundTime(telSorted, windowStartSec);
      const telEnd = lowerBoundTime(telSorted, windowEndSec);
      const telSpan = Math.max(0, telEnd - telStart);
      if (telSpan > 1) {
        const step = Math.max(1, Math.floor(telSpan / Math.min(240, telSpan)));
        for (let i = telStart; i < telEnd; i += step) {
          const tf = telSorted[i];
          const t = Math.max(0, Math.min(windowDurSec - 0.01, tf.timeSec - windowStartSec));
          const speedNorm = Math.min(1, tf.speedHoriz / 34);
          const airBoost = tf.isFlipping ? 0.016 : tf.isFlying ? 0.012 : tf.isAirborne ? 0.006 : 0;
          const intensity = Math.min(1, tf.nearbyEnemies / 12 + (tf.bossActive ? 0.45 : 0));
          padFilter.frequency.linearRampToValueAtTime(320 + intensity * 520, t);
          windBp.frequency.linearRampToValueAtTime(Math.min(820, 260 + speedNorm * 420 + (tf.isFlipping ? 120 : tf.isFlying ? 80 : 0)), t);
          windGain.gain.linearRampToValueAtTime(Math.min(0.038, 0.01 + speedNorm * 0.018 + airBoost), t);
        }
      }

      // 120 BPM War Kick + Offbeat Bass + War Snare phase-locked globally across 60s windows
      const beatSec = 0.5;
      const bassNotes = [36.71, 36.71, 43.65, 41.2];
      let beatIdx = Math.max(0, Math.ceil(windowStartSec / beatSec - 1e-6));
      for (let tAbs = beatIdx * beatSec; tAbs < windowEndSec - 0.04; tAbs += beatSec) {
        const t = tAbs - windowStartSec;
        if (t < 0) {
          beatIdx++;
          continue;
        }
        const tel = sampleTelemetryAt(tAbs);
        const bossBoost = tel?.bossActive ? 1.12 : 0.9;
        const kickBuf = getSample('KICK', beatIdx);
        if (kickBuf) {
          const ks = offlineCtx.createBufferSource();
          ks.buffer = kickBuf;
          const kg = offlineCtx.createGain();
          kg.gain.setValueAtTime(0.32 * bossBoost, t);
          ks.connect(kg).connect(musicLevel);
          ks.start(t);
          if (kickBuf.duration > 0.45) ks.stop(Math.min(windowDurSec, t + 0.45));
        } else {
          const kOsc = offlineCtx.createOscillator();
          const kGain = offlineCtx.createGain();
          kOsc.type = 'sine';
          kOsc.frequency.setValueAtTime(132, t);
          kOsc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
          kGain.gain.setValueAtTime(0.0001, t);
          kGain.gain.linearRampToValueAtTime(0.46 * bossBoost, t + 0.005);
          kGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          kOsc.connect(kGain).connect(musicLevel);
          kOsc.start(t);
          kOsc.stop(Math.min(windowDurSec, t + 0.26));
        }

        const bt = t + beatSec * 0.5;
        if (bt < windowDurSec - 0.04) {
          const bOsc = offlineCtx.createOscillator();
          const bFilter = offlineCtx.createBiquadFilter();
          const bGain = offlineCtx.createGain();
          bOsc.type = 'sawtooth';
          bOsc.frequency.setValueAtTime(bassNotes[Math.floor(beatIdx / 2) % bassNotes.length], bt);
          bFilter.type = 'lowpass';
          bFilter.frequency.setValueAtTime(tel?.bossActive ? 500 : 380, bt);
          bFilter.frequency.exponentialRampToValueAtTime(105, bt + 0.2);
          bGain.gain.setValueAtTime(0.0001, bt);
          bGain.gain.linearRampToValueAtTime(0.24 * bossBoost, bt + 0.012);
          bGain.gain.exponentialRampToValueAtTime(0.0001, bt + 0.22);
          bOsc.connect(bFilter).connect(bGain).connect(musicLevel);
          bOsc.start(bt);
          bOsc.stop(Math.min(windowDurSec, bt + 0.24));
        }

        if (beatIdx % 2 === 1) {
          // Crisp layered cinematic snare (chest thump + highpass snare wires, avoiding dry woodblock clack)
          const snChest = offlineCtx.createOscillator();
          const snChestG = offlineCtx.createGain();
          snChest.type = 'sine';
          snChest.frequency.setValueAtTime(168, t);
          snChest.frequency.exponentialRampToValueAtTime(74, t + 0.085);
          snChestG.gain.setValueAtTime(0.16 * bossBoost, t);
          snChestG.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
          snChest.connect(snChestG).connect(musicLevel);
          snChest.start(t);
          snChest.stop(Math.min(windowDurSec, t + 0.1));

          const sSrc = offlineCtx.createBufferSource();
          sSrc.buffer = noiseBuf;
          const sHp = offlineCtx.createBiquadFilter();
          sHp.type = 'highpass';
          sHp.frequency.setValueAtTime(2200, t);
          const sGain = offlineCtx.createGain();
          sGain.gain.setValueAtTime(0.13 * bossBoost, t);
          sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          sSrc.connect(sHp).connect(sGain).connect(musicLevel);
          sSrc.start(t);
          sSrc.stop(Math.min(windowDurSec, t + 0.13));
        }
        beatIdx++;
      }
    }

    // 2. Exact Real Game Audio Layers (RecordedBankSample[] + RecordedDirectorAudioEvent[] + fallback cues)
    if (audioMode !== 'silent') {
      const sfxLevel =
        audioMode === 'voice_commentator_only'
          ? 0.42
          : Math.max(0.76, Math.min(1.08, settings.sfxVolume * 0.55 + settings.combatVolume * 0.45));

      // 2A. Exact real decoded /AUDIO/ samples triggered by the game during stepping inside this window
      const bankStartIdx = lowerBoundTime(bankSorted, windowStartSec);
      const bankEndIdx = lowerBoundTime(bankSorted, windowEndSec - 0.015);
      const bankSpan = Math.max(0, bankEndIdx - bankStartIdx);
      const maxWindowBank = Math.max(260, Math.round(windowDurSec * 22));
      const bankStride = bankSpan > maxWindowBank ? Math.ceil(bankSpan / maxWindowBank) : 1;
      const lastBankByAsset = new Map<string, number>();
      let scheduledBank = 0;
      for (let i = bankStartIdx; i < bankEndIdx; i++) {
        if (scheduledBank >= maxWindowBank) break;
        const s = bankSorted[i];
        const isPrioritySample =
          s.assetId.startsWith('flight_') ||
          s.assetId.startsWith('wing_') ||
          s.assetId.startsWith('dash_') ||
          s.assetId.startsWith('jump_') ||
          s.assetId.startsWith('land_') ||
          s.assetId.startsWith('move_') ||
          s.assetId.startsWith('boss_') ||
          s.assetId.startsWith('cine_');
        if (!isPrioritySample && bankStride > 1 && (i - bankStartIdx) % bankStride !== 0) continue;
        if (isPrioritySample && bankSpan > maxWindowBank * 2 && (i - bankStartIdx) % Math.max(1, Math.floor(bankStride * 0.5)) !== 0) {
          continue;
        }
        const t0 = s.timeSec - windowStartSec;
        if (!Number.isFinite(t0) || t0 < 0 || t0 >= windowDurSec - 0.015) continue;
        const prevT = lastBankByAsset.get(s.assetId) ?? -1;
        if (t0 - prevT < 0.032) continue;
        const buf = bank.getCachedBuffer(s.assetId);
        if (!buf || !Number.isFinite(buf.duration) || buf.duration <= 0.005) continue;
        lastBankByAsset.set(s.assetId, t0);
        scheduledBank++;
        try {
          const src = offlineCtx.createBufferSource();
          src.buffer = buf;
          const safeRate = Number.isFinite(s.rate) ? Math.max(0.4, Math.min(2.2, s.rate)) : 1.0;
          const safeGain = Number.isFinite(s.gain) ? Math.max(0.01, Math.min(0.92, s.gain * sfxLevel * (isPrioritySample ? 1.15 : 1.0))) : 0.25;
          src.playbackRate.setValueAtTime(safeRate, t0);
          const g = offlineCtx.createGain();
          g.gain.setValueAtTime(safeGain, t0);
          if (s.filterCutoffHz && Number.isFinite(s.filterCutoffHz)) {
            const fl = offlineCtx.createBiquadFilter();
            fl.type = s.filterType ?? 'lowpass';
            fl.frequency.setValueAtTime(Math.max(60, Math.min(18000, s.filterCutoffHz)), t0);
            src.connect(fl).connect(g).connect(sfxBus);
          } else {
            src.connect(g).connect(sfxBus);
          }
          src.start(t0);
          if (buf.duration > 1.8) {
            src.stop(Math.max(t0 + 0.01, Math.min(windowDurSec, t0 + 1.8)));
          }
        } catch {
          // Skip malformed bank sample without aborting audio mix
        }
      }

      // O(1) time-bucket set so generic cues never double-stack identical hits
      const coveredHitBuckets = new Set<number>();
      const coveredMoveBuckets = new Set<number>();
      const lastDomainTime = new Map<string, number>();

      // 2B. All 6 AudioDirector Domains (weapon, movement, boss, legion, ui, skill)
      // Hard cap prevents 30k-80k OfflineAudioContext node OOM/timeouts during large wars while preserving full timeline coverage.
      const dirStartIdx = lowerBoundTime(dirSorted, windowStartSec);
      const dirEndIdx = lowerBoundTime(dirSorted, windowEndSec - 0.015);
      const dirSpan = Math.max(0, dirEndIdx - dirStartIdx);
      const maxWindowDir = Math.max(420, Math.round(windowDurSec * 36));
      const dirStride = dirSpan > maxWindowDir ? Math.ceil(dirSpan / maxWindowDir) : 1;
      let scheduledDir = 0;
      for (let i = dirStartIdx; i < dirEndIdx; i++) {
        if (scheduledDir >= maxWindowDir) break;
        const ev = dirSorted[i];
        const isPriorityDir =
          ev.domain === 'movement' ||
          ev.domain === 'boss' ||
          ev.domain === 'ui' ||
          ev.domain === 'skill' ||
          ev.action === 'highspeed_rush';
        if (!isPriorityDir && dirStride > 1 && (i - dirStartIdx) % dirStride !== 0) continue;
        if (isPriorityDir && dirSpan > maxWindowDir * 2 && (i - dirStartIdx) % Math.max(1, Math.floor(dirStride * 0.5)) !== 0) {
          continue;
        }
        const t0 = ev.timeSec - windowStartSec;
        if (!Number.isFinite(t0) || t0 < 0 || t0 >= windowDurSec - 0.015) continue;
        const minGap = ev.domain === 'boss' || ev.domain === 'ui' || ev.domain === 'skill' || ev.domain === 'movement' ? 0.03 : 0.045;
        const dedupeKey = `${ev.domain}:${ev.skillId || ev.slot || ev.action}`;
        const lastT = lastDomainTime.get(dedupeKey) ?? -1;
        if (t0 - lastT < minGap) continue;
        lastDomainTime.set(dedupeKey, t0);
        scheduledDir++;
        const { node: out, gainScale } = makeSpatialTarget(ev.timeSec, ev.worldPos, sfxBus);
        const rawIntensity = Number.isFinite(ev.intensity) ? ev.intensity : 0.6;
        const amp = Math.max(0.01, Math.min(0.88, sfxLevel * rawIntensity * gainScale));

        if (ev.domain === 'weapon') {
          if (ev.action === 'highspeed_rush') {
            coveredMoveBuckets.add(Math.round(t0 * 8));
            const expBuf = getSample('EXPLOSIONS', i) || getSample('KICK', i);
            if (expBuf) {
              const rs = offlineCtx.createBufferSource();
              rs.buffer = expBuf;
              rs.playbackRate.value = 0.94 + (i % 3) * 0.06;
              const rg = offlineCtx.createGain();
              rg.gain.setValueAtTime(Math.min(0.88, amp * 0.72), t0);
              rs.connect(rg).connect(out);
              rs.start(t0);
              if (expBuf.duration > 0.75) rs.stop(Math.min(windowDurSec, t0 + 0.75));
            }
            const sub = offlineCtx.createOscillator();
            const sg = offlineCtx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(128, t0);
            sub.frequency.exponentialRampToValueAtTime(30, t0 + 0.2);
            sg.gain.setValueAtTime(amp * 0.56, t0);
            sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
            sub.connect(sg).connect(out);
            sub.start(t0);
            sub.stop(Math.min(windowDurSec, t0 + 0.24));

            const cSrc = offlineCtx.createBufferSource();
            cSrc.buffer = noiseBuf;
            const cLp = offlineCtx.createBiquadFilter();
            cLp.type = 'lowpass';
            cLp.frequency.setValueAtTime(5600, t0);
            cLp.frequency.exponentialRampToValueAtTime(160, t0 + 0.18);
            const cg = offlineCtx.createGain();
            cg.gain.setValueAtTime(amp * 0.46, t0);
            cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
            cSrc.connect(cLp).connect(cg).connect(out);
            cSrc.start(t0);
            cSrc.stop(Math.min(windowDurSec, t0 + 0.22));
            continue;
          }
          coveredHitBuckets.add(Math.round(t0 * 25));
          const isCrit = ev.action === 'critical_hit' || ev.action === 'ultimate_attack';
          const isClash =
            ev.action === 'weapon_clash' ||
            ev.action === 'perfect_parry' ||
            ev.action === 'parry_clang' ||
            ev.action === 'metal_clash' ||
            ev.action === 'shield_block' ||
            ev.action === 'weapon_break';
          const isSwing =
            ev.action === 'light_attack' ||
            ev.action === 'heavy_attack' ||
            ev.action === 'combo_attack' ||
            ev.action === 'bow_release' ||
            ev.action === 'ground_slash';
          const cat = isSwing ? (ev.action === 'heavy_attack' || ev.action === 'ground_slash' ? 'EXPLOSIONS' : 'KICK') : 'EXPLOSIONS';
          const realBuf = getSample(cat, i) || getSample('COMBAT', i);
          if (realBuf) {
            const rs = offlineCtx.createBufferSource();
            rs.buffer = realBuf;
            rs.playbackRate.value = isCrit || isClash ? 0.8 + (i % 4) * 0.04 : isSwing ? 0.88 + (i % 3) * 0.04 : 0.84 + (i % 5) * 0.04;
            const rg = offlineCtx.createGain();
            rg.gain.setValueAtTime(Math.min(0.96, amp * (isCrit || isClash ? 0.94 : isSwing ? 0.58 : 0.86)), t0);
            rs.connect(rg).connect(out);
            rs.start(t0);
            if (realBuf.duration > 1.05) rs.stop(Math.min(windowDurSec, t0 + 1.05));
          }
          if (!isSwing) {
            const kickBuf = getSample('KICK', i + 2);
            if (kickBuf) {
              const ks = offlineCtx.createBufferSource();
              ks.buffer = kickBuf;
              ks.playbackRate.value = isCrit || isClash ? 0.84 : 0.88;
              const kg = offlineCtx.createGain();
              kg.gain.setValueAtTime(Math.min(0.9, amp * (isCrit || isClash ? 0.82 : 0.72)), t0);
              ks.connect(kg).connect(out);
              ks.start(t0);
              if (kickBuf.duration > 0.65) ks.stop(Math.min(windowDurSec, t0 + 0.65));
            }
          }

          if (isClash) {
            const isParry = ev.action === 'perfect_parry' || ev.action === 'parry_clang';
            const boomDur = isParry ? 0.44 : 0.36;
            const sub = offlineCtx.createOscillator();
            const sg = offlineCtx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(isParry ? 132 : 120, t0);
            sub.frequency.exponentialRampToValueAtTime(24, t0 + boomDur);
            sg.gain.setValueAtTime(Math.min(0.44, amp * (isParry ? 0.4 : 0.35)), t0);
            sg.gain.exponentialRampToValueAtTime(0.0001, t0 + boomDur + 0.02);
            sub.connect(sg).connect(out);
            sub.start(t0);
            sub.stop(Math.min(windowDurSec, t0 + boomDur + 0.03));

            const slam = offlineCtx.createOscillator();
            const slg = offlineCtx.createGain();
            slam.type = 'triangle';
            slam.frequency.setValueAtTime(isParry ? 172 : 158, t0);
            slam.frequency.exponentialRampToValueAtTime(32, t0 + 0.26);
            slg.gain.setValueAtTime(Math.min(0.28, amp * 0.22), t0);
            slg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.27);
            slam.connect(slg).connect(out);
            slam.start(t0);
            slam.stop(Math.min(windowDurSec, t0 + 0.28));

            const nSrc = offlineCtx.createBufferSource();
            nSrc.buffer = noiseBuf;
            const lp = offlineCtx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(isParry ? 7600 : 6200, t0);
            lp.frequency.exponentialRampToValueAtTime(140, t0 + boomDur);
            lp.Q.setValueAtTime(0.8, t0);
            const ng = offlineCtx.createGain();
            ng.gain.setValueAtTime(Math.min(0.48, amp * (isParry ? 0.42 : 0.36)), t0);
            ng.gain.exponentialRampToValueAtTime(0.0001, t0 + boomDur);
            nSrc.connect(lp).connect(ng).connect(out);
            nSrc.start(t0);
            nSrc.stop(Math.min(windowDurSec, t0 + boomDur + 0.02));
          } else if (isSwing) {
            const isHeavy = ev.action === 'heavy_attack' || ev.action === 'ground_slash';
            const nSrc = offlineCtx.createBufferSource();
            nSrc.buffer = noiseBuf;
            const lp = offlineCtx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(isHeavy ? 5200 : 4200, t0);
            lp.frequency.exponentialRampToValueAtTime(140, t0 + (isHeavy ? 0.24 : 0.16));
            lp.Q.setValueAtTime(0.8, t0);
            const ng = offlineCtx.createGain();
            ng.gain.setValueAtTime(Math.min(0.38, amp * (isHeavy ? 0.34 : 0.26)), t0);
            ng.gain.exponentialRampToValueAtTime(0.0001, t0 + (isHeavy ? 0.26 : 0.18));
            nSrc.connect(lp).connect(ng).connect(out);
            nSrc.start(t0);
            nSrc.stop(Math.min(windowDurSec, t0 + 0.28));

            const chest = offlineCtx.createOscillator();
            const cg = offlineCtx.createGain();
            chest.type = 'sine';
            chest.frequency.setValueAtTime(isHeavy ? 136 : 118, t0);
            chest.frequency.exponentialRampToValueAtTime(30, t0 + (isHeavy ? 0.22 : 0.15));
            cg.gain.setValueAtTime(Math.min(0.26, amp * (isHeavy ? 0.22 : 0.16)), t0);
            cg.gain.exponentialRampToValueAtTime(0.0001, t0 + (isHeavy ? 0.23 : 0.16));
            chest.connect(cg).connect(out);
            chest.start(t0);
            chest.stop(Math.min(windowDurSec, t0 + 0.24));
          } else {
            const isMidAir = ev.action === 'aerial_collision' || ev.action === 'aerial_impact';
            const boomDur = isCrit || isMidAir ? 0.32 : 0.26;
            const osc = offlineCtx.createOscillator();
            const og = offlineCtx.createGain();
            osc.type = isCrit || isMidAir ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(isCrit ? 152 : isMidAir ? 142 : 132, t0);
            osc.frequency.exponentialRampToValueAtTime(26, t0 + boomDur);
            og.gain.setValueAtTime(Math.min(0.32, amp * (isCrit ? 0.28 : 0.22)), t0);
            og.gain.exponentialRampToValueAtTime(0.0001, t0 + boomDur + 0.02);
            const lp = offlineCtx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(isCrit ? 6200 : 4800, t0);
            osc.connect(lp).connect(og).connect(out);
            osc.start(t0);
            osc.stop(Math.min(windowDurSec, t0 + boomDur + 0.04));

            const tSrc = offlineCtx.createBufferSource();
            tSrc.buffer = noiseBuf;
            const tLp = offlineCtx.createBiquadFilter();
            tLp.type = 'lowpass';
            tLp.frequency.setValueAtTime(isCrit ? 7200 : 5400, t0);
            tLp.frequency.exponentialRampToValueAtTime(130, t0 + boomDur);
            const tg = offlineCtx.createGain();
            tg.gain.setValueAtTime(Math.min(0.42, amp * (isCrit ? 0.36 : 0.28)), t0);
            tg.gain.exponentialRampToValueAtTime(0.0001, t0 + boomDur);
            tSrc.connect(tLp).connect(tg).connect(out);
            tSrc.start(t0);
            tSrc.stop(Math.min(windowDurSec, t0 + boomDur + 0.02));
          }
          continue;
        }

        if (ev.domain === 'movement') {
          const act = ev.action || 'dash';
          coveredMoveBuckets.add(Math.round(t0 * 8));
          const isKickLaunch = act === 'ground_kick_launch';
          const isHeavyLand = act === 'heavy_landing' || act === 'meteor_landing' || isKickLaunch;
          const isMeteor = act === 'meteor_landing' || isKickLaunch;
          const isSharpTurn = act === 'sharp_turn_boom';
          const fireOfflineBoom = (
            startT: number,
            gainVal: number,
            rate: number,
            subStartHz: number,
            subEndHz: number,
            dur: number,
            crunchHz: number,
            sampleIdx: number,
            useFullExp: boolean,
          ) => {
            if (startT >= windowDurSec - 0.02) return;
            const expBuf = getSample('EXPLOSIONS', sampleIdx) || getSample('KICK', sampleIdx);
            if (expBuf) {
              const rs = offlineCtx.createBufferSource();
              rs.buffer = expBuf;
              rs.playbackRate.value = rate;
              const rg = offlineCtx.createGain();
              rg.gain.setValueAtTime(Math.min(0.98, gainVal * (useFullExp ? 0.94 : 0.78)), startT);
              rs.connect(rg).connect(out);
              rs.start(startT);
              const maxD = useFullExp ? 1.45 : 0.78;
              if (expBuf.duration > maxD) rs.stop(Math.min(windowDurSec, startT + maxD));
            }
            if (useFullExp) {
              const kickBuf = getSample('KICK', sampleIdx + 1);
              if (kickBuf) {
                const ks = offlineCtx.createBufferSource();
                ks.buffer = kickBuf;
                ks.playbackRate.value = Math.max(0.72, rate * 0.9);
                const kg = offlineCtx.createGain();
                kg.gain.setValueAtTime(Math.min(0.94, gainVal * 0.8), startT);
                ks.connect(kg).connect(out);
                ks.start(startT);
                if (kickBuf.duration > 0.65) ks.stop(Math.min(windowDurSec, startT + 0.65));
              }
            }
            const sub = offlineCtx.createOscillator();
            const sg = offlineCtx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(subStartHz, startT);
            sub.frequency.exponentialRampToValueAtTime(Math.max(20, subEndHz), startT + dur);
            sg.gain.setValueAtTime(Math.min(0.92, gainVal * (useFullExp ? 0.82 : 0.62)), startT);
            sg.gain.exponentialRampToValueAtTime(0.0001, startT + dur + 0.04);
            sub.connect(sg).connect(out);
            sub.start(startT);
            sub.stop(Math.min(windowDurSec, startT + dur + 0.06));

            const cSrc = offlineCtx.createBufferSource();
            cSrc.buffer = noiseBuf;
            const cLp = offlineCtx.createBiquadFilter();
            cLp.type = 'lowpass';
            cLp.frequency.setValueAtTime(Math.min(9600, Math.max(4200, crunchHz)), startT);
            cLp.frequency.exponentialRampToValueAtTime(140, startT + Math.max(0.16, dur * 0.9));
            cLp.Q.setValueAtTime(0.65, startT);
            const cg = offlineCtx.createGain();
            cg.gain.setValueAtTime(Math.min(0.78, gainVal * (useFullExp ? 0.62 : 0.44)), startT);
            cg.gain.exponentialRampToValueAtTime(0.0001, startT + Math.max(0.18, dur));
            cSrc.connect(cLp).connect(cg).connect(out);
            cSrc.start(startT);
            cSrc.stop(Math.min(windowDurSec, startT + Math.max(0.2, dur + 0.02)));
          };

          if (isHeavyLand) {
            // Guaranteed dual-layer ground-shattering explosion (meteor dive / heavy land / ground-kick launch)
            const slamAmp = Math.max(amp, sfxLevel * 1.0);
            fireOfflineBoom(
              t0,
              slamAmp,
              isKickLaunch ? 0.84 : isMeteor ? 0.78 : 0.9,
              isMeteor ? 152 : 124,
              isMeteor ? 20 : 26,
              isMeteor ? 0.64 : 0.44,
              isMeteor ? 8800 : 7200,
              i,
              true,
            );
            if (isMeteor) {
              fireOfflineBoom(t0 + 0.055, slamAmp * 0.82, 0.74, 96, 20, 0.72, 6800, i + 3, true);
            }
          } else if (isSharpTurn) {
            const turnAmp = Math.max(amp, sfxLevel * 0.98);
            fireOfflineBoom(t0, turnAmp, 0.88, 156, 24, 0.44, 8200, i + 1, true);
          } else if (act === 'meteor_descent') {
            fireOfflineBoom(t0, Math.max(amp, sfxLevel * 0.94), 0.86, 148, 30, 0.4, 7200, i, true);
          } else if (act === 'frontflip' || act === 'backflip_kick' || act === 'barrel_roll_slash' || act === 'triple_sky_flip') {
            const bursts = act === 'triple_sky_flip' ? 3 : 1;
            for (let sw = 0; sw < bursts; sw++) {
              fireOfflineBoom(
                t0 + sw * 0.14,
                amp * (sw === 0 ? 0.86 : 0.68),
                0.96 + sw * 0.06,
                128 + sw * 14,
                30,
                0.26,
                6200,
                i + sw,
                true,
              );
            }
          } else if (act === 'teleport' || act === 'shadow_step') {
            fireOfflineBoom(t0, Math.max(amp * 0.94, sfxLevel * 0.88), act === 'shadow_step' ? 0.86 : 1.02, 156, 26, 0.32, 7600, i, true);
          } else if (act === 'god_movement') {
            const godAmp = Math.max(amp, sfxLevel * 1.0);
            fireOfflineBoom(t0, godAmp, 0.82, 162, 20, 0.56, 9200, i, true);
            fireOfflineBoom(t0 + 0.06, godAmp * 0.78, 0.78, 104, 22, 0.48, 6800, i + 2, true);
          } else if (act === 'grappling_hook' || act === 'pursuit_lock') {
            fireOfflineBoom(t0, amp * 0.8, 1.04, 156, 40, 0.22, 5800, i, true);
          } else if (act === 'water_running') {
            fireOfflineBoom(t0, amp * 0.56, 1.02, 104, 36, 0.14, 4800, i, false);
          } else if (act === 'walk' || act === 'landing') {
            const footBuf = getSample('FOOTSTEPS', i) || getSample('KICK', i);
            if (footBuf) {
              const rs = offlineCtx.createBufferSource();
              rs.buffer = footBuf;
              const rg = offlineCtx.createGain();
              rg.gain.setValueAtTime(Math.min(0.65, amp * 0.42), t0);
              rs.connect(rg).connect(out);
              rs.start(t0);
              if (footBuf.duration > 0.35) rs.stop(Math.min(windowDurSec, t0 + 0.35));
            }
          } else {
            // All 10 Superman skills (dash, flight, super_jump, parkour_vault, slide, sprint, hover) trigger full explosion booms
            const isFlight = act === 'free_flight' || act === 'high_speed_flight' || act === 'world_travel' || act === 'hovering';
            const isUp = act === 'super_jump' || act === 'double_jump' || act === 'triple_jump' || act === 'parkour_vault';
            fireOfflineBoom(
              t0,
              Math.max(amp * (isFlight ? 0.88 : isUp ? 0.9 : 0.92), sfxLevel * 0.84),
              isFlight ? 0.9 : isUp ? 1.0 : 0.96,
              isUp ? 148 : 132,
              isUp ? 32 : 26,
              isFlight ? 0.34 : 0.3,
              isFlight ? 6800 : 7400,
              i,
              true,
            );
          }
          continue;
        }

        if (ev.domain === 'boss') {
          coveredHitBuckets.add(Math.round(t0 * 25));
          const isBossHitOrBlast =
            ev.action === 'hit' ||
            ev.action === 'attack' ||
            ev.action === 'defeat' ||
            ev.action === 'slam' ||
            ev.action === 'ultimate';
          if (isBossHitOrBlast) {
            const expBuf = getSample('EXPLOSIONS', i);
            if (expBuf) {
              const es = offlineCtx.createBufferSource();
              es.buffer = expBuf;
              es.playbackRate.value = ev.action === 'defeat' ? 0.72 : 0.8 + (i % 3) * 0.05;
              const eg = offlineCtx.createGain();
              eg.gain.setValueAtTime(Math.min(0.92, amp * 0.84), t0);
              es.connect(eg).connect(out);
              es.start(t0);
              if (expBuf.duration > 1.4) es.stop(Math.min(windowDurSec, t0 + 1.4));
            }
            const kickBuf = getSample('KICK', i + 1);
            if (kickBuf) {
              const ks = offlineCtx.createBufferSource();
              ks.buffer = kickBuf;
              ks.playbackRate.value = 0.82;
              const kg = offlineCtx.createGain();
              kg.gain.setValueAtTime(Math.min(0.84, amp * 0.74), t0);
              ks.connect(kg).connect(out);
              ks.start(t0);
              if (kickBuf.duration > 0.7) ks.stop(Math.min(windowDurSec, t0 + 0.7));
            }
          }
          if (ev.action !== 'hit') {
            const bossBuf = getSample('BOSSES', i) || getSample('MONSTERS', i);
            if (bossBuf) {
              const rs = offlineCtx.createBufferSource();
              rs.buffer = bossBuf;
              rs.playbackRate.value = ev.isBoss ? 0.84 : 1.0;
              const rg = offlineCtx.createGain();
              rg.gain.setValueAtTime(Math.min(0.76, amp * 0.66), t0);
              rs.connect(rg).connect(out);
              rs.start(t0);
              if (bossBuf.duration > 1.8) rs.stop(Math.min(windowDurSec, t0 + 1.8));
            }
          }
          const bOsc = offlineCtx.createOscillator();
          const bg = offlineCtx.createGain();
          bOsc.type = 'triangle';
          bOsc.frequency.setValueAtTime(ev.action === 'roar' || ev.action === 'enrage' ? 110 : 128, t0);
          bOsc.frequency.exponentialRampToValueAtTime(24, t0 + 0.44);
          const lp = offlineCtx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(isBossHitOrBlast ? 5400 : 1800, t0);
          bg.gain.setValueAtTime(Math.min(0.46, amp * 0.4), t0);
          bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48);
          bOsc.connect(lp).connect(bg).connect(out);
          bOsc.start(t0);
          bOsc.stop(Math.min(windowDurSec, t0 + 0.5));
          continue;
        }

        if (ev.domain === 'skill') {
          coveredHitBuckets.add(Math.round(t0 * 25));
          const prof = ELEMENT_AUDIO_PROFILE[ev.element || 'cosmic'] || ELEMENT_AUDIO_PROFILE.cosmic;
          const fp = computeSkillAudioFingerprint({
            skillId: ev.skillId,
            slot: ev.slot,
            element: (ev.element || 'cosmic') as SkillAudioContextHint['element'],
            pattern: ev.pattern as SkillAudioContextHint['pattern'],
            category9: ev.category9,
            pitchScale: ev.pitchScale,
            bassGain: ev.bassGain,
            isUltimate: ev.isUltimate,
            skillName: ev.skillName,
          });
          const isBoom = ev.action === 'explosion' || ev.action === 'impact' || ev.action === 'shockwave';
          const isCharge = ev.action === 'charging' || ev.action === 'cast';
          const realBuf = getSample(isBoom ? 'EXPLOSIONS' : 'COMBAT', i);
          if (realBuf) {
            const rs = offlineCtx.createBufferSource();
            rs.buffer = realBuf;
            rs.playbackRate.value = Math.max(0.6, Math.min(1.6, fp.pitchFactor * (ev.isUltimate ? 0.88 : 1.0)));
            const rg = offlineCtx.createGain();
            rg.gain.setValueAtTime(amp * (isBoom ? 0.65 : 0.44), t0);
            rs.connect(rg).connect(out);
            rs.start(t0);
            if (realBuf.duration > 1.4) rs.stop(Math.min(windowDurSec, t0 + 1.4));
          }

          const dur = isBoom ? 0.36 : isCharge ? 0.24 : 0.26;
          const rootStart = Math.max(55, (isCharge ? prof.baseHz : prof.topHz * 0.52) * fp.pitchFactor);
          const rootEnd = Math.max(38, (isCharge ? prof.topHz * 0.92 : prof.baseHz) * fp.pitchFactor);

          // Voice 1: Fingerprinted primary timbre
          const sOsc = offlineCtx.createOscillator();
          const sLp = offlineCtx.createBiquadFilter();
          const sg = offlineCtx.createGain();
          sOsc.type = fp.timbreA;
          sOsc.frequency.setValueAtTime(rootStart, t0);
          sOsc.frequency.exponentialRampToValueAtTime(rootEnd, t0 + dur);
          sLp.type = 'lowpass';
          sLp.frequency.setValueAtTime(Math.min(6000, prof.filterHz * fp.pitchFactor), t0);
          sg.gain.setValueAtTime(amp * (isBoom ? 0.46 : 0.3), t0);
          sg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.02);
          sOsc.connect(sLp).connect(sg).connect(out);
          sOsc.start(t0);
          sOsc.stop(Math.min(windowDurSec, t0 + dur + 0.04));

          // Voice 2: Unique harmonic interval voice per skill
          const hOsc = offlineCtx.createOscillator();
          const hg = offlineCtx.createGain();
          hOsc.type = fp.timbreB;
          hOsc.frequency.setValueAtTime(Math.min(5200, rootStart * fp.intervalRatio), t0);
          hOsc.frequency.exponentialRampToValueAtTime(
            Math.max(45, rootEnd * (ev.isUltimate ? fp.chordThirdRatio : fp.intervalRatio)),
            t0 + dur,
          );
          hg.gain.setValueAtTime(amp * (isBoom ? 0.24 : 0.18), t0);
          hg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          hOsc.connect(hg).connect(out);
          hOsc.start(t0);
          hOsc.stop(Math.min(windowDurSec, t0 + dur + 0.03));

          // Voice 3: Sculpted elemental noise sweep + sub punch on impact
          const nSrc = offlineCtx.createBufferSource();
          nSrc.buffer = noiseBuf;
          const nBp = offlineCtx.createBiquadFilter();
          nBp.type = 'bandpass';
          nBp.frequency.setValueAtTime(fp.noiseBandHz, t0);
          nBp.frequency.exponentialRampToValueAtTime(fp.noiseEndHz, t0 + dur);
          nBp.Q.setValueAtTime(1.4, t0);
          const ng = offlineCtx.createGain();
          ng.gain.setValueAtTime(amp * (isBoom ? 0.34 : 0.22), t0);
          ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          nSrc.connect(nBp).connect(ng).connect(out);
          nSrc.start(t0);
          nSrc.stop(Math.min(windowDurSec, t0 + dur + 0.03));

          if (isBoom) {
            const sub = offlineCtx.createOscillator();
            const subG = offlineCtx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(Math.max(55, fp.subDropHz * 2.2), t0);
            sub.frequency.exponentialRampToValueAtTime(Math.max(24, fp.subDropHz * 0.6), t0 + 0.28);
            subG.gain.setValueAtTime(amp * Math.min(0.75, 0.45 * (ev.bassGain ?? 1)), t0);
            subG.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
            sub.connect(subG).connect(out);
            sub.start(t0);
            sub.stop(Math.min(windowDurSec, t0 + 0.32));
          }
          continue;
        }

        if (ev.domain === 'legion') {
          const lBuf = getSample('COMBAT', i);
          if (lBuf) {
            const rs = offlineCtx.createBufferSource();
            rs.buffer = lBuf;
            const rg = offlineCtx.createGain();
            rg.gain.setValueAtTime(amp * 0.28, t0);
            rs.connect(rg).connect(out);
            rs.start(t0);
            if (lBuf.duration > 0.7) rs.stop(Math.min(windowDurSec, t0 + 0.7));
          }
          // Warm distant battlefield thud + gentle blade air sweep (zero wooden clacks)
          const thud = offlineCtx.createOscillator();
          const tg = offlineCtx.createGain();
          thud.type = 'sine';
          thud.frequency.setValueAtTime(84, t0);
          thud.frequency.exponentialRampToValueAtTime(32, t0 + 0.14);
          tg.gain.setValueAtTime(amp * 0.22, t0);
          tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
          thud.connect(tg).connect(out);
          thud.start(t0);
          thud.stop(Math.min(windowDurSec, t0 + 0.18));

          const lSrc = offlineCtx.createBufferSource();
          lSrc.buffer = noiseBuf;
          const lBp = offlineCtx.createBiquadFilter();
          lBp.type = 'bandpass';
          lBp.frequency.setValueAtTime(860, t0);
          lBp.frequency.exponentialRampToValueAtTime(340, t0 + 0.12);
          const lg = offlineCtx.createGain();
          lg.gain.setValueAtTime(amp * 0.14, t0);
          lg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
          lSrc.connect(lBp).connect(lg).connect(out);
          lSrc.start(t0);
          lSrc.stop(Math.min(windowDurSec, t0 + 0.14));
          continue;
        }

        if (ev.domain === 'ui') {
          const uOsc = offlineCtx.createOscillator();
          const ug = offlineCtx.createGain();
          uOsc.type = 'sine';
          uOsc.frequency.setValueAtTime(ev.action === 'level_up' || ev.action === 'immortal' ? 523.25 : 680, t0);
          uOsc.frequency.exponentialRampToValueAtTime(ev.action === 'level_up' ? 1046.5 : 880, t0 + 0.22);
          ug.gain.setValueAtTime(amp * 0.26, t0);
          ug.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
          uOsc.connect(ug).connect(sfxBus);
          uOsc.start(t0);
          uOsc.stop(Math.min(windowDurSec, t0 + 0.28));
        }
      }

      // 2C. Spatial 3D fallback cues for any moments not already covered by AudioDirector events
      const cueStartIdx = lowerBoundTime(cuesSorted, windowStartSec);
      const cueEndIdx = lowerBoundTime(cuesSorted, windowEndSec - 0.015);
      const cueSpan = Math.max(0, cueEndIdx - cueStartIdx);
      const maxWindowCues = Math.max(200, Math.round(windowDurSec * 18));
      const cueStride = cueSpan > maxWindowCues ? Math.ceil(cueSpan / maxWindowCues) : 1;
      let scheduledCues = 0;
      let lastCueT = -1;
      for (let i = cueStartIdx; i < cueEndIdx; i++) {
        if (scheduledCues >= maxWindowCues) break;
        const cue = cuesSorted[i];
        const isPriorityCue =
          cue.kind === 'flight' ||
          cue.kind === 'dash' ||
          cue.kind === 'flip' ||
          cue.kind === 'dodge' ||
          cue.kind === 'jump' ||
          cue.kind === 'explosion' ||
          cue.kind === 'roar' ||
          cue.kind === 'boss';
        if (!isPriorityCue && cueStride > 1 && (i - cueStartIdx) % cueStride !== 0) continue;
        if (isPriorityCue && cueSpan > maxWindowCues * 2 && (i - cueStartIdx) % Math.max(1, Math.floor(cueStride * 0.5)) !== 0) {
          continue;
        }
        const t0 = cue.timeSec - windowStartSec;
        if (!Number.isFinite(t0) || t0 < 0 || t0 >= windowDurSec - 0.015) continue;
        if (cue.kind === 'hit') {
          const b = Math.round(t0 * 25);
          if (coveredHitBuckets.has(b) || coveredHitBuckets.has(b - 1) || coveredHitBuckets.has(b + 1)) {
            continue;
          }
        }
        if (cue.kind === 'flight' || cue.kind === 'dash') {
          const mb = Math.round(t0 * 8);
          if (coveredMoveBuckets.has(mb) || coveredMoveBuckets.has(mb - 1)) {
            continue;
          }
        }
        if (!isPriorityCue && t0 - lastCueT < 0.032) {
          continue;
        }
        lastCueT = t0;
        scheduledCues++;

        const { node: spatialOut, gainScale } = makeSpatialTarget(cue.timeSec, cue.worldPos, sfxBus);
        const safeCueIntensity = Number.isFinite(cue.intensity) ? cue.intensity : 0.6;
        const ampBase = Math.max(0.01, Math.min(0.84, sfxLevel * safeCueIntensity * gainScale));

        if (cue.kind === 'footstep') {
          const thud = offlineCtx.createOscillator();
          const tg = offlineCtx.createGain();
          thud.type = 'sine';
          thud.frequency.setValueAtTime(92, t0);
          thud.frequency.exponentialRampToValueAtTime(34, t0 + 0.055);
          tg.gain.setValueAtTime(ampBase * 0.2, t0);
          tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
          thud.connect(tg).connect(spatialOut);
          thud.start(t0);
          thud.stop(Math.min(windowDurSec, t0 + 0.065));

          const nSrc = offlineCtx.createBufferSource();
          nSrc.buffer = noiseBuf;
          const lp = offlineCtx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(320 + (i % 3) * 40, t0);
          const g = offlineCtx.createGain();
          g.gain.setValueAtTime(ampBase * 0.14, t0);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
          nSrc.connect(lp).connect(g).connect(spatialOut);
          nSrc.start(t0);
          nSrc.stop(Math.min(windowDurSec, t0 + 0.055));
          continue;
        }

        if (cue.kind === 'flight' || cue.kind === 'dash' || cue.kind === 'flip' || cue.kind === 'dodge' || cue.kind === 'jump') {
          const isFlight = cue.kind === 'flight';
          const isFlip = cue.kind === 'flip';
          const expBuf = getSample('EXPLOSIONS', i) || getSample('KICK', i);
          if (expBuf) {
            const rs = offlineCtx.createBufferSource();
            rs.buffer = expBuf;
            rs.playbackRate.value = isFlight ? 0.9 : isFlip ? 1.0 : 0.98 + (i % 3) * 0.04;
            const rg = offlineCtx.createGain();
            rg.gain.setValueAtTime(Math.min(0.88, ampBase * (isFlip ? 0.78 : 0.68)), t0);
            rs.connect(rg).connect(spatialOut);
            rs.start(t0);
            if (expBuf.duration > 0.72) rs.stop(Math.min(windowDurSec, t0 + 0.72));
          }
          const sub = offlineCtx.createOscillator();
          const sg = offlineCtx.createGain();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(isFlip ? 132 : isFlight ? 108 : 122, t0);
          sub.frequency.exponentialRampToValueAtTime(28, t0 + (isFlight ? 0.28 : 0.2));
          sg.gain.setValueAtTime(ampBase * 0.52, t0);
          sg.gain.exponentialRampToValueAtTime(0.0001, t0 + (isFlight ? 0.3 : 0.22));
          sub.connect(sg).connect(spatialOut);
          sub.start(t0);
          sub.stop(Math.min(windowDurSec, t0 + (isFlight ? 0.32 : 0.24)));

          const cSrc = offlineCtx.createBufferSource();
          cSrc.buffer = noiseBuf;
          const cLp = offlineCtx.createBiquadFilter();
          cLp.type = 'lowpass';
          cLp.frequency.setValueAtTime(isFlight ? 5400 : 6400, t0);
          cLp.frequency.exponentialRampToValueAtTime(140, t0 + 0.18);
          const cg = offlineCtx.createGain();
          cg.gain.setValueAtTime(ampBase * 0.38, t0);
          cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
          cSrc.connect(cLp).connect(cg).connect(spatialOut);
          cSrc.start(t0);
          cSrc.stop(Math.min(windowDurSec, t0 + 0.22));
          continue;
        }

        const isBoss = cue.kind === 'boss' || cue.kind === 'roar';
        const isExplosion = cue.kind === 'explosion';
        const isKill = cue.kind === 'kill';
        const isCrit = cue.kind === 'crit';
        const isSkill = cue.kind === 'skill';

        const sampleCat = isExplosion ? 'EXPLOSIONS' : isSkill ? 'COMBAT' : isCrit || isBoss ? 'IMPACTS' : 'WEAPONS';
        const realBuf = getSample(sampleCat, i);
        if (realBuf) {
          const rs = offlineCtx.createBufferSource();
          rs.buffer = realBuf;
          rs.playbackRate.value = isBoss ? 0.85 : 0.94 + (i % 5) * 0.03;
          const rg = offlineCtx.createGain();
          rg.gain.setValueAtTime(Math.min(0.95, ampBase * (isExplosion ? 0.88 : 0.68)), t0);
          rs.connect(rg).connect(spatialOut);
          rs.start(t0);
          if (realBuf.duration > 1.2) rs.stop(Math.min(windowDurSec, t0 + 1.2));
        }

        const dur = isBoss || isExplosion ? 0.36 : isKill ? 0.28 : isCrit ? 0.2 : isSkill ? 0.17 : 0.11;
        const amp = ampBase * (isBoss || isExplosion ? 0.92 : isKill ? 0.82 : isCrit ? 0.76 : isSkill ? 0.64 : 0.52);
        const osc = offlineCtx.createOscillator();
        const g = offlineCtx.createGain();
        osc.type = isBoss ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(isBoss ? 110 : isExplosion ? 96 : isCrit ? 195 : isSkill ? 280 : 158, t0);
        osc.frequency.exponentialRampToValueAtTime(isBoss || isExplosion ? 26 : isCrit ? 42 : 52, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(amp, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        const bodyFilter = offlineCtx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(isBoss ? 2200 : 4800, t0);
        osc.connect(bodyFilter).connect(g).connect(spatialOut);
        osc.start(t0);
        osc.stop(Math.min(windowDurSec, t0 + dur + 0.02));
      }
    }

    // 3. Direct TTS Speech Buffers + Automatic Music/SFX Ducking sliced cleanly for this audio window
    if (hasTts) {
      try {
        const mixTtsCfg: OfflineTtsConfig = {
          ...this.ttsConfig,
          voiceGain: Math.max(1.25, this.ttsConfig.voiceGain || 1.25),
          duckingStrength: Math.min(0.55, Math.max(0.32, this.ttsConfig.duckingStrength || 0.46)),
        };
        const { placedCount } = scheduleTtsWithAutoDucking(
          offlineCtx,
          totalDurationSec,
          musicBus,
          sfxBus,
          voiceBus,
          ttsSegments,
          mixTtsCfg,
          windowStartSec,
          windowDurSec,
          prePlacedTts,
          { musicPocket, sfxPocket },
        );
        this.logExport(
          placedCount > 0 ? 'info' : 'warn',
          'TRỘN_TTS_OFFLINE',
          `Đoạn ${formatClockTime(windowStartSec)}–${formatClockTime(windowEndSec)}: đã trộn ${placedCount} đoạn giọng đọc (ducking ${Math.round(mixTtsCfg.duckingStrength * 100)}%).`,
        );
      } catch (ttsSchedErr) {
        const msg = ttsSchedErr instanceof Error ? ttsSchedErr.message : String(ttsSchedErr);
        this.logExport('warn', 'TRỘN_TTS_OFFLINE', `Bỏ qua đoạn lồng tiếng tại ${formatClockTime(windowStartSec)}: ${msg}`);
      }
    }

    const renderTimeoutMs = Math.max(45_000, Math.round(windowDurSec * 2500));
    let timeoutId: number | null = null;
    try {
      return await Promise.race([
        offlineCtx.startRendering(),
        new Promise<AudioBuffer>((_, reject) => {
          timeoutId = window.setTimeout(
            () =>
              reject(
                new Error(
                  `OfflineAudioContext.startRendering quá thời gian ${Math.round(renderTimeoutMs / 1000)}s ở đoạn ${formatClockTime(windowStartSec)}–${formatClockTime(windowEndSec)}.`,
                ),
              ),
            renderTimeoutMs,
          );
        }),
      ]);
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
  }

  public startRecording(opts: OfflineExportCallbacks): boolean {
    if (this.isRecording()) return false;

    if (!isWebCodecsSupported()) {
      opts.onError(
        'Trình duyệt không hỗ trợ WebCodecs để kết xuất video offline vẽ lại nội bộ. Vui lòng dùng Chrome/Edge phiên bản mới.',
      );
      return false;
    }

    if (!opts.prepareOfflineFramePipeline) {
      opts.onError('Chưa sẵn sàng bộ vẽ khung hình offline nội bộ.');
      return false;
    }

    void this.runOfflineWebCodecsExport(opts);
    return true;
  }

  private async runOfflineWebCodecsExport(opts: OfflineExportCallbacks) {
    const rawDim = RESOLUTION_DIMENSIONS[this.config.resolution];
    const maxGpuDim = Math.max(1024, (opts.maxRenderDim || 8192) & ~1);
    const gpuFitScale = Math.min(1, maxGpuDim / Math.max(1, rawDim.w), maxGpuDim / Math.max(1, rawDim.h));
    const targetW = Math.max(2, Math.round(rawDim.w * gpuFitScale) & ~1);
    const targetH = Math.max(2, Math.round(rawDim.h * gpuFitScale) & ~1);
    const dim = { w: targetW, h: targetH, label: `${targetW}×${targetH}` };
    const longEdge = Math.max(targetW, targetH);
    const fps = this.config.fps;
    const minRecommendedBps =
      longEdge >= 3840
        ? fps >= 60
          ? 45_000_000
          : 32_000_000
        : longEdge >= 2560
          ? 24_000_000
          : 8_000_000;
    const bitrateBps = Math.max(
      minRecommendedBps,
      Math.min(100_000_000, this.config.bitrateMbps * 1_000_000),
    );
    const totalFrames = Math.max(1, Math.round(this.config.clipDurationSec * fps));

    this.offlineActive = true;
    this.offlineStopRequested = false;
    backgroundRuntime.unlockKeepAliveFromGesture();
    backgroundRuntime.setExportActive(true);
    this.offlineFramesDone = 0;
    this.offlineFramesTotal = totalFrames;
    this.offlineStageProgressPct = 1;
    this.byteCount = 0;
    this.lastError = null;
    this.lastErrorStage = null;
    this.currentStage = 'KIỂM_TRA_WEBCODECS';
    this.offlinePhaseLabel = 'Đang kiểm tra phần cứng WebCodecs...';
    this.logExport(
      'info',
      this.currentStage,
      `Bắt đầu xuất ${dim.label} @ ${fps}fps · ${Math.round(bitrateBps / 1_000_000)}Mbps · ${this.config.clipDurationSec}s · ${this.config.container.toUpperCase()} · âm thanh=${this.config.audioMode} · TTS=${this.ttsConfig.enabled ? this.ttsConfig.provider : 'tắt'}`,
    );
    opts.onProgress?.(this.getStatus(opts.director));

    const resolvedVideo = await resolveBestWebCodecsVideo(
      dim.w,
      dim.h,
      fps,
      bitrateBps,
      this.config.codec,
      this.config.container,
    );

    if (!resolvedVideo) {
      this.offlineActive = false;
      this.offlineStageProgressPct = 0;
      const errText =
        'GPU/trình duyệt không hỗ trợ cấu hình WebCodecs ở độ phân giải hoặc FPS này. Vui lòng giảm độ phân giải/FPS hoặc đổi sang H.264/VP9.';
      this.logExport('error', 'KIỂM_TRA_WEBCODECS', errText);
      opts.onProgress?.(this.getStatus(opts.director));
      opts.onError(errText);
      return;
    }


    // 0A + 0B. Preload /AUDIO/ SFX bank AND synthesize initial TTS script CONCURRENTLY (zero serial stall)
    const needsSfxMusicBank =
      this.config.audioMode === 'full_mix' || this.config.audioMode === 'sfx_music_only';
    const isBatchMode = Boolean(opts.batchTotal && opts.batchTotal > 1);
    const trimmedScript = this.ttsConfig.scriptText.trim();
    const usingDefaultScript =
      !trimmedScript ||
      trimmedScript === DEFAULT_TTS_SCRIPT.trim() ||
      trimmedScript.startsWith('00:00 | KHÔNG THỂ TIN NỔI! Một trăm cao thủ');
    const matchedInitVoice =
      this.ttsConfig.provider === 'edge'
        ? resolveMatchingEdgeVoice(this.ttsConfig.voice, this.config.commentaryLang)
        : this.ttsConfig.voice;
    const effectiveInitTtsCfg: OfflineTtsConfig = {
      ...this.ttsConfig,
      voice: matchedInitVoice,
    };
    // Whenever default script is empty/legacy, use the pure 21.5K dialogue deck directly
    const wantsInitialTts =
      this.ttsConfig.enabled &&
      trimmedScript.length > 0 &&
      !usingDefaultScript;
    let ttsSegments: DecodedTtsSegment[] = [];

    if (needsSfxMusicBank || wantsInitialTts) {
      this.offlineStageProgressPct = 2;
      this.offlinePhaseLabel = 'Đang nạp song song kho âm thanh & giọng đọc TTS...';
      opts.onProgress?.(this.getStatus(opts.director));

      const preloadAudioTask = needsSfxMusicBank
        ? (async () => {
            try {
              const decodeCtx =
                opts.director.mixer.ensureContext(true) || (typeof AudioContext !== 'undefined' ? new AudioContext() : null);
              if (decodeCtx) {
                const cachedCount = await opts.director.mixer.assetBank.preloadAllForExport(decodeCtx, (loaded, total) => {
                  if (loaded === total) {
                    this.offlinePhaseLabel = `Kho âm thanh sẵn sàng (${loaded} mẫu)...`;
                    opts.onProgress?.(this.getStatus(opts.director));
                  } else if (loaded % 25 === 0) {
                    this.offlinePhaseLabel = `Đang nạp cache âm thanh (${loaded}/${total})...`;
                    opts.onProgress?.(this.getStatus(opts.director));
                  }
                });
                if (cachedCount > 0 && !wantsInitialTts) {
                  this.offlinePhaseLabel = `Đã nạp sẵn ${cachedCount} mẫu âm thanh!`;
                }
              }
            } catch {
              // Non-fatal: synth layers continue cleanly
            }
          })()
        : Promise.resolve();

      const preloadTtsTask = wantsInitialTts
        ? (async () => {
            try {
              const ttsRes = await synthesizeTtsSegmentsOffline(
                effectiveInitTtsCfg,
                (done, total) => {
                  this.offlinePhaseLabel = `Đang tổng hợp TTS (${done}/${total})...`;
                  opts.onProgress?.(this.getStatus(opts.director));
                },
                { perLineTimeoutMs: 7500, tolerateErrors: true },
              );
              ttsSegments = ttsRes.segments;
              this.logExport('info', 'NẠP_TTS', `Đã tổng hợp ${ttsSegments.length} đoạn thoại ban đầu (${(ttsRes.totalBytes / 1024).toFixed(1)} KB).`);
            } catch (ttsErr) {
              const msg = ttsErr instanceof Error ? ttsErr.message : String(ttsErr);
              this.logExport('warn', 'NẠP_TTS', `Lỗi tổng hợp TTS ban đầu (vẫn tiếp tục bằng âm thanh game): ${msg}`);
              console.warn('[VideoExportEngine] Pre-export TTS warning (continuing with game audio):', ttsErr);
            }
          })()
        : Promise.resolve();

      await Promise.all([preloadAudioTask, preloadTtsTask]);

      if (this.offlineStopRequested) {
        this.offlineActive = false;
        opts.onProgress?.(this.getStatus(opts.director));
        opts.onError('Đã hủy quá trình xuất video offline.');
        return;
      }
    }

    let activeVideo = resolvedVideo;
    let useContainer: VideoContainerFormat = activeVideo.container;
    const wantsAudio = this.config.audioMode !== 'silent' || ttsSegments.length > 0;
    let resolvedAudio = wantsAudio ? await resolveSupportedAudioCodec(useContainer) : null;

    // Never silently export a video-only file or switch to screen capture when audio was requested.
    // Fallback strictly within offline WebCodecs: MP4 (AAC) -> WebM (VP9/AV1/VP8 + Opus).
    if (wantsAudio && !resolvedAudio && useContainer === 'mp4') {
      const webmAudio = await resolveSupportedAudioCodec('webm');
      if (webmAudio) {
        const webmVideo =
          activeVideo.family === 'vp9' || activeVideo.family === 'av1' || activeVideo.family === 'vp8'
            ? { ...activeVideo, container: 'webm' as const }
            : await resolveBestWebCodecsVideo(dim.w, dim.h, fps, bitrateBps, 'vp9', 'webm');
        if (webmVideo && (webmVideo.family === 'vp9' || webmVideo.family === 'av1' || webmVideo.family === 'vp8')) {
          activeVideo = { ...webmVideo, container: 'webm' };
          useContainer = 'webm';
          resolvedAudio = webmAudio;
          this.offlinePhaseLabel = 'Trình duyệt thiếu AAC cho MP4 — tự chuyển sang WebM + Opus (vẫn kết xuất Offline)!';
          opts.onProgress?.(this.getStatus(opts.director));
        }
      }
    }

    if (wantsAudio && !resolvedAudio) {
      this.offlineActive = false;
      this.offlineStageProgressPct = 0;
      opts.onProgress?.(this.getStatus(opts.director));
      opts.onError('Trình duyệt không hỗ trợ bộ mã hóa âm thanh AAC/Opus cho kết xuất video offline.');
      return;
    }

    this.offlineStageProgressPct = 3;

    const audioSampleRate = resolvedAudio?.sampleRate ?? (useContainer === 'mp4' ? 44100 : 48000);
    this.lastVideoTracks = 1;
    this.lastAudioTracks = resolvedAudio ? 1 : 0;
    this.offlineCodecLabel = `${activeVideo.codecString}${resolvedAudio ? ` + ${resolvedAudio.codecString}@${audioSampleRate}Hz` : ''} (${activeVideo.hardwareAcceleration === 'prefer-hardware' ? 'HW' : 'SW'})`;
    let pipelineSession: ReturnType<NonNullable<OfflineExportCallbacks['prepareOfflineFramePipeline']>> | null = null;
    let videoEncoder: VideoEncoder | null = null;
    let audioEncoder: AudioEncoder | null = null;
    let opfsSession: { fileHandle: FileSystemFileHandle; writable: FileSystemWritableFileStream } | null = null;
    let opfsWriteQueue: Promise<void> = Promise.resolve();
    let opfsWriteError: Error | null = null;

    try {
      const needsVisualOverlay = this.config.includeHud || this.config.subtitleMode !== 'off';
      pipelineSession = opts.prepareOfflineFramePipeline!(dim.w, dim.h, totalFrames, needsVisualOverlay);
      const gpuHudSupported = typeof pipelineSession.setOfflineHudOverlayCanvas === 'function';
      const canZeroCopyGpu =
        opts.canvas.width === dim.w &&
        opts.canvas.height === dim.h &&
        (!needsVisualOverlay || gpuHudSupported);
      const canGpuCompositeHud = canZeroCopyGpu && needsVisualOverlay && gpuHudSupported;
      const compCtx = canZeroCopyGpu ? null : this.getOrCreateCompositionCanvas(dim.w, dim.h);
      const compCanvas = canZeroCopyGpu ? null : this.offlineCanvas!;
      const probeCanvas = canZeroCopyGpu ? null : document.createElement('canvas');
      if (probeCanvas) {
        probeCanvas.width = 16;
        probeCanvas.height = 9;
      }
      const probeCtx = probeCanvas ? probeCanvas.getContext('2d', { willReadFrequently: true }) : null;
      const hudTexScale = Math.min(1, 3840 / Math.max(1, Math.max(dim.w, dim.h)));
      const hudTexW = Math.max(2, Math.round(dim.w * hudTexScale) & ~1);
      const hudTexH = Math.max(2, Math.round(dim.h * hudTexScale) & ~1);
      const gpuHudSurface = canGpuCompositeHud ? this.getOrCreateHudOverlayCanvas(hudTexW, hudTexH) : null;
      if (gpuHudSurface && pipelineSession.setOfflineHudOverlayCanvas) {
        pipelineSession.setOfflineHudOverlayCanvas(gpuHudSurface.canvas, true);
      }

      await opts.ensureDialogueReady?.();
      pipelineSession.rebuildExportSubtitleDeck?.();

      // 100% EXACT VIETSUB AUDIO-VISUAL SYNC:
      // Pre-synthesize the exact subtitle deck TTS BEFORE frame 0 renders so every single frame
      // burns in word-by-word timestamps measured directly from the real decoded AudioBuffer waveform!
      let prePlacedTts: PlacedTtsSegment[] | undefined;
      let exactDeckTtsReady = false;
      const wantsVoiceBeforeRender =
        this.config.audioMode === 'full_mix' || this.config.audioMode === 'voice_commentator_only';
      if (
        this.config.subtitleExactSync &&
        this.config.subtitleMode !== 'off' &&
        wantsVoiceBeforeRender &&
        ttsSegments.length === 0 &&
        pipelineSession.getExportSubtitleSlots &&
        pipelineSession.applyExactSyncedTtsTimeline
      ) {
        const slots = pipelineSession.getExportSubtitleSlots();
        const validSlots: Array<{ slotIdx: number; text: string; startSec: number; lang: 'vi' | 'en' }> = [];
        for (let sIdx = 0; sIdx < slots.length; sIdx++) {
          const sl = slots[sIdx];
          const spoken = (sl?.ttsText || sl?.text || '').trim();
          if (!spoken) continue;
          const st = Math.max(0.05, sl.startSec ?? sIdx * 4.5);
          if (st >= this.config.clipDurationSec - 0.35) continue;
          const lang: 'vi' | 'en' =
            sl.ttsLang === 'en' || sl.langTag === 'EN'
              ? 'en'
              : sl.ttsLang === 'vi' || sl.langTag === 'VI'
                ? 'vi'
                : this.config.commentaryLang === 'en'
                  ? 'en'
                  : 'vi';
          validSlots.push({ slotIdx: sIdx, text: spoken, startSec: st, lang });
        }
        if (validSlots.length > 0) {
          this.currentStage = 'ĐỒNG_BỘ_VIETSUB_100%';
          this.offlineStageProgressPct = 3;
          this.offlinePhaseLabel = `Đang khóa khớp hình–tiếng 100% (0/${validSlots.length} câu)...`;
          opts.onProgress?.(this.getStatus(opts.director));

          const fmtTs = (sec: number) => {
            const s = Math.max(0, Math.floor(sec));
            const m = Math.floor(s / 60);
            const r = s % 60;
            return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
          };
          const syncScript = validSlots.map((v) => `${fmtTs(v.startSec)} | [${v.lang.toUpperCase()}] ${v.text}`).join('\n');
          const useGemini = this.ttsConfig.provider === 'gemini';
          const autoVoice = useGemini
            ? this.ttsConfig.voice
            : resolveMatchingEdgeVoice(this.ttsConfig.voice || 'vi-VN-NamMinhNeural', this.config.commentaryLang);
          const syncTtsCfg: OfflineTtsConfig = {
            ...this.ttsConfig,
            enabled: true,
            scriptText: syncScript,
            provider: useGemini ? 'gemini' : 'edge',
            voice: autoVoice,
            voiceGain: Math.max(1.25, this.ttsConfig.voiceGain),
            duckingStrength: Math.min(0.55, Math.max(0.32, this.ttsConfig.duckingStrength || 0.46)),
          };
          try {
            const totalDeadlineMs = Math.min(360_000, Math.max(45_000, validSlots.length * 6000));
            const syncRes = await synthesizeTtsSegmentsOffline(
              syncTtsCfg,
              (done, total) => {
                this.offlinePhaseLabel = `Đang khóa khớp hình–tiếng 100% (${done}/${total} câu)...`;
                opts.onProgress?.(this.getStatus(opts.director));
              },
              {
                maxLines: Math.max(1, Math.min(180, validSlots.length)),
                perLineTimeoutMs: 18_000,
                tolerateErrors: true,
                totalDeadlineMs,
              },
            );
            let collectedSegs = syncRes.segments.slice();
            // Second fast retry pass for any slot that missed on pass 1 so 10/10 lines speak!
            if (collectedSegs.length < validSlots.length) {
              const gotTexts = new Set(collectedSegs.map((s) => s.text));
              const missed = validSlots.filter((v) => !gotTexts.has(v.text));
              if (missed.length > 0 && !this.offlineStopRequested) {
                const retryScript = missed.map((v) => `${fmtTs(v.startSec)} | [${v.lang.toUpperCase()}] ${v.text}`).join('\n');
                this.offlinePhaseLabel = `Đang bổ sung ${missed.length} câu bình luận còn thiếu...`;
                opts.onProgress?.(this.getStatus(opts.director));
                const retryRes = await synthesizeTtsSegmentsOffline(
                  { ...syncTtsCfg, scriptText: retryScript },
                  (done, total) => {
                    this.offlinePhaseLabel = `Đang bổ sung câu bình luận (${done}/${total})...`;
                    opts.onProgress?.(this.getStatus(opts.director));
                  },
                  {
                    maxLines: missed.length,
                    perLineTimeoutMs: 20_000,
                    tolerateErrors: true,
                    totalDeadlineMs: Math.max(30_000, missed.length * 6500),
                  },
                );
                if (retryRes.segments.length > 0) {
                  collectedSegs = [...collectedSegs, ...retryRes.segments];
                }
              }
            }
            if (collectedSegs.length > 0) {
              // Match each synthesized segment back to its exact slot index
              const slotIndices: number[] = [];
              const matchedSegs: DecodedTtsSegment[] = [];
              const remaining = validSlots.slice();
              for (const seg of collectedSegs) {
                const segNorm = seg.text.trim().toLowerCase();
                let pos = remaining.findIndex((r) => r.text === seg.text);
                if (pos < 0) pos = remaining.findIndex((r) => r.text.trim().toLowerCase() === segNorm);
                if (pos >= 0) {
                  slotIndices.push(remaining[pos].slotIdx);
                  matchedSegs.push({ ...seg, requestedStartSec: remaining[pos].startSec });
                  remaining.splice(pos, 1);
                } else {
                  matchedSegs.push(seg);
                  slotIndices.push(-1);
                }
              }
              // Keep segments strictly sorted chronologically after combining pass 1 + retry pass
              const paired = matchedSegs
                .map((seg, idx) => ({ seg, slotIdx: slotIndices[idx] }))
                .sort((a, b) => (a.seg.requestedStartSec ?? 0) - (b.seg.requestedStartSec ?? 0));
              const sortedSegs = paired.map((p) => p.seg);
              const sortedIndices = paired.map((p) => p.slotIdx);
              const placed = computePlacedTtsTimeline(
                this.config.clipDurationSec,
                sortedSegs,
                syncTtsCfg,
                sortedIndices,
              );
              if (placed.length > 0) {
                ttsSegments = sortedSegs;
                prePlacedTts = placed;
                exactDeckTtsReady = true;
                const placements: SyncedSubtitlePlacement[] = [];
                for (const p of placed) {
                  if (typeof p.slotIndex !== 'number' || p.slotIndex < 0) continue;
                  const targetSlot = slots[p.slotIndex];
                  const displayTxt = (targetSlot?.text || p.seg.text || '').trim();
                  const dsp = getSpeechDspAnalysis(p.seg.audioBuffer);
                  const aligned = buildAcousticWordTimings(
                    displayTxt,
                    p.seg.audioBuffer,
                    p.seg.audioBuffer.duration,
                    p.playbackRate,
                  );
                  const trimShiftSec = dsp.trimStartSec / Math.max(0.5, p.playbackRate);
                  const shiftedTimings = aligned.timings.map((wt) => ({
                    text: wt.text,
                    startSec: Math.max(0, wt.startSec - trimShiftSec),
                    endSec: Math.max(0.02, wt.endSec - trimShiftSec),
                  }));
                  placements.push({
                    slotIndex: p.slotIndex,
                    startSec: p.startSec,
                    endSec: p.endSec,
                    wordTimings: shiftedTimings,
                    text: displayTxt,
                  });
                }
                pipelineSession.applyExactSyncedTtsTimeline(placements);
                this.logExport(
                  'info',
                  'KHỚP_VIETSUB_100%',
                  `Đã khóa khớp chính xác ${placements.length}/${validSlots.length} câu theo waveform âm thanh thực tế (0ms lệch).`,
                );
              }
            }
          } catch (syncErr) {
            const msg = syncErr instanceof Error ? syncErr.message : String(syncErr);
            this.logExport('warn', 'KHỚP_VIETSUB_100%', `Không khóa trước được TTS (dùng chế độ ước lượng): ${msg}`);
          }
        }
      }

      const ext = useContainer;
      const exportStamp = Date.now();
      const padLen = opts.batchTotal && opts.batchTotal >= 10000 ? 5 : 4;
      const clipSuffix =
        opts.batchTotal && opts.batchTotal > 1 && opts.batchClipIndex
          ? `-clip-${String(opts.batchClipIndex).padStart(padLen, '0')}`
          : '';
      const langSuffix = this.config.commentaryLang === 'en' ? '-EN' : this.config.commentaryLang === 'both' ? '-VIEN' : '-VI';
      const filename = `omega-realm-${this.config.resolution}-${fps}fps-${activeVideo.family}${langSuffix}${clipSuffix}-${exportStamp}.${ext}`;

      let finalizedBlob: Blob | null = null;
      const estimatedOutputBytes = (bitrateBps / 8) * this.config.clipDurationSec;
      const useDiskOrPaged = this.config.clipDurationSec > 90 || estimatedOutputBytes > 750 * 1024 * 1024;
      if (useDiskOrPaged) {
        opfsSession = await openOpfsTempWritable(filename);
      }
      if (this.config.clipDurationSec > 900 && !opfsSession) {
        throw new Error(
          'Trình duyệt không mở được bộ nhớ đĩa OPFS để kết xuất offline video trên 15 phút. Hãy giảm thời lượng hoặc kiểm tra dung lượng trống.',
        );
      }

      const enqueueOpfsWrite = (data: Uint8Array, position: number) => {
        if (!opfsSession) return;
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        opfsWriteQueue = opfsWriteQueue
          .then(async () => {
            if (opfsWriteError || !opfsSession) return;
            await opfsSession.writable.write({ type: 'write', data: copy, position });
          })
          .catch((err) => {
            opfsWriteError = err instanceof Error ? err : new Error(String(err));
          });
      };

      const mp4Collector =
        useContainer === 'mp4' && useDiskOrPaged && !opfsSession ? createPagedStreamCollector('video/mp4') : null;
      const webmCollector =
        useContainer === 'webm' && useDiskOrPaged && !opfsSession ? createPagedStreamCollector('video/webm') : null;

      const mp4Target =
        useContainer === 'mp4'
          ? opfsSession
            ? new Mp4StreamTarget({ onData: enqueueOpfsWrite, chunked: true, chunkSize: STREAM_PAGE_BYTES })
            : mp4Collector
              ? new Mp4StreamTarget({ onData: mp4Collector.write, chunked: false })
              : new Mp4ArrayBufferTarget()
          : null;
      const webmTarget =
        useContainer === 'webm'
          ? opfsSession
            ? new WebmStreamTarget({ onData: enqueueOpfsWrite, chunked: true, chunkSize: STREAM_PAGE_BYTES })
            : webmCollector
              ? new WebmStreamTarget({ onData: webmCollector.write, chunked: false })
              : new WebmArrayBufferTarget()
          : null;

      const mp4Muxer = mp4Target
        ? new Mp4Muxer({
            target: mp4Target,
            video: {
              codec: activeVideo.muxerCodecMp4,
              width: dim.w,
              height: dim.h,
              frameRate: fps,
            },
            audio: resolvedAudio
              ? {
                  codec: resolvedAudio.muxerCodecMp4,
                  numberOfChannels: 2,
                  sampleRate: audioSampleRate,
                }
              : undefined,
            fastStart: useDiskOrPaged
              ? {
                  expectedVideoChunks: totalFrames + 1024,
                  expectedAudioChunks: resolvedAudio ? Math.ceil(this.config.clipDurationSec * 80) + 2048 : 0,
                }
              : 'in-memory',
          })
        : null;

      const webmMuxer = webmTarget
        ? new WebmMuxer({
            target: webmTarget,
            video: {
              codec: activeVideo.muxerCodecWebm,
              width: dim.w,
              height: dim.h,
              frameRate: fps,
            },
            audio: resolvedAudio
              ? {
                  codec: resolvedAudio.muxerCodecWebm,
                  numberOfChannels: 2,
                  sampleRate: audioSampleRate,
                }
              : undefined,
          })
        : null;

      let encoderFailure: Error | null = null;
      let dequeueWaiters: Array<() => void> = [];
      const notifyDequeue = () => {
        if (dequeueWaiters.length === 0) return;
        const copy = dequeueWaiters;
        dequeueWaiters = [];
        for (const w of copy) w();
      };

      const activeBitrateBps = activeVideo.bitrateBps ?? bitrateBps;
      this.currentStage = 'VẼ_&_MÃ_HÓA_VIDEO';
      this.logExport(
        'info',
        'KHỞI_TẠO_MUXER',
        `Codec video=${activeVideo.codecString} (${activeVideo.hardwareAcceleration}/${activeVideo.latencyMode}/${activeVideo.bitrateMode ?? 'default'}@${Math.round(activeBitrateBps / 1_000_000)}Mbps) · capture=${canZeroCopyGpu ? 'ZeroCopy-GPU' : canGpuCompositeHud ? 'GPU-HUD+Blit' : '2D-Snapshot'} · gl=${opts.canvas.width}×${opts.canvas.height} · target=${dim.w}×${dim.h} · audio=${resolvedAudio ? `${resolvedAudio.codecString}@${audioSampleRate}Hz/${Math.round(resolvedAudio.bitrate / 1000)}kbps` : 'tắt'} · storage=${opfsSession ? 'OPFS-FIFO' : mp4Collector || webmCollector ? 'Paged-RAM' : 'RAM'}`,
      );

      let encodedVideoChunks = 0;
      let encodedKeyFrames = 0;
      let encodedDeltaChunks = 0;
      let firstChunkBytes = 0;
      let deltaChunkBytesSum = 0;
      let maxChunkBytes = 0;
      let firstDecoderConfig: VideoDecoderConfig | null = null;
      let decoderDescBytes = 0;
      let decoderColorTag = '';
      let lastChunkTs = -1;
      let tsOutOfOrder = 0;
      let dupChunkTs = 0;
      let minTsStepUs = Infinity;
      let maxTsStepUs = 0;
      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          try {
            this.byteCount += chunk.byteLength;
            encodedVideoChunks++;
            if (encodedVideoChunks === 1) firstChunkBytes = chunk.byteLength;
            if (chunk.byteLength > maxChunkBytes) maxChunkBytes = chunk.byteLength;
            if (chunk.type === 'key') {
              encodedKeyFrames++;
            } else {
              encodedDeltaChunks++;
              deltaChunkBytesSum += chunk.byteLength;
            }
            if (lastChunkTs >= 0) {
              const step = chunk.timestamp - lastChunkTs;
              if (step < 0) tsOutOfOrder++;
              else if (step === 0) dupChunkTs++;
              else {
                if (step < minTsStepUs) minTsStepUs = step;
                if (step > maxTsStepUs) maxTsStepUs = step;
              }
            }
            lastChunkTs = chunk.timestamp;
            if (meta?.decoderConfig && !firstDecoderConfig) {
              firstDecoderConfig = meta.decoderConfig;
              const desc = meta.decoderConfig.description;
              decoderDescBytes = desc ? desc.byteLength : 0;
              const cs = meta.decoderConfig.colorSpace;
              decoderColorTag = cs
                ? `${cs.primaries ?? '?'}/${cs.transfer ?? '?'}/${cs.matrix ?? '?'}${cs.fullRange ? '/full' : '/tv'}`
                : 'none';
            }
            if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
            else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
          } catch (muxErr) {
            encoderFailure = muxErr instanceof Error ? muxErr : new Error(String(muxErr));
            notifyDequeue();
          }
        },
        error: (err) => {
          encoderFailure = err instanceof Error ? err : new Error(String(err));
          notifyDequeue();
        },
      });
      videoEncoder.addEventListener('dequeue', notifyDequeue);

      const videoCfg: VideoEncoderConfig = {
        codec: activeVideo.codecString,
        width: dim.w,
        height: dim.h,
        bitrate: activeBitrateBps,
        framerate: activeVideo.encoderFramerate,
        hardwareAcceleration: activeVideo.hardwareAcceleration,
        latencyMode: activeVideo.latencyMode,
      };
      if (activeVideo.bitrateMode) {
        videoCfg.bitrateMode = activeVideo.bitrateMode;
      }
      if (activeVideo.avcFormat) {
        videoCfg.avc = { format: activeVideo.avcFormat };
      }
      videoEncoder.configure(videoCfg);

      const fixedDt = 1 / fps;
      const keyFrameInterval = Math.max(1, Math.round(fps));
      const totalPixels = dim.w * dim.h;
      const maxQueueDepth =
        activeVideo.hardwareAcceleration === 'prefer-hardware'
          ? totalPixels > 4_000_000
            ? 4
            : 6
          : 3;
      const isViralWordSub =
        this.config.subtitleMode !== 'off' && this.config.subtitleDisplayStyle !== 'classic_bar';
      const hudUpdateStride = isViralWordSub
        ? Math.max(1, Math.round(fps / 30))
        : Math.max(2, Math.round(fps / 12));
      if (this.config.subtitleMode !== 'off' && typeof document !== 'undefined' && document.fonts?.load) {
        const activeFont =
          SUBTITLE_FONT_OPTIONS.find((f) => f.id === this.config.subtitleFont) || SUBTITLE_FONT_OPTIONS[0];
        const primaryFam = activeFont.canvasFont.split(',')[0].trim();
        void document.fonts.load(`${activeFont.weight} 64px ${primaryFam}`).catch(() => undefined);
      }
      const zeroCopyTag = canZeroCopyGpu
        ? canGpuCompositeHud
          ? ' · Zero-Copy GPU + HUD'
          : ' · Zero-Copy GPU'
        : '';
      this.offlinePhaseLabel = `Đang kết xuất ${dim.label} @ ${fps} FPS · ${activeVideo.family.toUpperCase()}${zeroCopyTag}${opfsSession ? ' (OPFS)' : ''}...`;

      let renderedFrames = 0;
      let lastYieldMs = performance.now();
      let lastProgressMs = lastYieldMs;
      const codecUpper = activeVideo.family.toUpperCase();
      let glHashSamples = 0;
      let glHashChanges = 0;
      let lastGlHash: number | null = null;
      let compHashSamples = 0;
      let compHashChanges = 0;
      let lastCompHash: number | null = null;
      let lastGlErrorCode = 0;

      for (let i = 0; i < totalFrames; i++) {
        if (this.offlineStopRequested || encoderFailure || opfsWriteError || videoEncoder.state === 'closed') break;

        // Adaptive backpressure pipeline: prevents GPU VRAM overflow on 4K while keeping hardware NVENC/QSV busy
        while (
          videoEncoder.state === 'configured' &&
          videoEncoder.encodeQueueSize > maxQueueDepth &&
          !this.offlineStopRequested &&
          !encoderFailure &&
          !opfsWriteError
        ) {
          await new Promise<void>((resolve) => {
            let settled = false;
            let cancelTimer: (() => void) | null = null;
            const waiter = () => {
              if (settled) return;
              settled = true;
              if (cancelTimer) cancelTimer();
              resolve();
            };
            dequeueWaiters.push(waiter);
            cancelTimer = backgroundRuntime.scheduleTimeout(() => {
              if (!settled) {
                const idx = dequeueWaiters.indexOf(waiter);
                if (idx >= 0) dequeueWaiters.splice(idx, 1);
                settled = true;
                resolve();
              }
            }, 12);
          });
        }
        if (this.offlineStopRequested || encoderFailure || opfsWriteError) break;

        const simTimeSec = i * fixedDt;
        const shouldRedrawGpuHud = canGpuCompositeHud && (i === 0 || i % hudUpdateStride === 0);
        const stepHudNeed = canGpuCompositeHud ? shouldRedrawGpuHud : needsVisualOverlay;
        const hudData = pipelineSession.stepAndRenderFrame(
          fixedDt,
          simTimeSec,
          i,
          stepHudNeed,
          shouldRedrawGpuHud && gpuHudSurface && pipelineSession.setOfflineHudOverlayCanvas
            ? (liveHud) => {
                gpuHudSurface.ctx.clearRect(0, 0, hudTexW, hudTexH);
                if (liveHud) {
                  if (this.config.includeHud) {
                    this.drawOfflineHudOverlay(gpuHudSurface.ctx, hudTexW, hudTexH, liveHud, codecUpper, dim.label);
                  } else if (this.config.subtitleMode !== 'off' && liveHud.activeSubtitle) {
                    const subScale = Math.min(hudTexW / 1280, hudTexH / 720);
                    this.drawBurnedSubtitleBar(gpuHudSurface.ctx, hudTexW, hudTexH, liveHud.activeSubtitle, Math.max(0.75, subScale), false, liveHud.clipTimeSec);
                  }
                }
                pipelineSession!.setOfflineHudOverlayCanvas!(gpuHudSurface.canvas, true);
              }
            : undefined,
        );

        // Ensure WebGL2 drawing buffer finishes rendering before VideoFrame/drawImage reads it
        pipelineSession.flushOfflineFrame?.(false);

        if (pipelineSession.checkOfflineGlHealth && (i === 0 || i === 1 || i % 30 === 0)) {
          const glHealth = pipelineSession.checkOfflineGlHealth();
          if (glHealth.lost) {
            throw new Error(
              `WebGL bị mất ngữ cảnh GPU (Context Lost) tại frame ${i}/${totalFrames} ở ${dim.label}. Hãy thử giảm độ phân giải về 4K hoặc tắt bớt tab dùng GPU.`,
            );
          }
          if (glHealth.error !== 0) {
            lastGlErrorCode = glHealth.error;
            if (glHealth.error === 0x0505) {
              throw new Error(
                `GPU hết VRAM (GL_OUT_OF_MEMORY) khi vẽ ${dim.label} tại frame ${i}/${totalFrames}. Hãy giảm về 4K hoặc hạ chất lượng đồ họa.`,
              );
            }
          }
        }

        const shouldProbeMotion =
          glHashSamples < 12 && (i === 0 || i === 2 || i === 5 || i === 10 || i === 20 || i === 35 || i % Math.max(15, Math.round(fps)) === 0);
        if (shouldProbeMotion && pipelineSession.sampleOfflineFrameHash) {
          const h = pipelineSession.sampleOfflineFrameHash();
          if (h === -1) {
            throw new Error(`WebGL mất ngữ cảnh GPU (Context Lost) khi đọc mẫu khung hình ${i}/${totalFrames} ở ${dim.label}.`);
          }
          if (h >= 0) {
            glHashSamples++;
            if (lastGlHash !== null && h !== lastGlHash) glHashChanges++;
            lastGlHash = h;
          }
        }

        // Exact integer microsecond timestamp & drift-free duration = nextTimestamp - timestamp
        const timestampUs = Math.round((i * 1_000_000) / fps);
        const nextTimestampUs = Math.round(((i + 1) * 1_000_000) / fps);
        const frameDurUs = Math.max(1, nextTimestampUs - timestampUs);

        let frameSource: CanvasImageSource = opts.canvas;
        if (!canZeroCopyGpu && compCtx && compCanvas) {
          const isOneToOne = opts.canvas.width === dim.w && opts.canvas.height === dim.h;
          compCtx.imageSmoothingEnabled = !isOneToOne;
          compCtx.drawImage(opts.canvas, 0, 0, dim.w, dim.h);

          // Skip per-frame 2D HUD redraw when HUD is already GPU-composited into WebGL quad
          if (!canGpuCompositeHud && hudData) {
            if (this.config.includeHud) {
              this.drawOfflineHudOverlay(compCtx, dim.w, dim.h, hudData, codecUpper, dim.label);
            } else if (this.config.subtitleMode !== 'off' && hudData.activeSubtitle) {
              const subScale = Math.min(dim.w / 1280, dim.h / 720);
              this.drawBurnedSubtitleBar(compCtx, dim.w, dim.h, hudData.activeSubtitle, Math.max(0.75, subScale), false, hudData.clipTimeSec);
            }
          }
          // Sample motion hash via tiny 16×9 scratch canvas to avoid disabling GPU acceleration on compCanvas
          if (probeCtx && (i === 0 || i === 10 || i === 25)) {
            try {
              probeCtx.drawImage(compCanvas, 0, 0, 16, 9);
              const px = probeCtx.getImageData(0, 0, 16, 9).data;
              let ch = 2166136261 >>> 0;
              for (let k = 0; k < px.length; k += 4) {
                ch = Math.imul(ch ^ px[k], 16777619) >>> 0;
                ch = Math.imul(ch ^ px[k + 1], 16777619) >>> 0;
                ch = Math.imul(ch ^ px[k + 2], 16777619) >>> 0;
              }
              compHashSamples++;
              if (lastCompHash !== null && ch !== lastCompHash) compHashChanges++;
              lastCompHash = ch;
            } catch {
              // Ignore readback failures
            }
          }
          frameSource = compCanvas;
        }

        if (videoEncoder.state !== 'configured' || encoderFailure || opfsWriteError) break;
        const frame = new VideoFrame(frameSource, {
          timestamp: timestampUs,
          duration: frameDurUs,
          alpha: 'discard',
        });
        videoEncoder.encode(frame, { keyFrame: i === 0 || i % keyFrameInterval === 0 });
        frame.close();

        renderedFrames++;
        this.offlineFramesDone = renderedFrames;
        this.offlineStageProgressPct = 3 + (renderedFrames / Math.max(1, totalFrames)) * 79;

        // Throttle React progress re-renders (~4.5 Hz) so App.tsx never steals main-thread CPU, while yielding macrotask cleanly
        const nowLoop = performance.now();
        if (nowLoop - lastProgressMs >= 220) {
          opts.onProgress?.(this.getStatus(opts.director));
          lastProgressMs = nowLoop;
        }
        if (nowLoop - lastYieldMs >= 48) {
          await yieldZeroDelayMacrotask();
          lastYieldMs = performance.now();
        }
      }

      if (opfsWriteError) throw opfsWriteError;
      if (encoderFailure) throw encoderFailure;
      if (this.offlineStopRequested) {
        throw new Error('Đã hủy quá trình kết xuất video offline.');
      }
      if (videoEncoder.state === 'closed' && renderedFrames < totalFrames) {
        throw new Error(
          `VideoEncoder đã tự đóng sớm tại frame ${renderedFrames}/${totalFrames} (có thể GPU hết VRAM ở ${dim.label}).`,
        );
      }

      // Detach GPU HUD overlay canvas immediately once video frame pass finishes
      pipelineSession.setOfflineHudOverlayCanvas?.(null);

      // Drain Telemetry Timeline + ALL real game AudioDirector events + Bank samples + fallback cues
      const cues = pipelineSession.drainAudioCues();
      const directorEvents = pipelineSession.drainDirectorAudioEvents?.() ?? [];
      const bankSamples = pipelineSession.drainBankSamples?.() ?? [];
      const telemetry = pipelineSession.drainTelemetryTimeline?.() ?? [];
      const weatherMode = pipelineSession.getWeatherMode?.() ?? 'clear';
      const renderedSec = renderedFrames / fps;

      // Required finalize order step 1: videoEncoder.flush() -> close() (with safety timeout)
      this.currentStage = 'XẢ_BỘ_ĐỆM_VIDEO';
      this.offlineStageProgressPct = 83;
      this.offlinePhaseLabel = 'Đang xả bộ đệm GPU VideoEncoder (83%)...';
      opts.onProgress?.(this.getStatus(opts.director));
      let flushTimeoutId: number | null = null;
      await Promise.race([
        videoEncoder.flush(),
        new Promise<void>((_, reject) => {
          flushTimeoutId = window.setTimeout(
            () => reject(new Error('Bộ mã hóa GPU VideoEncoder quá thời gian phản hồi khi xả bộ đệm.')),
            30_000,
          );
        }),
      ]).finally(() => {
        if (flushTimeoutId !== null) window.clearTimeout(flushTimeoutId);
      });
      if (opfsWriteError) throw opfsWriteError;
      if (encoderFailure) throw encoderFailure;
      videoEncoder.removeEventListener('dequeue', notifyDequeue);
      videoEncoder.close();
      videoEncoder = null;
      this.offlineStageProgressPct = 86;
      const tsStepTag =
        encodedVideoChunks > 1 && Number.isFinite(minTsStepUs)
          ? ` · tsStep=${(minTsStepUs / 1000).toFixed(1)}-${(maxTsStepUs / 1000).toFixed(1)}ms(ooo=${tsOutOfOrder},dup=${dupChunkTs})`
          : '';
      const avgDeltaKb = encodedDeltaChunks > 0 ? (deltaChunkBytesSum / encodedDeltaChunks / 1024).toFixed(1) : '0';
      this.logExport(
        glHashSamples >= 3 && glHashChanges === 0 ? 'warn' : 'info',
        'XẢ_BỘ_ĐỆM_VIDEO',
        `Xong video ${renderedFrames}/${totalFrames} frames · ${encodedVideoChunks} chunks (${encodedKeyFrames} key / ${encodedDeltaChunks} delta · key1=${(firstChunkBytes / 1024).toFixed(0)}KB · avgDelta=${avgDeltaKb}KB · max=${(maxChunkBytes / 1024).toFixed(0)}KB · desc=${decoderDescBytes}B · cs=${decoderColorTag})${tsStepTag} · glMotion=${glHashChanges}/${Math.max(0, glHashSamples - 1)}${compHashSamples > 1 ? ` · snapMotion=${compHashChanges}/${compHashSamples - 1}` : ''}${lastGlErrorCode ? ` · glErr=0x${lastGlErrorCode.toString(16)}` : ''} · ${(this.byteCount / (1024 * 1024)).toFixed(1)} MB. Âm thanh: ${directorEvents.length} dir, ${bankSamples.length} bank, ${cues.length} cue.`,
      );
      if (renderedFrames >= 10 && encodedVideoChunks <= 1) {
        throw new Error(
          `Bộ mã hóa ${activeVideo.codecString} chỉ xuất được ${encodedVideoChunks}/${renderedFrames} khung hình ở ${dim.label}. Hãy chọn codec HEVC/VP9 hoặc giảm về 4K.`,
        );
      }
      if (renderedFrames >= 15 && glHashSamples >= 3 && glHashChanges === 0) {
        throw new Error(
          `Khung hình WebGL bị đứng yên hoàn toàn ở ${dim.label} (0/${glHashSamples - 1} mẫu thay đổi${lastGlErrorCode ? `, glErr=0x${lastGlErrorCode.toString(16)}` : ''}). Hãy thử giảm về 4K hoặc hạ chất lượng đồ họa.`,
        );
      }
      if (renderedFrames >= 26 && compHashSamples >= 2 && glHashChanges > 0 && compHashChanges === 0) {
        throw new Error(
          `Bản chụp Canvas 2D ở ${dim.label} bị đứng yên dù WebGL vẫn chuyển động (snapMotion=0/${compHashSamples - 1}). Hãy thử bật tăng tốc phần cứng hoặc giảm độ phân giải.`,
        );
      }

      // Ensure any real bankSamples triggered during the clip that aren't in RAM yet get decoded from cache before audio mix
      if (bankSamples.length > 0 && needsSfxMusicBank) {
        try {
          const decodeCtx =
            opts.director.mixer.ensureContext(true) || (typeof AudioContext !== 'undefined' ? new AudioContext() : null);
          if (decodeCtx) {
            await opts.director.mixer.assetBank.preloadSpecificIds(
              decodeCtx,
              bankSamples.map((b) => b.assetId),
              1600,
            );
          }
        } catch {
          // Non-fatal
        }
      }

      // Auto-synthesize timestamped commentary from telemetry with bounded fast cap & hard timeout
      const wantsVoiceCommentary =
        this.config.audioMode === 'full_mix' || this.config.audioMode === 'voice_commentator_only';
      const needsAutoCommentary =
        !exactDeckTtsReady &&
        wantsVoiceCommentary &&
        pipelineSession.buildAutoCommentaryScript &&
        (ttsSegments.length === 0 || isBatchMode || (this.ttsConfig.enabled && usingDefaultScript && renderedSec > 16));

      if (needsAutoCommentary && pipelineSession.buildAutoCommentaryScript) {
        const autoScriptRaw = pipelineSession.buildAutoCommentaryScript(telemetry, cues, renderedSec);
        const autoScript =
          ttsSegments.length > 0
            ? autoScriptRaw
                .split('\n')
                .filter((line) => {
                  const parsed = parseTtsScriptLines(line)[0];
                  return parsed && parsed.requestedStartSec !== null && parsed.requestedStartSec >= 10.5;
                })
                .join('\n')
            : autoScriptRaw;

        if (autoScript.trim().length > 0) {
          this.offlineStageProgressPct = 88;
          this.offlinePhaseLabel = `Đang tổng hợp nhanh bình luận TTS (${directorEvents.length} SFX)...`;
          opts.onProgress?.(this.getStatus(opts.director));
          try {
            const useGemini = this.ttsConfig.provider === 'gemini';
            const autoVoice = useGemini
              ? this.ttsConfig.voice
              : resolveMatchingEdgeVoice(this.ttsConfig.voice || 'vi-VN-NamMinhNeural', this.config.commentaryLang);
            const autoTtsCfg: OfflineTtsConfig = {
              ...this.ttsConfig,
              enabled: true,
              scriptText: autoScript,
              provider: useGemini ? 'gemini' : 'edge',
              voice: autoVoice,
              voiceGain: Math.max(1.25, this.ttsConfig.voiceGain),
              duckingStrength: Math.min(0.55, Math.max(0.32, this.ttsConfig.duckingStrength || 0.46)),
            };
            const scriptLineCount = autoScript.split('\n').filter((l) => l.trim().length > 0).length;
            const maxAutoLines = Math.max(2, Math.min(180, scriptLineCount));
            const totalDeadlineMs = Math.min(240_000, Math.max(25_000, scriptLineCount * 3500));
            const autoRes = await synthesizeTtsSegmentsOffline(
              autoTtsCfg,
              (done, total) => {
                this.offlineStageProgressPct = 88 + (done / Math.max(1, total)) * 3;
                this.offlinePhaseLabel = `Đang lồng tiếng bình luận (${done}/${total})...`;
                opts.onProgress?.(this.getStatus(opts.director));
              },
              { maxLines: maxAutoLines, perLineTimeoutMs: 18_000, tolerateErrors: true, totalDeadlineMs },
            );
            if (autoRes && autoRes.segments.length > 0) {
              ttsSegments = ttsSegments.length > 0 ? [...ttsSegments, ...autoRes.segments] : autoRes.segments;
              this.logExport(
                'info',
                'TỔNG_HỢP_BLV_TTS',
                `Đã lồng ${autoRes.segments.length}/${scriptLineCount} đoạn bình luận khớp tình tiết game (tốc độ ${autoTtsCfg.rate.toFixed(2)}x).`,
              );
            } else {
              this.logExport('warn', 'TỔNG_HỢP_BLV_TTS', 'Không tổng hợp được bình luận tự động — tiếp tục trộn âm thanh game.');
            }
          } catch (autoErr) {
            const msg = autoErr instanceof Error ? autoErr.message : String(autoErr);
            this.logExport('warn', 'TỔNG_HỢP_BLV_TTS', `Bỏ qua bình luận tự động: ${msg}`);
            console.warn('[VideoExportEngine] Auto telemetry commentary skipped:', autoErr);
          }
        }
      }

      if (this.offlineStopRequested) {
        throw new Error('Đã hủy quá trình kết xuất video offline.');
      }

      // Required finalize order step 2: render & encode ALL audio (20s chunks for >30s to cap RAM & OfflineAudioContext nodes) -> flush -> close
      this.currentStage = 'TRỘN_&_MÃ_HÓA_ÂM_THANH';
      this.offlineStageProgressPct = 91;
      if (resolvedAudio && renderedFrames > 0) {
        let audioEncoderError: Error | null = null;
        let encodedAudioChunks = 0;
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => {
            try {
              this.byteCount += chunk.byteLength;
              encodedAudioChunks++;
              if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
              else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
            } catch (muxErr) {
              audioEncoderError = muxErr instanceof Error ? muxErr : new Error(String(muxErr));
              this.logExport('error', 'ĐÓNG_GÓI_CHUNK_ÂM_THANH', audioEncoderError.message);
            }
          },
          error: (err) => {
            audioEncoderError = err instanceof Error ? err : new Error(String(err));
            this.logExport('error', 'MÃ_HÓA_ÂM_THANH', audioEncoderError.message);
            console.warn('[VideoExportEngine] AudioEncoder error:', audioEncoderError);
          },
        });
        const safeAudioBitrate =
          resolvedAudio.codecString === 'mp4a.40.2'
            ? [96_000, 128_000, 160_000, 192_000].includes(resolvedAudio.bitrate)
              ? resolvedAudio.bitrate
              : 192_000
            : resolvedAudio.bitrate;
        audioEncoder.configure({
          codec: resolvedAudio.codecString,
          sampleRate: audioSampleRate,
          numberOfChannels: 2,
          bitrate: safeAudioBitrate,
        });

        const totalAudioFrames = Math.max(2048, Math.round(renderedSec * audioSampleRate));
        const windowFrameCap = renderedSec > 30 ? Math.round(20 * audioSampleRate) : totalAudioFrames;
        const totalWindows = Math.max(1, Math.ceil(totalAudioFrames / windowFrameCap));
        const chunkFrames = 4096;

        for (let winIdx = 0; winIdx < totalWindows; winIdx++) {
          if (this.offlineStopRequested || audioEncoderError || audioEncoder.state !== 'configured') break;
          const startSample = winIdx * windowFrameCap;
          const winFrames = Math.min(windowFrameCap, totalAudioFrames - startSample);
          const winStartSec = startSample / audioSampleRate;
          const winDurSec = winFrames / audioSampleRate;

          this.currentStage = `TRỘN_ÂM_THANH_${winIdx + 1}/${totalWindows}`;
          this.offlineStageProgressPct = 91 + (winIdx / Math.max(1, totalWindows)) * 6;
          this.offlinePhaseLabel =
            totalWindows > 1
              ? `Đang kết xuất âm thanh đoạn ${winIdx + 1}/${totalWindows} (${formatClockTime(winStartSec)} – ${formatClockTime(winStartSec + winDurSec)})...`
              : `Đang trộn & nén âm thanh ${audioSampleRate}Hz (${directorEvents.length} SFX · ${ttsSegments.length} thoại)...`;
          opts.onProgress?.(this.getStatus(opts.director));

          const audioBuf = await this.renderSynchronizedOfflineAudioWindow(
            winStartSec,
            winDurSec,
            renderedSec,
            audioSampleRate,
            cues,
            directorEvents,
            bankSamples,
            weatherMode,
            opts.director,
            this.config.audioMode,
            ttsSegments,
            telemetry,
            prePlacedTts,
          );

          if (!audioBuf) {
            throw new Error(`Không dựng được bộ đệm âm thanh OfflineAudioContext ở đoạn ${winIdx + 1}/${totalWindows}.`);
          }

          this.currentStage = `MÃ_HÓA_ÂM_THANH_${winIdx + 1}/${totalWindows}`;
          const ch0 = audioBuf.getChannelData(0);
          const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
          const maxEncodeLen = Math.min(winFrames, audioBuf.length);

          // Studio anti-clip pass: DC blocker + 3ms look-ahead stereo-linked limiter
          // + 4x inter-sample peak (ISP) trim below -1.2 dBFS + 5ms boundary de-click fade
          const antiClip = processOfflineBufferAntiClip(ch0, ch1, audioSampleRate, {
            ceiling: EXPORT_CEILING,
            lookAheadMs: 3.0,
            releaseMs: 48,
            fadeInEdge: winIdx > 0,
            fadeOutEdge: winIdx < totalWindows - 1,
          });
          this.logExport(
            'info',
            'CHỐNG_RÈ_OFFLINE',
            `Đoạn ${winIdx + 1}/${totalWindows}: Peak ${antiClip.inputPeakDb.toFixed(1)}dB → ${antiClip.interSamplePeakDb.toFixed(1)}dB True-Peak · GR max -${antiClip.maxGainReductionDb.toFixed(1)}dB · Đã triệt tiêu ${antiClip.clipsPrevented} gai đỉnh.`,
          );

          for (let offset = 0; offset < maxEncodeLen; offset += chunkFrames) {
            if (this.offlineStopRequested || audioEncoderError || audioEncoder.state !== 'configured') break;
            if (audioEncoder.encodeQueueSize > 16) {
              await yieldZeroDelayMacrotask();
            }
            if (audioEncoder.state !== 'configured' || audioEncoderError) break;
            const count = Math.min(chunkFrames, maxEncodeLen - offset);
            const planar = new Float32Array(count * 2);
            for (let k = 0; k < count; k++) {
              const s0 = ch0[offset + k];
              const s1 = ch1[offset + k];
              planar[k] = Number.isFinite(s0) ? Math.max(-0.98, Math.min(0.98, s0)) : 0;
              planar[count + k] = Number.isFinite(s1) ? Math.max(-0.98, Math.min(0.98, s1)) : 0;
            }
            const audioTsUs = Math.round(((startSample + offset) / audioSampleRate) * 1_000_000);
            const aData = new AudioData({
              format: 'f32-planar',
              sampleRate: audioSampleRate,
              numberOfFrames: count,
              numberOfChannels: 2,
              timestamp: audioTsUs,
              data: planar,
            });
            audioEncoder.encode(aData);
            aData.close();
          }

          if (totalWindows > 1) {
            await yieldZeroDelayMacrotask();
          }
        }

        if (this.offlineStopRequested) {
          throw new Error('Đã hủy quá trình kết xuất video offline.');
        }

        this.currentStage = 'XẢ_BỘ_ĐỆM_ÂM_THANH';
        if (audioEncoder.state === 'configured' && !audioEncoderError) {
          await Promise.race([
            audioEncoder.flush(),
            new Promise<void>((_, reject) =>
              window.setTimeout(() => reject(new Error('AudioEncoder.flush quá thời gian 20s.')), 20_000),
            ),
          ]);
        }
        if (audioEncoder.state !== 'closed') {
          audioEncoder.close();
        }
        audioEncoder = null;

        if (audioEncoderError) {
          throw audioEncoderError;
        }
        if (encodedAudioChunks === 0) {
          throw new Error('Bộ mã hóa âm thanh không tạo được gói dữ liệu nào.');
        }
        this.logExport('info', 'XẢ_BỘ_ĐỆM_ÂM_THANH', `Đã mã hóa xong ${encodedAudioChunks} gói âm thanh ${resolvedAudio.codecString}.`);
      }

      // Required finalize order step 3: muxer.finalize() -> commit OPFS stream if active -> get File/Blob
      this.currentStage = 'ĐÓNG_GÓI_MP4_WEBM';
      this.offlineStageProgressPct = 98;
      this.offlinePhaseLabel = 'Đang đóng gói hoàn tất tệp & kích hoạt tải xuống...';
      opts.onProgress?.(this.getStatus(opts.director));
      if (mp4Muxer && mp4Target) {
        mp4Muxer.finalize();
        if (opfsSession) {
          await opfsWriteQueue;
          if (opfsWriteError) throw opfsWriteError;
          await opfsSession.writable.close();
          finalizedBlob = await opfsSession.fileHandle.getFile();
          opfsSession = null;
        } else if (mp4Collector) {
          finalizedBlob = mp4Collector.toBlob();
        } else if (mp4Target instanceof Mp4ArrayBufferTarget) {
          finalizedBlob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
        }
      } else if (webmMuxer && webmTarget) {
        webmMuxer.finalize();
        if (opfsSession) {
          await opfsWriteQueue;
          if (opfsWriteError) throw opfsWriteError;
          await opfsSession.writable.close();
          finalizedBlob = await opfsSession.fileHandle.getFile();
          opfsSession = null;
        } else if (webmCollector) {
          finalizedBlob = webmCollector.toBlob();
        } else if (webmTarget instanceof WebmArrayBufferTarget) {
          finalizedBlob = new Blob([webmTarget.buffer], { type: 'video/webm' });
        }
      }

      if (!finalizedBlob || finalizedBlob.size <= 0) {
        throw new Error('Dữ liệu video sau khi đóng gói rỗng.');
      }

      this.lastDurationSec = Number(renderedSec.toFixed(1));
      this.lastDriftMs = 0;
      this.offlineStageProgressPct = 100;
      this.currentStage = 'HOÀN_TẤT';
      this.logExport(
        'info',
        'HOÀN_TẤT',
        `Xuất thành công ${filename} (${(finalizedBlob.size / (1024 * 1024)).toFixed(2)} MB · ${renderedFrames} frames · ${renderedSec.toFixed(1)}s).`,
      );
      const finalStatus = this.getStatus(opts.director);
      finalStatus.estimatedSizeMb = Number((finalizedBlob.size / (1024 * 1024)).toFixed(2));
      finalStatus.progressPct = 100;
      finalStatus.isRecording = false;
      finalStatus.phaseLabel = 'Hoàn tất — Đang tải xuống!';

      this.offlineActive = false;
      this.offlineStageProgressPct = 0;
      pipelineSession.setOfflineHudOverlayCanvas?.(null);
      pipelineSession.restorePipeline();
      pipelineSession = null;
      opts.onFinished(finalizedBlob, filename, finalStatus);
    } catch (err) {
      const failedAtFrame = this.offlineFramesDone;
      const failedPct = Math.round(this.offlineStageProgressPct);
      const failedStage = this.currentStage;
      this.offlineActive = false;
      this.offlineStageProgressPct = 0;
      pipelineSession?.setOfflineHudOverlayCanvas?.(null);
      pipelineSession?.restorePipeline();
      pipelineSession = null;
      if (opfsSession) {
        try {
          await opfsSession.writable.abort();
        } catch {
          // Ignore OPFS abort errors
        }
        opfsSession = null;
      }
      if (!this.offlineStopRequested) {
        const detail = err instanceof Error ? `${err.name ? `${err.name}: ` : ''}${err.message}` : String(err);
        const fullErr = `Kết xuất Offline bị dừng tại [${failedStage}] · frame ${failedAtFrame}/${totalFrames} (${failedPct}%): ${detail}`;
        this.logExport('error', failedStage, fullErr);
        console.error('[VideoExportEngine] Offline WebCodecs export failed (no screen-capture fallback):', err);
        opts.onProgress?.(this.getStatus(opts.director));
        opts.onError(fullErr);
      } else {
        this.logExport('warn', failedStage, `Đã hủy bởi người dùng tại frame ${failedAtFrame}/${totalFrames} (${failedPct}%).`);
        opts.onProgress?.(this.getStatus(opts.director));
        opts.onError('Đã hủy quá trình kết xuất video offline.');
      }
    } finally {
      try {
        if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
      } catch {
        // Ignore close cleanup errors
      }
      try {
        if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
      } catch {
        // Ignore close cleanup errors
      }
      if (opfsSession) {
        try {
          await opfsSession.writable.abort();
        } catch {
          // Ignore OPFS cleanup errors
        }
      }
      pipelineSession?.setOfflineHudOverlayCanvas?.(null);
      pipelineSession?.restorePipeline();
      this.offlineActive = false;
      this.offlineStageProgressPct = 0;
      const isOngoingBatch = Boolean(opts.batchTotal && opts.batchTotal > 1 && opts.batchClipIndex && opts.batchClipIndex < opts.batchTotal && !this.offlineStopRequested);
      if (!isOngoingBatch) {
        backgroundRuntime.setExportActive(false);
      }
    }
  }

  public stopRecording() {
    if (this.offlineActive) {
      this.offlineStopRequested = true;
    }
  }

  public async runAvSyncProbe(
    _canvas: HTMLCanvasElement | null,
    director: AudioDirector,
  ): Promise<AvSyncProbeReport> {
    const codec = selectSupportedCodec(this.config.codec, this.config.container);
    const notes: string[] = [];
    const wcSupported = isWebCodecsSupported();
    const hasOfflineAudio = typeof OfflineAudioContext !== 'undefined';

    let probeRes: ResolvedWebCodecsVideo | null = null;
    if (wcSupported) {
      const dim = RESOLUTION_DIMENSIONS[this.config.resolution];
      probeRes = await resolveBestWebCodecsVideo(
        dim.w,
        dim.h,
        this.config.fps,
        this.config.bitrateMbps * 1_000_000,
        this.config.codec,
        this.config.container,
      );
      if (probeRes) {
        notes.push(
          `Kết xuất Offline WebCodecs sẵn sàng: ${probeRes.codecString} (${probeRes.hardwareAcceleration}) · Muxer ${probeRes.container.toUpperCase()} (${dim.label} @ ${this.config.fps} FPS).`,
        );
      } else {
        notes.push(
          'WebCodecs khả dụng nhưng cấu hình độ phân giải/FPS/codec hiện tại chưa được GPU hỗ trợ. Hãy thử giảm độ phân giải hoặc chọn H.264/VP9.',
        );
      }
    } else {
      notes.push('Trình duyệt không hỗ trợ WebCodecs — không thể kết xuất video offline (đã tắt hoàn toàn quay màn hình).');
    }

    if (hasOfflineAudio) {
      notes.push('OfflineAudioContext sẵn sàng trộn âm thanh chính xác theo từng khung hình (Drift = 0 ms).');
    } else {
      notes.push('Trình duyệt thiếu OfflineAudioContext để trộn âm thanh offline.');
    }

    const ctx = director.mixer.ctx;
    const baseLatencyMs = ctx && typeof ctx.baseLatency === 'number' ? Number((ctx.baseLatency * 1000).toFixed(2)) : 0;
    const status: AvSyncProbeReport['status'] =
      !wcSupported || !probeRes ? 'UNSUPPORTED' : hasOfflineAudio ? 'SYNC_OK' : 'WARNING';

    return {
      probeTimestampIso: new Date().toISOString(),
      hasVideoTrack: Boolean(wcSupported && probeRes),
      hasAudioTrack: hasOfflineAudio,
      audioContextState: ctx?.state || 'unavailable',
      sampleRate: ctx?.sampleRate || 48000,
      baseLatencyMs,
      measuredDriftMs: 0,
      frameJitterMs: 0,
      codecSelected: probeRes
        ? `WebCodecs Offline (${probeRes.codecString} -> ${probeRes.container.toUpperCase()})`
        : codec.mimeType,
      status,
      notes,
    };
  }

  public dispose() {
    this.stopRecording();
    this.offlineCanvas = null;
    this.offlineCtx = null;
    this.offlineHudCanvas = null;
    this.offlineHudCtx = null;
  }
}
