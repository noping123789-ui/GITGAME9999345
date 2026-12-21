import { AudioDirector } from './AudioDirector';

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
  event: CommentatorEventType;
  style: CommentatorStyle;
  timestampMs: number;
}

interface QueuedComment {
  event: CommentatorEventType;
  role: 'main' | 'cohost';
  priority: number;
  text: string;
  createdAt: number;
}

const STORAGE_KEY = 'omega_commentator_settings_v1';

export const DEFAULT_COMMENTATOR_SETTINGS: CommentatorSettings = {
  enabled: true,
  style: 'mrbeast',
  mainGender: 'male',
  coHostEnabled: true,
  coHostGender: 'female',
  volume: 0.88,
  frequency: 'medium',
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
  match_start: 24000,
  faction_intro: 22000,
  boss_intro: 28000,
  boss_spawn: 24000,
  boss_low_hp: 20000,
  player_low_hp: 16000,
  aerial_flip: 10000,
  kill_streak: 12000,
  army_clash: 18000,
  objective_captured: 15000,
  gate_broken: 18000,
  counterattack: 12000,
  ultimate_skill: 12000,
  leader_killed: 10000,
  scenario_end: 12000,
};

function normalizeLineKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickFreshLine(items: string[], recentNorms: string[]): string {
  if (items.length === 0) return '';
  const fresh = items.filter((item) => !recentNorms.includes(normalizeLineKey(item)));
  const pool = fresh.length > 0 ? fresh : items;
  return pool[Math.floor(Math.random() * pool.length)] || pool[0] || '';
}

export class CommentatorSystem {
  private settings: CommentatorSettings = { ...DEFAULT_COMMENTATOR_SETTINGS };
  private director: AudioDirector | null = null;
  private queue: QueuedComment[] = [];
  private lastPlayedAt = 0;
  private busyUntil = 0;
  private inFlightTts = false;
  private inFlightStartedAt = 0;
  private lastEventAt = new Map<CommentatorEventType, number>();
  private recentTexts: string[] = [];
  private history: CommentatorLine[] = [];
  private lineSeq = 1;
  private activeLine: CommentatorLine | null = null;
  private onLineUpdate?: (line: CommentatorLine | null) => void;
  private externalSpeakerCheck?: () => boolean;
  private clearTimer: number | null = null;

  // Real neural TTS audio playback state (routed into WebAudio dialogue bus -> captured in video exports!)
  private ttsCache = new Map<string, AudioBuffer>();
  private activeSource: AudioBufferSourceNode | null = null;
  private playbackToken = 0;
  private geminiReady: boolean | null = null;
  private geminiFlashReady: boolean | null = null;

  constructor() {
    this.settings = this.loadSettings();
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
    // Safety watchdog: never let a stalled TTS request deadlock live commentary forever
    if (this.inFlightTts && this.inFlightStartedAt > 0 && now - this.inFlightStartedAt > 12000) {
      this.inFlightTts = false;
      this.inFlightStartedAt = 0;
    }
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
    this.inFlightStartedAt = 0;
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
      this.settings.frequency === 'high' ? 2200 : this.settings.frequency === 'low' ? 5800 : 3600;
    const isFinale = event === 'scenario_end';
    if (!isFinale && (this.isSpeaking() || this.externalSpeakerCheck?.() || now - this.lastPlayedAt < freqGapMs)) {
      return null;
    }

    const freqMult =
      this.settings.frequency === 'high' ? 0.78 : this.settings.frequency === 'low' ? 1.65 : 1.0;
    const prevEvent = this.lastEventAt.get(event);
    if (!isFinale && prevEvent !== undefined && now - prevEvent < COOLDOWN_BY_EVENT_MS[event] * freqMult) {
      return null;
    }

    const mainText = this.formatLine(event, 'main', context);
    if (!mainText || this.isDuplicateRecent(mainText)) {
      return null;
    }

    this.lastEventAt.set(event, now);
    const prio = PRIORITY_BY_EVENT[event];
    this.enqueue({ event, role: 'main', priority: prio, text: mainText, createdAt: now });

    // Alternate to co-host occasionally on major moments instead of stacking back-to-back sentences
    if (this.settings.coHostEnabled && this.history.length > 0 && this.history[0]?.role === 'main' && prio >= 7 && Math.random() < 0.45) {
      const coText = this.formatLine(event, 'cohost', context);
      if (coText && !this.isDuplicateRecent(coText)) {
        this.queue = [{ event, role: 'cohost', priority: prio, text: coText, createdAt: now }];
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
    const estDurationMs = Math.max(1800, Math.min(3600, words * 220));
    this.busyUntil = now + estDurationMs + 900;

    this.recentTexts.push(normalizeLineKey(top.text));
    if (this.recentTexts.length > 32) this.recentTexts.shift();

    const speaker =
      top.role === 'main'
        ? this.settings.style === 'mrbeast'
          ? this.settings.mainGender === 'female'
            ? 'MC Hype · Linh Nhi'
            : 'MC Hype · Phong Beast'
          : this.settings.mainGender === 'female'
            ? 'BLV Chính · Linh Chi'
            : 'BLV Chính · Minh Quân'
        : this.settings.coHostGender === 'female'
          ? 'Đồng Hành · Thảo Vy'
          : 'Đồng Hành · Hoàng Long';

    const line: CommentatorLine = {
      id: this.lineSeq++,
      speaker,
      role: top.role,
      text: top.text,
      event: top.event,
      style: this.settings.style,
      timestampMs: now,
    };

    this.activeLine = line;
    this.history.unshift(line);
    if (this.history.length > 30) this.history.length = 30;
    this.onLineUpdate?.(line);

    if (typeof window !== 'undefined') {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, estDurationMs + 900);
    }

    void this.speakNeuralBroadcastAudio(line);
    return line;
  }

  private async ensureGeminiStatus(): Promise<{ flash: boolean; lite: boolean }> {
    if (this.geminiFlashReady !== null && this.geminiReady !== null) {
      return { flash: this.geminiFlashReady, lite: this.geminiReady };
    }
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 4000);
    try {
      const res = await fetch('/api/tts/status', { signal: abort.signal });
      if (res.ok) {
        const data = (await res.json()) as { geminiReady?: boolean; geminiFlashReady?: boolean };
        this.geminiReady = Boolean(data.geminiReady);
        this.geminiFlashReady = Boolean(data.geminiFlashReady ?? data.geminiReady);
        return { flash: this.geminiFlashReady, lite: this.geminiReady };
      }
    } catch {
      // Ignore network probe failure
    } finally {
      clearTimeout(timer);
    }
    this.geminiReady = false;
    this.geminiFlashReady = false;
    return { flash: false, lite: false };
  }

  private getStylePromptForLine(line: CommentatorLine): string {
    if (line.style === 'mrbeast') {
      return line.role === 'main'
        ? 'Streamer Việt Nam tự nhiên, trưởng thành, trò chuyện gần gũi với anh em người xem, giàu cảm xúc và cuốn hút'
        : 'Giọng đồng hành Việt Nam tự nhiên, tương tác hóm hỉnh, tung hứng mượt mà như hai anh em đang xem chung';
    }
    if (line.style === 'epic') {
      return 'Giọng bình luận viên sử thi Việt Nam trầm hùng, giàu cảm xúc, kể chuyện tự nhiên cuốn hút';
    }
    if (line.style === 'tactical') {
      return 'Giọng bình luận viên Esports Việt Nam sắc sảo, rõ ràng, chuyên nghiệp và gần gũi khán giả';
    }
    return 'Giọng bình luận viên Esports Việt Nam sôi động, chân thật, tăng nhịp kịch tính khi giao tranh';
  }

  private async fetchNeuralBuffer(
    ctx: AudioContext,
    line: CommentatorLine,
    provider: 'omnivoice' | 'gemini' | 'edge',
  ): Promise<AudioBuffer | null> {
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    const voice =
      provider === 'edge'
        ? gender === 'female'
          ? 'vi-VN-HoaiMyNeural'
          : 'vi-VN-NamMinhNeural'
        : gender === 'female'
          ? 'Kore'
          : line.style === 'mrbeast'
            ? 'Puck'
            : 'Fenrir';
    const rate = line.style === 'mrbeast' ? 1.07 : line.style === 'esports' ? 1.06 : line.style === 'epic' ? 0.99 : 1.02;
    const pitch = line.style === 'mrbeast' ? 0 : line.style === 'epic' ? -2 : 0;
    const cacheKey = `${provider}:${voice}:${line.style}:${line.role}:${line.text}`;
    const cached = this.ttsCache.get(cacheKey);
    if (cached && cached.sampleRate === ctx.sampleRate) {
      return cached;
    }

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 8000);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          text: line.text,
          provider,
          voice,
          language: 'vi-VN',
          rate,
          pitch,
          emotion: line.style === 'mrbeast' ? 'natural excited streamer' : line.style,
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
      if (arr.byteLength < 256) return null;
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      if (this.ttsCache.size >= 36) {
        const oldest = this.ttsCache.keys().next().value;
        if (oldest) this.ttsCache.delete(oldest);
      }
      this.ttsCache.set(cacheKey, decoded);
      return decoded;
    } finally {
      clearTimeout(timer);
    }
  }

  private playDecodedBroadcastBuffer(ctx: AudioContext, buf: AudioBuffer, line: CommentatorLine): boolean {
    if (!this.director || !this.settings.enabled || this.director.isMuted()) return false;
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

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.busyUntil = Math.max(this.busyUntil, nowPerf + buf.duration * 1000 + 850);

    const src = ctx.createBufferSource();
    src.buffer = buf;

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

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3200, ctx.currentTime);
    presence.Q.setValueAtTime(1.0, ctx.currentTime);
    presence.gain.setValueAtTime(1.9, ctx.currentTime);

    const air = ctx.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.setValueAtTime(9200, ctx.currentTime);
    air.gain.setValueAtTime(1.2, ctx.currentTime);

    const vComp = ctx.createDynamicsCompressor();
    vComp.threshold.setValueAtTime(-14, ctx.currentTime);
    vComp.knee.setValueAtTime(10, ctx.currentTime);
    vComp.ratio.setValueAtTime(2.8, ctx.currentTime);
    vComp.attack.setValueAtTime(0.004, ctx.currentTime);
    vComp.release.setValueAtTime(0.12, ctx.currentTime);

    const g = ctx.createGain();
    const vol = Math.max(0.05, Math.min(0.86, this.settings.volume * 0.85));
    g.gain.setValueAtTime(vol, ctx.currentTime);

    src.connect(hpf).connect(warmth).connect(deBox).connect(presence).connect(air).connect(vComp).connect(g).connect(dialogueBus);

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

    let cleaned = false;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (safetyTimer !== null) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (this.activeSource === src) this.activeSource = null;
      const donePerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.busyUntil = Math.min(this.busyUntil, donePerf + 650);
      try {
        src.disconnect();
        hpf.disconnect();
        warmth.disconnect();
        deBox.disconnect();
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

    src.onended = cleanup;
    safetyTimer = setTimeout(cleanup, Math.ceil((buf.duration + 1.5) * 1000));

    this.activeSource = src;
    try {
      src.start(ctx.currentTime);
      // Only duck music/SFX once audio genuinely started playing
      this.director.mixer.triggerDucking(0.38, Math.max(1.0, buf.duration + 0.25));
    } catch {
      cleanup();
      this.busyUntil = 0;
      return false;
    }

    if (typeof window !== 'undefined' && this.activeLine?.id === line.id) {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, Math.ceil(buf.duration * 1000) + 550);
    }
    return true;
  }

  private async speakNeuralBroadcastAudio(line: CommentatorLine) {
    if (!this.settings.enabled || this.director?.isMuted()) return;
    const token = ++this.playbackToken;
    const ctx = this.director?.mixer.ensureContext();
    if (!ctx) {
      this.speakFallbackBrowserTts(line);
      return;
    }
    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 400)),
      ]);
    }

    this.inFlightTts = true;
    this.inFlightStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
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
        try {
          const buf = await this.fetchNeuralBuffer(ctx, line, provider);
          if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
            return;
          }
          if (buf && ctx.state === 'running') {
            if (this.playDecodedBroadcastBuffer(ctx, buf, line)) {
              return;
            }
          }
        } catch {
          // Try fallback provider cleanly
        }
      }

      // Last-resort offline fallback
      if (token === this.playbackToken && this.settings.enabled && !this.director?.isMuted()) {
        this.speakFallbackBrowserTts(line);
      }
    } finally {
      if (token === this.playbackToken) {
        this.inFlightTts = false;
        this.inFlightStartedAt = 0;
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
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.busyUntil = 0;
      return;
    }
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    try {
      const synth = window.speechSynthesis;
      if (synth.paused) synth.resume();
      if (line.role === 'main') synth.cancel();
      const utter = new SpeechSynthesisUtterance(line.text);
      const viVoice = this.resolveVietnameseVoice();
      if (viVoice) {
        utter.voice = viVoice;
        utter.lang = viVoice.lang || 'vi-VN';
      } else {
        utter.lang = 'vi-VN';
      }
      utter.pitch = gender === 'female' ? 1.12 : 0.96;
      utter.rate = line.style === 'mrbeast' ? 1.08 : line.style === 'esports' ? 1.06 : 1.0;
      const masterScale = this.director
        ? Math.max(0.35, this.director.mixer.settings.masterVolume)
        : 1.0;
      utter.volume = Math.max(0.2, Math.min(1.0, this.settings.volume * masterScale));
      utter.onerror = () => {
        this.busyUntil = 0;
      };
      this.director?.mixer.triggerDucking(0.45, 2.2);
      synth.speak(utter);
      if (synth.paused) synth.resume();
    } catch {
      this.busyUntil = 0;
    }
  }

  private formatLine(
    event: CommentatorEventType,
    role: 'main' | 'cohost',
    ctx?: {
      actorName?: string;
      targetName?: string;
      skillName?: string;
      scenarioName?: string;
      factionName?: string;
      count?: number;
      hpPct?: number;
    },
  ): string {
    const rawActor = (ctx?.actorName || 'chiến binh của chúng ta').trim();
    const actor = /thiên kiếm/i.test(rawActor) ? 'nhân vật chính' : rawActor;
    const target = ctx?.targetName || 'con Boss';
    const rawSkill = (ctx?.skillName || '').trim();
    const skillEchoesActor =
      !rawSkill ||
      /thiên kiếm/i.test(rawSkill) ||
      rawSkill.toLowerCase().includes(rawActor.toLowerCase()) ||
      rawActor.toLowerCase().includes(rawSkill.toLowerCase());
    const skill = skillEchoesActor ? 'chiêu cuối cực nặng' : rawSkill;
    const scenario = ctx?.scenarioName || 'trận đấu này';
    const faction = ctx?.factionName || 'phe ta';
    const count = Math.max(2, Math.round(ctx?.count || 0));
    const hpPct = Math.max(1, Math.min(99, Math.round(ctx?.hpPct || 0)));
    const style = this.settings.style;
    const pick = (items: string[]) => pickFreshLine(items, this.recentTexts);

    if (role === 'cohost') {
      if (style === 'mrbeast') {
        switch (event) {
          case 'boss_intro':
          case 'boss_spawn':
            return pick([
              `Nói thật nhìn ${target} to áp đảo quá anh em ơi!`,
              `Pha này khó nhằn thật đấy, ${target} vừa áp sát rồi!`,
              `Anh em đoán xem có trụ nổi đợt đánh đầu không?`,
            ]);
          case 'boss_low_hp':
            return pick([
              `Còn đúng ${hpPct} phần trăm máu thôi, đừng vội giây cuối nhé!`,
              `Thề luôn xem mà nín thở, sắp hạ được ${target} rồi!`,
            ]);
          case 'player_low_hp':
            return pick([
              `Úi máu tụt còn ${hpPct} phần trăm rồi, lùi một nhịp đi!`,
              `Pha này mà sống sót thoát ra thì đúng là quá dẻo!`,
            ]);
          case 'aerial_flip':
            return pick([
              `Ôi pha lộn người né chiêu đó mượt thật sự luôn!`,
              `Tôi còn chưa kịp nhìn rõ đã thoát ra ngoài rồi!`,
            ]);
          case 'kill_streak':
            return pick([
              `Liên tiếp ${count} pha hạ gục rồi, tay nóng thật sự!`,
              `Nhịp này không ai cản nổi luôn anh em ạ!`,
            ]);
          case 'ultimate_skill':
            return pick([
              `Thú thật pha bung ${skill} vừa rồi nhìn sướng cả mắt!`,
              `Cả khu vực nổ tung luôn, sát thương nặng ký thật!`,
            ]);
          case 'scenario_end':
            return pick([
              `Cảm ơn anh em đã xem đến cuối, trận này quá đáng xem!`,
              `Một cái kết không thể thuyết phục hơn thật sự!`,
            ]);
          default:
            return pick([
              `Nói thật nhịp đánh đoạn này căng cực kỳ luôn!`,
              `Anh em có thấy hai bên không ai chịu lùi một bước không?`,
              `Tôi cũng đang hồi hộp theo dõi từng giây đây!`,
            ]);
        }
      }
      switch (event) {
        case 'boss_intro':
        case 'boss_spawn':
          return pick([
            `${target} tầm đánh rộng lắm, giữ khoảng cách trước đã anh em.`,
            `Áp lực dồn lên rõ rệt khi ${target} xuất hiện.`,
          ]);
        case 'boss_low_hp':
          return `${target} chỉ còn ${hpPct} phần trăm máu, cơ hội dứt điểm đẹp đấy!`;
        case 'player_low_hp':
          return `Chỉ còn ${hpPct} phần trăm máu, pha này cần tỉnh táo lắm.`;
        case 'aerial_flip':
          return `Pha né trên không vừa rồi quá chuẩn xác luôn.`;
        case 'kill_streak':
          return `Chuỗi ${count} mạng liên tiếp, phong độ quá ổn định.`;
        case 'ultimate_skill':
          return `Pha xả ${skill} chọn góc quá khéo.`;
        case 'counterattack':
          return `Lật thế cờ nhanh đến bất ngờ luôn!`;
        case 'scenario_end':
          return `Bản lĩnh giữ nhịp cuối trận đã quyết định tất cả.`;
        default:
          return pick([
            `Hai bên giằng co căng thật sự anh em ạ.`,
            `Nhịp giao tranh đẩy lên rất cao rồi.`,
          ]);
      }
    }

    // Natural, mature, viewer-interactive Vietnamese commentary
    if (style === 'mrbeast') {
      switch (event) {
        case 'match_start':
          return pick([
            `Nói thật với anh em, ${scenario} này hứa hẹn căng từ giây đầu luôn!`,
            `Vào trận rồi anh em ơi, cùng xem hôm nay có pha lật kèo nào không!`,
            `Đừng chớp mắt nhé anh em, nhịp mở màn đang nóng lên rồi!`,
          ]);
        case 'faction_intro':
          return pick([
            `Nhìn đội hình ${faction} tràn lên kìa, khí thế thật sự!`,
            `Thú thật ${faction} giữ cự ly rất tốt ở pha mở màn này.`,
          ]);
        case 'boss_intro':
        case 'boss_spawn':
          return pick([
            `Anh em nhìn kìa, ${target} vừa đáp xuống ngay trước mặt luôn!`,
            `Nói thật pha này hơi căng rồi, ${target} áp sát nhanh quá!`,
            `Đứng tim thật sự, ${target} vừa lộ diện ngay giữa tâm điểm!`,
            `Hỏi thật anh em, gặp ${target} kiểu này có kịp né không?`,
          ]);
        case 'boss_low_hp':
          return pick([
            `Còn có ${hpPct} phần trăm máu thôi anh em ơi, dứt điểm luôn đi!`,
            `Thề luôn tôi nín thở từ nãy giờ, ${target} sắp ngã rồi!`,
            `Đừng chủ quan giây cuối nhé, ${target} lung lay lắm rồi!`,
            `Thêm một nhịp chuẩn nữa là xong ${target} anh em ạ!`,
          ]);
        case 'player_low_hp':
          return pick([
            `Ối anh em ơi, máu còn có ${hpPct} phần trăm thôi, sát nút quá!`,
            `Nói thật pha này tôi thấy hồi hộp thay luôn, lùi nhanh đi!`,
            `Ngàn cân treo sợi tóc rồi anh em, đừng dính thêm đòn nhé!`,
          ]);
        case 'aerial_flip':
          return pick([
            `Anh em thấy pha nhào lộn trên không vừa rồi không? Mượt thật sự!`,
            `Tôi tưởng ăn trọn đòn rồi mà vẫn lộn vòng né sạch được!`,
            `Cắt pha này làm clip đi anh em ơi, quá đẹp mắt!`,
            `Phản xạ kiểu này đúng là không đùa được đâu!`,
          ]);
        case 'kill_streak':
          return pick([
            `Nói thật không thể tin nổi, ${count} mạng liên tiếp rồi anh em!`,
            `Tay nóng thật sự luôn, chuỗi ${count} hạ gục cực gọn!`,
            `Có ai cản nổi nữa không anh em? ${count} mạng rồi đấy!`,
          ]);
        case 'army_clash':
          return pick([
            `Anh em nhìn màn hình đi, gần ${count} đối thủ vây kín luôn rồi!`,
            `Đông nghẹt thở thật sự, ${count} người lao vào cùng một lúc!`,
            `Thú thật bị vây cỡ này mà vẫn trụ vững thì quá nể!`,
            `Giao tranh tổng nổ ra rồi anh em, mắt không kịp theo luôn!`,
          ]);
        case 'objective_captured':
          return pick([
            `Pha chiếm cứ điểm quá gọn gàng luôn anh em ơi!`,
            `Chiếm xong mục tiêu quan trọng rồi, lợi thế nghiêng hẳn!`,
          ]);
        case 'gate_broken':
          return pick([
            `Bước ngoặt tới rồi anh em ơi, ${scenario} đổi chiều hoàn toàn!`,
            `Cả phòng tuyến vỡ rồi, nhịp trận tăng tốc chóng mặt!`,
          ]);
        case 'counterattack':
          return pick([
            `Nói thật pha phản công vừa rồi quá khét luôn anh em!`,
            `Tưởng thua chắc rồi mà lật kèo trong tích tắc thế kia!`,
            `Đỡ đòn xong trả kèo ngọt lịm, đúng chất bản lĩnh!`,
            `Anh em có ngờ lại xoay ngược được tình thế như vậy không?`,
          ]);
        case 'ultimate_skill':
          return pick([
            `Khoan đã anh em ơi, nhìn pha bung ${skill} này đi!`,
            `Nói thật quả ${skill} vừa rồi canh đúng thời điểm cực kỳ!`,
            `Cả màn hình sáng rực luôn, ${skill} nổ quá đã mắt!`,
            `Sát thương pha vừa rồi phải gọi là quá nặng tay!`,
          ]);
        case 'leader_killed':
          return pick([
            `Hạ gục gọn ghẽ rồi anh em ơi, ${target} vừa ngã xuống!`,
            `Pha dứt điểm lạnh lùng thật sự, không cho ${target} kịp thở!`,
            `Quá chuẩn xác, ${target} đã rời khỏi giao tranh!`,
            `Nói thật tôi không nghĩ kết thúc nhanh đến thế đâu!`,
          ]);
        case 'scenario_end':
          return pick([
            `Xong rồi anh em ơi! Quá mãn nhãn, anh em thấy pha nào hay nhất?`,
            `Khép lại ${scenario} quá đẹp mắt, cảm ơn cả nhà đã theo dõi nhé!`,
          ]);
      }
    }

    if (style === 'esports') {
      switch (event) {
        case 'match_start':
          return `Chào anh em, ${scenario} chính thức bắt đầu!`;
        case 'faction_intro':
          return `${faction} đã vào vị trí sẵn sàng giao tranh.`;
        case 'boss_intro':
        case 'boss_spawn':
          return `${target} vừa nhập cuộc, áp lực trận đấu tăng mạnh!`;
        case 'boss_low_hp':
          return `${target} chỉ còn ${hpPct} phần trăm máu, cơ hội kết liễu!`;
        case 'player_low_hp':
          return `Tình thế báo động, chỉ còn ${hpPct} phần trăm máu!`;
        case 'aerial_flip':
          return `Pha nhào lộn né đòn quá mượt mà!`;
        case 'kill_streak':
          return `Chuỗi ${count} hạ gục liên tiếp quá thuyết phục!`;
        case 'army_clash':
          return `${count} mục tiêu đang dồn áp lực cực gắt!`;
        case 'objective_captured':
          return `Kiểm soát thành công điểm chiến lược rồi anh em!`;
        case 'gate_broken':
          return `Bước ngoặt lớn ở ${scenario}!`;
        case 'counterattack':
          return `Pha phản công cực kỳ chuẩn xác và bản lĩnh!`;
        case 'ultimate_skill':
          return `Tung ${skill} đúng thời điểm vàng!`;
        case 'leader_killed':
          return `Hạ gục thành công ${target} ngay giữa giao tranh!`;
        case 'scenario_end':
          return `Chiến thắng hoàn toàn xứng đáng sau trận đấu quá hay!`;
      }
    }

    if (style === 'epic') {
      switch (event) {
        case 'match_start':
          return `Nói thật anh em ạ, ${scenario} này đúng nghĩa một thiên sử thi!`;
        case 'faction_intro':
          return `${faction} tiến bước đầy khí thế giữa chiến trường rộng lớn!`;
        case 'boss_intro':
        case 'boss_spawn':
          return `${target} vừa giáng thế, bầu không khí nghẹt thở ngay tức khắc!`;
        case 'boss_low_hp':
          return `${target} đã suy yếu rõ rệt, chỉ còn ${hpPct} phần trăm máu!`;
        case 'player_low_hp':
          return `Ngưỡng máu tụt còn ${hpPct} phần trăm, khoảnh khắc thử thách nhất!`;
        case 'aerial_flip':
          return `Cú xoay mình giữa không trung đẹp như cảnh phim luôn anh em!`;
        case 'kill_streak':
          return `Liên hoàn ${count} pha hạ gục đầy bản lĩnh!`;
        case 'army_clash':
          return `Gần ${count} chiến binh cùng va chạm giữa bão hiệu ứng!`;
        case 'objective_captured':
          return `Cứ điểm then chốt đã đổi chủ!`;
        case 'gate_broken':
          return `Cục diện rung chuyển mạnh ở ${scenario}!`;
        case 'counterattack':
          return `Một pha nghịch chuyển tình thế đáng nhớ!`;
        case 'ultimate_skill':
          return `Pha bùng nổ ${skill} quá mãn nhãn!`;
        case 'leader_killed':
          return `${target} đã ngã xuống sau màn đối đầu nghẹt thở!`;
        case 'scenario_end':
          return `Khải hoàn trọn vẹn — một trận đấu khó quên anh em ạ!`;
      }
    }

    // Tactical
    switch (event) {
      case 'match_start':
        return `${scenario} bắt đầu, cùng theo dõi cách hai bên triển khai nhé.`;
      case 'faction_intro':
        return `${faction} đang kiểm soát khá chắc khu vực trung lộ.`;
      case 'boss_intro':
      case 'boss_spawn':
        return `Lưu ý nhé anh em, ${target} đã xuất hiện trong tầm giao tranh.`;
      case 'boss_low_hp':
        return `${target} còn ${hpPct} phần trăm máu, thời điểm dồn sát thương tốt.`;
      case 'player_low_hp':
        return `Máu còn ${hpPct} phần trăm, nên lùi một nhịp để giữ an toàn.`;
      case 'aerial_flip':
        return `Pha lộn người né sát thương rất đúng nhịp.`;
      case 'kill_streak':
        return `Đạt chuỗi ${count} mục tiêu bị loại liên tiếp.`;
      case 'army_clash':
        return `Có ${count} mục tiêu đang áp sát cùng lúc, cần giữ đội hình.`;
      case 'objective_captured':
        return `Kiểm soát xong cứ điểm chiến lược.`;
      case 'gate_broken':
        return `Thế trận vừa mở ra bước ngoặt mới ở ${scenario}.`;
      case 'counterattack':
        return `Pha phản công phá vỡ gọn gàng đội hình đối phương.`;
      case 'ultimate_skill':
        return `Chọn góc tung ${skill} diện rộng rất hiệu quả.`;
      case 'leader_killed':
        return `Đã loại bỏ được ${target} khỏi giao tranh.`;
      case 'scenario_end':
        return `${scenario} khép lại với thế trận quá chặt chẽ.`;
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
