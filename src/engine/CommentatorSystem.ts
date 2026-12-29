import { AudioDirector } from './AudioDirector';
import { getSpeechDspAnalysis, SPEECH_SPEED_MULTIPLIER, timeCompressAudioBuffer } from './BroadcastAudioEngine';
import { buildAcousticWordTimings, normalizeSpeechBufferInPlace, WordTiming } from './SubtitleSyncEngine';

export type CommentatorEventType =
  | 'match_start'
  | 'faction_intro'
  | 'boss_intro'
  | 'boss_spawn'
  | 'boss_low_hp'
  | 'player_low_hp'
  | 'aerial_flip'
  | 'kill_streak'
  | 'army_clash'
  | 'objective_captured'
  | 'gate_broken'
  | 'counterattack'
  | 'ultimate_skill'
  | 'leader_killed'
  | 'scenario_end';

export type CommentatorStyle = 'mrbeast' | 'esports' | 'epic' | 'tactical';
export type CommentatorGender = 'male' | 'female';
export type CommentatorFrequency = 'low' | 'medium' | 'high';
export type CommentatorVoiceEngine = 'auto' | 'gemini' | 'edge';

export interface CommentatorSettings {
  enabled: boolean;
  style: CommentatorStyle;
  mainGender: CommentatorGender;
  coHostEnabled: boolean;
  coHostGender: CommentatorGender;
  volume: number; // 0 .. 1
  frequency: CommentatorFrequency;
  voiceEngine: CommentatorVoiceEngine;
}

export interface CommentatorLine {
  id: number;
  speaker: string;
  role: 'main' | 'cohost';
  text: string;
  language?: 'vi' | 'en';
  event: CommentatorEventType;
  style: CommentatorStyle;
  timestampMs: number;
  audioDurationSec?: number;
  audioStartPerfMs?: number;
  audioSynced?: boolean;
  wordTimings?: WordTiming[];
}

interface QueuedComment {
  event: CommentatorEventType;
  role: 'main' | 'cohost';
  priority: number;
  text: string;
  language?: 'vi' | 'en';
  createdAt: number;
}

const STORAGE_KEY = 'omega_commentator_settings_v1';
const COMMENTATOR_SEEN_KEY = 'omega_commentator_seen_texts_v2';
const MAX_PERSISTED_COMMENTATOR_SEEN = 300;

export const DEFAULT_COMMENTATOR_SETTINGS: CommentatorSettings = {
  enabled: true,
  style: 'mrbeast',
  mainGender: 'male',
  coHostEnabled: true,
  coHostGender: 'female',
  volume: 0.88,
  frequency: 'high',
  voiceEngine: 'auto',
};

const PRIORITY_BY_EVENT: Record<CommentatorEventType, number> = {
  scenario_end: 10,
  boss_intro: 9,
  boss_spawn: 9,
  boss_low_hp: 9,
  player_low_hp: 8,
  gate_broken: 8,
  kill_streak: 8,
  ultimate_skill: 7,
  aerial_flip: 7,
  objective_captured: 7,
  counterattack: 6,
  leader_killed: 6,
  army_clash: 5,
  match_start: 8,
  faction_intro: 5,
};

const COOLDOWN_BY_EVENT_MS: Record<CommentatorEventType, number> = {
  match_start: 16000,
  faction_intro: 14000,
  boss_intro: 14000,
  boss_spawn: 12000,
  boss_low_hp: 10000,
  player_low_hp: 9000,
  aerial_flip: 5000,
  kill_streak: 6000,
  army_clash: 7500,
  objective_captured: 9000,
  gate_broken: 10000,
  counterattack: 6000,
  ultimate_skill: 5500,
  leader_killed: 5500,
  scenario_end: 8000,
};

function normalizeLineKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cryptoRand(): number {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] / 0x100000000;
    }
  } catch {
    // Fallback
  }
  return Math.random();
}

function pickFreshLine(items: string[], recentNorms: string[]): string {
  if (items.length === 0) return '';
  const fresh = items.filter((item) => !recentNorms.includes(normalizeLineKey(item)));
  const pool = fresh.length > 0 ? fresh : items;
  return pool[Math.floor(cryptoRand() * pool.length)] || pool[0] || '';
}

export class CommentatorSystem {
  private settings: CommentatorSettings = { ...DEFAULT_COMMENTATOR_SETTINGS };
  private director: AudioDirector | null = null;
  private queue: QueuedComment[] = [];
  private lastPlayedAt = 0;
  private busyUntil = 0;
  private inFlightTts = false;
  private lastEventAt = new Map<CommentatorEventType, number>();
  private recentTexts: string[] = [];
  private history: CommentatorLine[] = [];
  private lineSeq = 1;
  private activeLine: CommentatorLine | null = null;
  private onLineUpdate?: (line: CommentatorLine | null) => void;
  private externalSpeakerCheck?: () => boolean;
  private clearTimer: number | null = null;
  private deferredVisualTimer: number | null = null;

  // Real neural TTS audio playback state (routed into WebAudio dialogue bus -> captured in video exports!)
  private ttsCache = new Map<string, { buf: AudioBuffer; playbackRate: number }>();
  private activeSource: AudioBufferSourceNode | null = null;
  private playbackToken = 0;
  private geminiReady: boolean | null = null;
  private geminiFlashReady: boolean | null = null;
  private exactSubtitleSync = true;
  private speedMultiplier = SPEECH_SPEED_MULTIPLIER;
  private pureLineProvider:
    | ((event: CommentatorEventType, role: 'main' | 'cohost') => { text: string; language: 'vi' | 'en' } | null)
    | null = null;

  public setSpeechSpeed(rate: number) {
    if (Number.isFinite(rate)) {
      this.speedMultiplier = Math.max(0.5, Math.min(4.0, rate));
    }
  }

  public getSpeechSpeed(): number {
    return this.speedMultiplier;
  }

  public setExactSubtitleSync(enabled: boolean) {
    this.exactSubtitleSync = Boolean(enabled);
  }

  public setPureLineProvider(
    cb: (event: CommentatorEventType, role: 'main' | 'cohost') => { text: string; language: 'vi' | 'en' } | null,
  ) {
    this.pureLineProvider = cb;
  }

  constructor() {
    this.settings = this.loadSettings();
    this.loadSeenTexts();
  }

  private loadSeenTexts() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(COMMENTATOR_SEEN_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.recentTexts = parsed.slice(-MAX_PERSISTED_COMMENTATOR_SEEN).map(String);
      }
    } catch {
      // Ignore storage errors
    }
  }

  private saveSeenTexts() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(
        COMMENTATOR_SEEN_KEY,
        JSON.stringify(this.recentTexts.slice(-MAX_PERSISTED_COMMENTATOR_SEEN)),
      );
    } catch {
      // Ignore storage errors
    }
  }

  public reshuffle(clearPersisted = false) {
    this.lastEventAt.clear();
    if (clearPersisted) {
      this.recentTexts = [];
      this.saveSeenTexts();
    }
  }

  private loadSettings(): CommentatorSettings {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_COMMENTATOR_SETTINGS };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_COMMENTATOR_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<CommentatorSettings>;
      return { ...DEFAULT_COMMENTATOR_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_COMMENTATOR_SETTINGS };
    }
  }

  private saveSettings() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors
    }
  }

  public attachDirector(director: AudioDirector) {
    this.director = director;
  }

  public setOnLineUpdate(cb: (line: CommentatorLine | null) => void) {
    this.onLineUpdate = cb;
  }

  public setExternalSpeakerCheck(cb: () => boolean) {
    this.externalSpeakerCheck = cb;
  }

  public isSpeaking(): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Boolean(this.activeSource) || this.inFlightTts || now < this.busyUntil;
  }

  public getSettings(): CommentatorSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<CommentatorSettings>) {
    const wasEnabled = this.settings.enabled;
    this.settings = { ...this.settings, ...patch };
    this.saveSettings();
    if (wasEnabled && !this.settings.enabled) {
      this.stopImmediately();
    }
  }

  public stopImmediately() {
    this.playbackToken++;
    this.queue.length = 0;
    this.busyUntil = 0;
    this.inFlightTts = false;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation error
      }
    }
    if (this.deferredVisualTimer !== null) {
      window.clearTimeout(this.deferredVisualTimer);
      this.deferredVisualTimer = null;
    }
    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    if (this.activeLine) {
      this.activeLine = null;
      this.onLineUpdate?.(null);
    }
  }

  public getActiveLine(): CommentatorLine | null {
    return this.activeLine;
  }

  public getHistory(): CommentatorLine[] {
    return [...this.history];
  }

  public notifyEvent(
    event: CommentatorEventType,
    context?: {
      actorName?: string;
      targetName?: string;
      skillName?: string;
      scenarioName?: string;
      factionName?: string;
      count?: number;
      hpPct?: number;
    },
  ): CommentatorLine | null {
    if (!this.settings.enabled) return null;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Respect global speaking lock: don't even generate/queue stale lines while busy unless it's a finale
    const freqGapMs =
      this.settings.frequency === 'high' ? 500 : this.settings.frequency === 'low' ? 1800 : 900;
    const isFinale = event === 'scenario_end';
    if (!isFinale && (this.isSpeaking() || this.externalSpeakerCheck?.() || now - this.lastPlayedAt < freqGapMs)) {
      return null;
    }

    const freqMult =
      this.settings.frequency === 'high' ? 0.45 : this.settings.frequency === 'low' ? 1.35 : 0.72;
    const prevEvent = this.lastEventAt.get(event);
    if (!isFinale && prevEvent !== undefined && now - prevEvent < COOLDOWN_BY_EVENT_MS[event] * freqMult) {
      return null;
    }

    const pickedMain = this.pureLineProvider?.(event, 'main') ?? null;
    const mainText = pickedMain?.text?.trim() || '';
    if (!mainText || this.isDuplicateRecent(mainText)) {
      return null;
    }

    this.lastEventAt.set(event, now);
    const prio = PRIORITY_BY_EVENT[event];
    this.enqueue({
      event,
      role: 'main',
      priority: prio,
      text: mainText,
      language: pickedMain?.language,
      createdAt: now,
    });

    // Alternate to co-host occasionally on major moments using another pure 21.5K line
    if (this.settings.coHostEnabled && this.history.length > 0 && this.history[0]?.role === 'main' && prio >= 7 && Math.random() < 0.45) {
      const pickedCo = this.pureLineProvider?.(event, 'cohost') ?? null;
      const coText = pickedCo?.text?.trim() || '';
      if (coText && !this.isDuplicateRecent(coText)) {
        this.queue = [
          {
            event,
            role: 'cohost',
            priority: prio,
            text: coText,
            language: pickedCo?.language,
            createdAt: now,
          },
        ];
      }
    }

    return this.flushQueue(now);
  }

  public step(nowMs?: number) {
    if (!this.settings.enabled || this.queue.length === 0) return;
    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.flushQueue(now);
  }

  private enqueue(item: QueuedComment) {
    // Keep queue strictly fresh (max 1 pending line) so old moments are never read late
    const cutoff = item.createdAt - 2200;
    this.queue = this.queue.filter((q) => q.createdAt >= cutoff);
    if (this.queue.length === 0 || item.priority >= this.queue[0].priority) {
      this.queue = [item];
    }
  }

  private isDuplicateRecent(text: string): boolean {
    const norm = normalizeLineKey(text);
    return this.recentTexts.includes(norm);
  }

  private flushQueue(now: number): CommentatorLine | null {
    if (this.queue.length === 0) return null;
    // Drop stale lines so commentary always matches the current frame
    this.queue = this.queue.filter((q) => now - q.createdAt <= 2600);
    if (this.queue.length === 0) return null;

    const top = this.queue[0];
    const isFinale = top.event === 'scenario_end';
    // Never interrupt an active commentator line or character line mid-sentence
    if (!isFinale && (this.isSpeaking() || this.externalSpeakerCheck?.())) {
      return null;
    }

    this.queue.shift();
    this.lastPlayedAt = now;

    const words = Math.max(3, top.text.split(/\s+/).length);
    const estDurationMs = Math.max(
      450,
      Math.min(4800, Math.round((words * 260) / Math.max(0.5, this.speedMultiplier))),
    );
    this.busyUntil = now + estDurationMs + 280;

    const norm = normalizeLineKey(top.text);
    if (!this.recentTexts.includes(norm)) {
      this.recentTexts.push(norm);
      if (this.recentTexts.length > MAX_PERSISTED_COMMENTATOR_SEEN) {
        this.recentTexts.splice(0, this.recentTexts.length - MAX_PERSISTED_COMMENTATOR_SEEN);
      }
      this.saveSeenTexts();
    }

    const line: CommentatorLine = {
      id: this.lineSeq++,
      speaker: '',
      role: top.role,
      text: top.text,
      language: top.language,
      event: top.event,
      style: this.settings.style,
      timestampMs: now,
    };

    this.activeLine = line;
    this.history.unshift(line);
    if (this.history.length > 30) this.history.length = 30;

    // In Exact Sync mode with audio enabled, wait strictly for real audio playback start
    // so zero silent orphan Vietsub lines pop up before or without speech!
    const deferUntilAudioStart =
      this.exactSubtitleSync && this.settings.enabled && Boolean(this.director) && !this.director?.isMuted();
    if (this.deferredVisualTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.deferredVisualTimer);
      this.deferredVisualTimer = null;
    }
    if (!deferUntilAudioStart) {
      this.onLineUpdate?.(line);
    }

    if (typeof window !== 'undefined') {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, deferUntilAudioStart ? estDurationMs + 3200 : estDurationMs + 280);
    }

    void this.speakNeuralBroadcastAudio(line);
    return line;
  }

  private async ensureGeminiStatus(): Promise<{ flash: boolean; lite: boolean }> {
    if (this.geminiFlashReady !== null && this.geminiReady !== null) {
      return { flash: this.geminiFlashReady, lite: this.geminiReady };
    }
    const probeAc = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const probeTid =
      probeAc && typeof window !== 'undefined' ? window.setTimeout(() => probeAc.abort(), 1200) : null;
    try {
      const res = await fetch('/api/tts/status', probeAc ? { signal: probeAc.signal } : undefined);
      if (res.ok) {
        const data = (await res.json()) as { geminiReady?: boolean; geminiFlashReady?: boolean };
        this.geminiReady = Boolean(data.geminiReady);
        this.geminiFlashReady = Boolean(data.geminiFlashReady ?? data.geminiReady);
        return { flash: this.geminiFlashReady, lite: this.geminiReady };
      }
    } catch {
      // Ignore network probe failure
    } finally {
      if (probeTid !== null && typeof window !== 'undefined') window.clearTimeout(probeTid);
    }
    this.geminiReady = false;
    this.geminiFlashReady = false;
    return { flash: false, lite: false };
  }

  private getStylePromptForLine(line: CommentatorLine): string {
    if (line.style === 'mrbeast') {
      return line.role === 'main'
        ? 'YouTuber Việt Nam kiểu MrBeast cực kỳ năng lượng, hào hứng bùng nổ, nói nhanh dứt khoát'
        : 'Giọng đồng hành Việt Nam trẻ trung, bất ngờ phấn khích, tung hứng tự nhiên kiểu video MrBeast';
    }
    if (line.style === 'epic') {
      return 'Giọng bình luận viên sử thi Việt Nam trầm hùng, giàu cảm xúc, đầy uy lực điện ảnh';
    }
    if (line.style === 'tactical') {
      return 'Giọng bình luận viên Esports Việt Nam sắc sảo, rõ ràng, chuyên nghiệp và cuốn hút';
    }
    return 'Giọng bình luận viên Esports Việt Nam sôi động, máu lửa, tăng tốc kịch tính khi giao tranh';
  }

  private async fetchNeuralBuffer(
    ctx: AudioContext,
    line: CommentatorLine,
    provider: 'omnivoice' | 'gemini' | 'edge',
  ): Promise<{ buf: AudioBuffer; playbackRate: number } | null> {
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    const isEn = line.language === 'en';
    const voice =
      provider === 'edge'
        ? isEn
          ? gender === 'female'
            ? 'en-US-AriaNeural'
            : 'en-US-GuyNeural'
          : gender === 'female'
            ? 'vi-VN-HoaiMyNeural'
            : 'vi-VN-NamMinhNeural'
        : gender === 'female'
          ? 'Kore'
          : line.style === 'mrbeast'
            ? 'Puck'
            : 'Fenrir';
    const rate = line.style === 'mrbeast' ? 1.22 : line.style === 'esports' ? 1.18 : line.style === 'epic' ? 1.1 : 1.14;
    const pitch = line.style === 'mrbeast' ? 1 : line.style === 'epic' ? -3 : 0;
    const cacheKey = `${provider}:${voice}:${line.style}:${line.role}:${line.text}`;
    const cached = this.ttsCache.get(cacheKey);
    if (cached && cached.buf.sampleRate === ctx.sampleRate) {
      const scaled = timeCompressAudioBuffer(cached.buf, this.speedMultiplier, ctx);
      normalizeSpeechBufferInPlace(scaled);
      return { buf: scaled, playbackRate: cached.playbackRate };
    }

    const ttsAc = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const ttsTid =
      ttsAc && typeof window !== 'undefined' ? window.setTimeout(() => ttsAc.abort(), 2800) : null;
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(ttsAc ? { signal: ttsAc.signal } : {}),
        body: JSON.stringify({
          text: line.text,
          provider,
          voice,
          language: isEn ? 'en-US' : 'vi-VN',
          rate: 1.0,
          pitch,
          emotion: line.style === 'mrbeast' ? 'mrbeast hype excited' : line.style,
          style: this.getStylePromptForLine(line),
        }),
      });
      if (!res.ok) return null;
      const usedProvider = res.headers.get('X-TTS-Provider') || '';
      if (provider === 'omnivoice' && usedProvider.includes('quota-fallback')) {
        this.geminiFlashReady = false;
      }
      if (provider === 'gemini' && usedProvider.includes('fallback')) {
        this.geminiReady = false;
      }
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 64) return null;
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      const rawEntry = { buf: decoded, playbackRate: 1.0 };
      if (this.ttsCache.size >= 36) {
        const oldest = this.ttsCache.keys().next().value;
        if (oldest) this.ttsCache.delete(oldest);
      }
      this.ttsCache.set(cacheKey, rawEntry);
      const compressed = timeCompressAudioBuffer(decoded, this.speedMultiplier, ctx);
      normalizeSpeechBufferInPlace(compressed);
      return { buf: compressed, playbackRate: 1.0 };
    } finally {
      if (ttsTid !== null && typeof window !== 'undefined') window.clearTimeout(ttsTid);
    }
  }

  private playDecodedBroadcastBuffer(ctx: AudioContext, buf: AudioBuffer, line: CommentatorLine, playbackRate = 1.0) {
    if (!this.director || !this.settings.enabled || this.director.isMuted()) return;
    const dialogueBus = this.director.mixer.getBusNode('dialogue') || ctx.destination;

    // Stop any previous active line smoothly
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already ended
      }
      this.activeSource = null;
    }

    const safeRate = Number.isFinite(playbackRate) ? Math.max(0.85, Math.min(1.4, playbackRate)) : 1.0;
    const effectiveDur = buf.duration / safeRate;
    // Gentle sidechain ducking so game audio stays energetic and punchy
    this.director.mixer.triggerDucking(0.68, Math.max(0.55, effectiveDur + 0.16));
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.busyUntil = Math.max(this.busyUntil, nowPerf + effectiveDur * 1000 + 220);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(safeRate, ctx.currentTime);

    // Studio broadcast YouTuber vocal chain: removes boxy synthetic tone & adds natural room mic presence
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(85, ctx.currentTime);
    hpf.Q.setValueAtTime(0.7, ctx.currentTime);

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.setValueAtTime(175, ctx.currentTime);
    warmth.gain.setValueAtTime(1.6, ctx.currentTime);

    const deBox = ctx.createBiquadFilter();
    deBox.type = 'peaking';
    deBox.frequency.setValueAtTime(420, ctx.currentTime);
    deBox.Q.setValueAtTime(1.2, ctx.currentTime);
    deBox.gain.setValueAtTime(-1.4, ctx.currentTime);

    const dsp = getSpeechDspAnalysis(buf);
    const activeDur = Math.max(0.18, dsp.trimEndSec - dsp.trimStartSec);
    const effectiveDurTrim = activeDur / safeRate;

    const viMid = ctx.createBiquadFilter();
    viMid.type = 'peaking';
    viMid.frequency.setValueAtTime(2200, ctx.currentTime);
    viMid.Q.setValueAtTime(0.85, ctx.currentTime);
    viMid.gain.setValueAtTime(dsp.clarityBoostDb, ctx.currentTime);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3400, ctx.currentTime);
    presence.Q.setValueAtTime(1.0, ctx.currentTime);
    presence.gain.setValueAtTime(1.4, ctx.currentTime);

    const air = ctx.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.setValueAtTime(5000, ctx.currentTime);
    air.gain.setValueAtTime(dsp.airBoostDb, ctx.currentTime);

    const vComp = ctx.createDynamicsCompressor();
    vComp.threshold.setValueAtTime(-17, ctx.currentTime);
    vComp.knee.setValueAtTime(10, ctx.currentTime);
    vComp.ratio.setValueAtTime(2.6, ctx.currentTime);
    vComp.attack.setValueAtTime(0.004, ctx.currentTime);
    vComp.release.setValueAtTime(0.14, ctx.currentTime);

    const g = ctx.createGain();
    const vol = Math.max(0.25, Math.min(1.65, this.settings.volume * 1.42));
    g.gain.setValueAtTime(vol, ctx.currentTime);

    src.connect(hpf).connect(warmth).connect(deBox).connect(viMid).connect(presence).connect(air).connect(vComp).connect(g).connect(dialogueBus);

    // Subtle early-reflection room ambience (dry TTS -> warm natural microphone space)
    let ambDelay: DelayNode | null = null;
    let ambLp: BiquadFilterNode | null = null;
    let ambGain: GainNode | null = null;
    if (typeof ctx.createDelay === 'function') {
      ambDelay = ctx.createDelay(0.1);
      ambDelay.delayTime.setValueAtTime(0.014, ctx.currentTime);
      ambLp = ctx.createBiquadFilter();
      ambLp.type = 'lowpass';
      ambLp.frequency.setValueAtTime(2600, ctx.currentTime);
      ambGain = ctx.createGain();
      ambGain.gain.setValueAtTime(vol * 0.065, ctx.currentTime);
      vComp.connect(ambDelay).connect(ambLp).connect(ambGain).connect(dialogueBus);
    }

    src.onended = () => {
      if (this.activeSource === src) this.activeSource = null;
      const donePerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.busyUntil = donePerf + 220;
      if (typeof window !== 'undefined' && this.activeLine?.id === line.id) {
        if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
        this.clearTimer = window.setTimeout(() => {
          if (this.activeLine?.id === line.id) {
            this.activeLine = null;
            this.onLineUpdate?.(null);
          }
        }, 100);
      }
      try {
        src.disconnect();
        hpf.disconnect();
        warmth.disconnect();
        deBox.disconnect();
        viMid.disconnect();
        presence.disconnect();
        air.disconnect();
        vComp.disconnect();
        g.disconnect();
        ambDelay?.disconnect();
        ambLp?.disconnect();
        ambGain?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    this.activeSource = src;
    if (this.deferredVisualTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.deferredVisualTimer);
      this.deferredVisualTimer = null;
    }
    const exactStartPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.busyUntil = Math.max(this.busyUntil, exactStartPerfMs + effectiveDurTrim * 1000 + 180);
    src.start(ctx.currentTime, dsp.trimStartSec, Math.max(0.12, dsp.trimEndSec - dsp.trimStartSec));

    // Compute exact acoustic word timestamps directly from the decoded waveform (shifted for trim offset)!
    const aligned = buildAcousticWordTimings(line.text, buf, buf.duration, safeRate);
    const trimShiftSec = dsp.trimStartSec / safeRate;
    const shiftedTimings = aligned.timings.map((wt) => ({
      text: wt.text,
      startSec: Math.max(0, wt.startSec - trimShiftSec),
      endSec: Math.max(0.02, wt.endSec - trimShiftSec),
    }));
    if (this.activeLine?.id === line.id) {
      const syncedLine: CommentatorLine = {
        ...line,
        audioDurationSec: effectiveDurTrim,
        audioStartPerfMs: exactStartPerfMs,
        audioSynced: true,
        wordTimings: shiftedTimings,
      };
      this.activeLine = syncedLine;
      this.onLineUpdate?.(syncedLine);
    }

    if (typeof window !== 'undefined' && this.activeLine?.id === line.id) {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, Math.ceil(effectiveDurTrim * 1000) + 140);
    }
  }

  private async speakNeuralBroadcastAudio(line: CommentatorLine) {
    if (!this.settings.enabled || this.director?.isMuted()) return;
    const token = ++this.playbackToken;
    const ctx = this.director?.mixer.ensureContext();
    if (!ctx) {
      this.speakFallbackBrowserTts(line);
      return;
    }
    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise((r) => setTimeout(r, 250)),
      ]);
    }

    this.inFlightTts = true;
    try {
      const engine = this.settings.voiceEngine;
      const status = await this.ensureGeminiStatus();
      const providers: Array<'omnivoice' | 'gemini' | 'edge'> =
        engine === 'edge'
          ? ['edge']
          : status.lite
            ? ['gemini', 'edge']
            : status.flash
              ? ['omnivoice', 'edge']
              : ['edge'];

      for (const provider of providers) {
        if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
          return;
        }
        const maxAttempts = provider === 'edge' ? 2 : 1;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
            return;
          }
          try {
            const res = await this.fetchNeuralBuffer(ctx, line, provider);
            if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
              return;
            }
            if (res) {
              this.playDecodedBroadcastBuffer(ctx, res.buf, line, res.playbackRate);
              return;
            }
          } catch {
            // Retry once on transient socket/queue hiccup
          }
          if (attempt === 0 && maxAttempts > 1) {
            await new Promise((r) => setTimeout(r, 250));
          }
        }
      }

      // Last-resort offline fallback
      if (token === this.playbackToken && this.settings.enabled && !this.director?.isMuted()) {
        this.speakFallbackBrowserTts(line);
      }
    } finally {
      if (token === this.playbackToken) {
        this.inFlightTts = false;
      }
    }
  }

  private resolveVietnameseVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ||
      voices.find((v) => v.lang.toLowerCase().includes('vn')) ||
      null
    );
  }

  private speakFallbackBrowserTts(line: CommentatorLine) {
    if (!this.settings.enabled || this.director?.isMuted()) return;
    if (this.deferredVisualTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.deferredVisualTimer);
      this.deferredVisualTimer = null;
    }
    const emitTextImmediately = (durSec = 2.4) => {
      if (this.activeLine?.id !== line.id) return;
      const aligned = buildAcousticWordTimings(line.text, null, durSec, 1.0);
      const syncedLine: CommentatorLine = {
        ...line,
        audioDurationSec: durSec,
        audioStartPerfMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
        audioSynced: true,
        wordTimings: aligned.timings,
      };
      this.activeLine = syncedLine;
      this.onLineUpdate?.(syncedLine);
    };
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      emitTextImmediately(2.4);
      return;
    }
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    const isEn = line.language === 'en';
    this.director?.mixer.triggerDucking(0.45, 2.2);
    try {
      const synth = window.speechSynthesis;
      if (line.role === 'main') synth.cancel();
      const utter = new SpeechSynthesisUtterance(line.text);
      if (isEn) {
        const voices = synth.getVoices();
        const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
        if (enVoice) utter.voice = enVoice;
        utter.lang = enVoice?.lang || 'en-US';
      } else {
        const viVoice = this.resolveVietnameseVoice();
        if (viVoice) {
          utter.voice = viVoice;
          utter.lang = viVoice.lang || 'vi-VN';
        } else {
          utter.lang = 'vi-VN';
        }
      }
      utter.pitch = gender === 'female' ? 1.18 : 0.96;
      utter.rate = Math.max(0.5, Math.min(4.0, this.speedMultiplier));
      const masterScale = this.director
        ? Math.max(0.35, this.director.mixer.settings.masterVolume)
        : 1.0;
      utter.volume = Math.max(0.2, Math.min(1.0, this.settings.volume * masterScale));
      const estSec = Math.max(0.45, line.text.split(/\s+/).length / Math.max(3.5, utter.rate * 2.9));
      let emitted = false;
      const emitStart = () => {
        if (emitted || this.activeLine?.id !== line.id) return;
        emitted = true;
        emitTextImmediately(estSec);
      };
      utter.onstart = emitStart;
      utter.onend = () => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      };
      synth.speak(utter);
      if (!this.exactSubtitleSync) {
        window.setTimeout(emitStart, 120);
      }
    } catch {
      if (!this.exactSubtitleSync) {
        emitTextImmediately(0.9);
      }
    }
  }

  public getTelemetry() {
    return {
      enabled: this.settings.enabled,
      style: this.settings.style,
      voiceEngine: this.settings.voiceEngine,
      coHostEnabled: this.settings.coHostEnabled,
      queueLength: this.queue.length,
      lastPlayedAt: this.lastPlayedAt,
      historyCount: this.history.length,
    };
  }

  public dispose() {
    this.stopImmediately();
    this.ttsCache.clear();
    this.director = null;
  }
}
