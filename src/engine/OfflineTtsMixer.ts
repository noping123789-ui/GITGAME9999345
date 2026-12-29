import { getSpeechDspAnalysis, SPEECH_SPEED_MULTIPLIER, timeCompressAudioBuffer } from './BroadcastAudioEngine';
import { normalizeSpeechBufferInPlace, WordTiming } from './SubtitleSyncEngine';

export type TtsProvider = 'edge' | 'gemini' | 'omnivoice';

export interface TtsVoiceOption {
  id: string;
  label: string;
  provider: TtsProvider;
  lang: 'vi-VN' | 'en-US';
}

export const TTS_VOICE_OPTIONS: TtsVoiceOption[] = [
  { id: 'vi-VN-HoaiMyNeural', label: 'Hoài My · Edge Neural (Nữ VN - Mặc định)', provider: 'edge', lang: 'vi-VN' },
  { id: 'vi-VN-NamMinhNeural', label: 'Nam Minh · Edge Neural (Nam VN)', provider: 'edge', lang: 'vi-VN' },
  { id: 'en-US-AriaNeural', label: 'Aria · Edge Neural (Nữ EN)', provider: 'edge', lang: 'en-US' },
  { id: 'en-US-GuyNeural', label: 'Guy · Edge Neural (Nam EN)', provider: 'edge', lang: 'en-US' },
  { id: 'Kore', label: 'Kore · Gemini 3.8 TTS (Nữ rõ nét)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Fenrir', label: 'Fenrir · Gemini 3.8 TTS (Nam hùng tráng)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Puck', label: 'Puck · Gemini 3.8 TTS (Năng động)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Charon', label: 'Charon · Gemini 3.8 TTS (Trầm uy nghi)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Zephyr', label: 'Zephyr · Gemini 3.8 TTS (Nhẹ nhàng)', provider: 'gemini', lang: 'vi-VN' },
];

export interface OfflineTtsConfig {
  enabled: boolean;
  provider: TtsProvider;
  voice: string;
  rate: number;
  stylePrompt: string;
  scriptText: string;
  duckingStrength: number;
  voiceGain: number;
  autoFitDuration: boolean;
}

export const DEFAULT_TTS_SCRIPT = '';

export const DEFAULT_OFFLINE_TTS_CONFIG: OfflineTtsConfig = {
  enabled: true,
  provider: 'edge',
  voice: 'vi-VN-NamMinhNeural',
  rate: 1.5,
  stylePrompt: 'Giọng YouTuber Việt Nam kiểu MrBeast cực kỳ năng lượng, hào hứng bùng nổ, nhấn mạnh cảm xúc kinh ngạc như người thật!',
  scriptText: DEFAULT_TTS_SCRIPT,
  duckingStrength: 0.46,
  voiceGain: 1.25,
  autoFitDuration: true,
};

const TTS_CONFIG_STORAGE_KEY = 'omega_tts_config_v3';

export function loadPersistedTtsConfig(): OfflineTtsConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_OFFLINE_TTS_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(TTS_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OFFLINE_TTS_CONFIG };
    const p = JSON.parse(raw) as Partial<OfflineTtsConfig>;
    const parsedRate = Number(p.rate);
    const rate = Number.isFinite(parsedRate)
      ? Math.max(0.5, Math.min(4.0, Math.round(parsedRate * 100) / 100))
      : DEFAULT_OFFLINE_TTS_CONFIG.rate;
    return {
      ...DEFAULT_OFFLINE_TTS_CONFIG,
      ...p,
      rate,
      duckingStrength: Number.isFinite(Number(p.duckingStrength))
        ? Math.max(0.18, Math.min(0.62, Number(p.duckingStrength)))
        : DEFAULT_OFFLINE_TTS_CONFIG.duckingStrength,
      voiceGain: Number.isFinite(Number(p.voiceGain))
        ? Math.max(0.5, Math.min(2.0, Number(p.voiceGain)))
        : DEFAULT_OFFLINE_TTS_CONFIG.voiceGain,
    };
  } catch {
    return { ...DEFAULT_OFFLINE_TTS_CONFIG };
  }
}

export function savePersistedTtsConfig(cfg: OfflineTtsConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TTS_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

export interface ParsedScriptLine {
  text: string;
  requestedStartSec: number | null;
  lang?: 'vi' | 'en';
}

export interface DecodedTtsSegment {
  text: string;
  requestedStartSec: number | null;
  audioBuffer: AudioBuffer;
  byteLength: number;
  providerUsed: string;
  voiceUsed: string;
}

export interface TtsSynthesisResult {
  segments: DecodedTtsSegment[];
  totalSpeechSec: number;
  totalBytes: number;
  providerSummary: string;
}

export interface TtsBackendStatus {
  edgeReady: boolean;
  geminiReady: boolean;
  omniVoiceReady: boolean;
  omniVoiceCustomEndpoint: boolean;
}

export function getDefaultVoiceForProvider(provider: TtsProvider): string {
  if (provider === 'edge') return 'vi-VN-HoaiMyNeural';
  if (provider === 'gemini') return 'Kore';
  return 'Fenrir';
}

export function parseTtsScriptLines(scriptText: string): ParsedScriptLine[] {
  const rawLines = scriptText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 200);

  const extractLangTag = (raw: string): { text: string; lang?: 'vi' | 'en' } => {
    const m = /^\[(VI|EN)\]\s*(.+)$/i.exec(raw.trim());
    if (m) {
      return { lang: m[1].toLowerCase() === 'en' ? 'en' : 'vi', text: m[2].trim() };
    }
    return { text: raw.trim() };
  };

  return rawLines
    .map((line) => {
      // Match "00:04 | text" or "00:04 - text"
      const mmss = /^(\d{1,2}):(\d{2}(?:\.\d+)?)\s*[|\-–]\s*(.+)$/.exec(line);
      if (mmss) {
        const startSec = Math.max(0, Number(mmss[1]) * 60 + Number(mmss[2]));
        const parsed = extractLangTag(mmss[3]);
        return { text: parsed.text, lang: parsed.lang, requestedStartSec: Number.isFinite(startSec) ? startSec : null };
      }
      // Match "3.5s | text" or "3.5 | text"
      const secOnly = /^(\d+(?:\.\d+)?)s?\s*[|\-–]\s*(.+)$/.exec(line);
      if (secOnly) {
        const startSec = Math.max(0, Number(secOnly[1]));
        const parsed = extractLangTag(secOnly[2]);
        return { text: parsed.text, lang: parsed.lang, requestedStartSec: Number.isFinite(startSec) ? startSec : null };
      }
      const parsed = extractLangTag(line);
      return { text: parsed.text, lang: parsed.lang, requestedStartSec: null };
    })
    .filter((l) => l.text.length > 0);
}

function resolveVoiceForLine(config: OfflineTtsConfig, lang?: 'vi' | 'en'): string {
  if (config.provider !== 'edge' || !lang) return config.voice;
  const isFemale = /HoaiMy|Aria/i.test(config.voice || '');
  if (lang === 'en') return isFemale ? 'en-US-AriaNeural' : 'en-US-GuyNeural';
  return isFemale ? 'vi-VN-HoaiMyNeural' : 'vi-VN-NamMinhNeural';
}

export async function fetchTtsBackendStatus(): Promise<TtsBackendStatus> {
  try {
    const res = await fetch('/api/tts/status');
    if (!res.ok) {
      return { edgeReady: true, geminiReady: false, omniVoiceReady: false, omniVoiceCustomEndpoint: false };
    }
    return (await res.json()) as TtsBackendStatus;
  } catch {
    return { edgeReady: true, geminiReady: false, omniVoiceReady: false, omniVoiceCustomEndpoint: false };
  }
}

interface CachedTtsEntry {
  audioBuffer: AudioBuffer;
  byteLength: number;
  providerUsed: string;
  voiceUsed: string;
}

const ttsMemoryCache = new Map<string, CachedTtsEntry>();
const TTS_MEMORY_CACHE_MAX = 120;
const TTS_PERSISTENT_CACHE_NAME = 'omega-tts-offline-v1';

function buildTtsCacheKey(config: OfflineTtsConfig, text: string, lang?: 'vi' | 'en'): string {
  const styleStr = config.provider === 'edge' ? '' : (config.stylePrompt || '').trim();
  const langTag = lang || (/^en/i.test(config.voice || '') ? 'en' : 'vi');
  // Raw 1.0x audio is cached independent of playback rate so changing Tốc độ đọc is instant (0 ms)
  return `${config.provider}|${langTag}|${config.voice}|1.00|${styleStr}|${text.trim()}`;
}

async function hashCacheKeyToUrl(key: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(key);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `https://omega-tts.cache/v1/${hex}`;
    }
  } catch {
    // Fall back to deterministic encoded URI
  }
  return `https://omega-tts.cache/v1/${encodeURIComponent(key).slice(0, 180)}`;
}

export async function synthesizeTtsSegmentsOffline(
  config: OfflineTtsConfig,
  onProgress?: (completed: number, total: number, currentLine: string) => void,
  options?: { maxLines?: number; perLineTimeoutMs?: number; tolerateErrors?: boolean; totalDeadlineMs?: number },
): Promise<TtsSynthesisResult> {
  const maxLines = Math.max(1, options?.maxLines ?? 16);
  const perLineTimeoutMs = Math.max(8000, options?.perLineTimeoutMs ?? 18000);
  const tolerateErrors = Boolean(options?.tolerateErrors);
  const deadlineAt =
    typeof options?.totalDeadlineMs === 'number' && options.totalDeadlineMs > 0
      ? Date.now() + options.totalDeadlineMs
      : Infinity;
  const lines = parseTtsScriptLines(config.scriptText).slice(0, maxLines);
  if (lines.length === 0) {
    return {
      segments: [],
      totalSpeechSec: 0,
      totalBytes: 0,
      providerSummary: config.provider,
    };
  }

  // OfflineAudioContext decodes MP3/WAV byte arrays purely in RAM without touching speakers
  const decodeCtx = new OfflineAudioContext(2, 48000, 48000);
  const ordered: Array<DecodedTtsSegment | null> = new Array(lines.length).fill(null);
  let completed = 0;
  let totalSpeechSec = 0;
  let totalBytes = 0;
  let providerSummary: string = config.provider;
  let firstError: Error | null = null;

  const rememberTtsCache = (key: string, entry: CachedTtsEntry) => {
    if (ttsMemoryCache.has(key)) {
      ttsMemoryCache.delete(key);
    } else if (ttsMemoryCache.size >= TTS_MEMORY_CACHE_MAX) {
      const oldest = ttsMemoryCache.keys().next().value;
      if (oldest) ttsMemoryCache.delete(oldest);
    }
    ttsMemoryCache.set(key, entry);
  };

  const fetchOne = async (idx: number) => {
    const item = lines[idx];
    const lineVoice = resolveVoiceForLine(config, item.lang);
    const cacheKey = buildTtsCacheKey({ ...config, voice: lineVoice }, item.text, item.lang);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(() => ctrl.abort(), perLineTimeoutMs) : null;
    const speedFactor = Number.isFinite(config.rate)
      ? Math.max(0.5, Math.min(4.0, config.rate))
      : SPEECH_SPEED_MULTIPLIER;
    const compressAndMaster = (rawBuf: AudioBuffer): AudioBuffer => {
      const processed = timeCompressAudioBuffer(rawBuf, speedFactor, decodeCtx);
      normalizeSpeechBufferInPlace(processed);
      return processed;
    };
    try {
      // 1. Instant RAM cache hit (0ms) — stores RAW buffer so changing speed never double-compresses!
      const memHit = ttsMemoryCache.get(cacheKey);
      if (memHit) {
        rememberTtsCache(cacheKey, memHit);
        const audioBuffer = compressAndMaster(memHit.audioBuffer);
        providerSummary = memHit.providerUsed;
        totalBytes += memHit.byteLength;
        totalSpeechSec += audioBuffer.duration;
        ordered[idx] = {
          text: item.text,
          requestedStartSec: item.requestedStartSec,
          audioBuffer,
          byteLength: memHit.byteLength,
          providerUsed: `${memHit.providerUsed} (cache)`,
          voiceUsed: memHit.voiceUsed,
        };
        return;
      }

      // 2. Persistent browser CacheStorage hit (0ms network, local decode)
      const cacheUrl = await hashCacheKeyToUrl(cacheKey);
      if (typeof caches !== 'undefined') {
        try {
          const store = await caches.open(TTS_PERSISTENT_CACHE_NAME);
          const stored = await store.match(cacheUrl);
          if (stored && stored.ok) {
            const arr = await stored.arrayBuffer();
            if (arr.byteLength > 64) {
              try {
                const rawAudioBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
                const audioBuffer = compressAndMaster(rawAudioBuffer);
                const providerUsed = stored.headers.get('X-TTS-Provider') || config.provider;
                const voiceUsed = stored.headers.get('X-TTS-Voice') || lineVoice;
                rememberTtsCache(cacheKey, { audioBuffer: rawAudioBuffer, byteLength: arr.byteLength, providerUsed, voiceUsed });
                providerSummary = providerUsed;
                totalBytes += arr.byteLength;
                totalSpeechSec += audioBuffer.duration;
                ordered[idx] = {
                  text: item.text,
                  requestedStartSec: item.requestedStartSec,
                  audioBuffer,
                  byteLength: arr.byteLength,
                  providerUsed: `${providerUsed} (disk-cache)`,
                  voiceUsed,
                };
                return;
              } catch {
                // Self-heal corrupted CacheStorage entry so fresh bytes are fetched
                store.delete(cacheUrl).catch(() => {});
              }
            }
          }
        } catch {
          // Ignore CacheStorage read errors and fall through to /api/tts
        }
      }

      let arrayBuf: ArrayBuffer | null = null;
      let providerUsed: string = config.provider;
      let voiceUsed: string = lineVoice;
      let contentType = 'audio/mpeg';
      let lastFetchErr: Error | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl?.signal,
            body: JSON.stringify({
              text: item.text,
              provider: config.provider,
              voice: lineVoice,
              language: item.lang === 'en' ? 'en-US' : item.lang === 'vi' ? 'vi-VN' : undefined,
              rate: 1.0,
              style: config.stylePrompt,
            }),
          });

          if (!response.ok) {
            let errMsg = `HTTP ${response.status}`;
            try {
              const j = (await response.json()) as { error?: string };
              if (j?.error) errMsg = j.error;
            } catch {
              // Ignore parse error
            }
            throw new Error(errMsg);
          }

          const ab = await response.arrayBuffer();
          if (ab.byteLength < 64) {
            throw new Error('Dịch vụ TTS trả về dữ liệu âm thanh rỗng.');
          }
          arrayBuf = ab;
          providerUsed = response.headers.get('X-TTS-Provider') || config.provider;
          voiceUsed = response.headers.get('X-TTS-Voice') || lineVoice;
          contentType = response.headers.get('Content-Type') || 'audio/mpeg';
          break;
        } catch (fetchErr) {
          lastFetchErr = fetchErr instanceof Error ? fetchErr : new Error(String(fetchErr));
          if (attempt === 0 && !ctrl?.signal.aborted) {
            await new Promise((r) => setTimeout(r, 260));
          } else {
            break;
          }
        }
      }
      if (!arrayBuf) {
        throw lastFetchErr || new Error('Không tải được âm thanh TTS.');
      }

      if (typeof caches !== 'undefined') {
        caches
          .open(TTS_PERSISTENT_CACHE_NAME)
          .then((store) =>
            store.put(
              cacheUrl,
              new Response(arrayBuf!.slice(0), {
                headers: {
                  'Content-Type': contentType,
                  'X-TTS-Provider': providerUsed,
                  'X-TTS-Voice': voiceUsed,
                },
              }),
            ),
          )
          .catch(() => {});
      }

      let rawAudioBuffer: AudioBuffer;
      try {
        rawAudioBuffer = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
      } catch {
        // Fallback isolated context in case concurrent decode hiccuped
        const fallbackCtx = new OfflineAudioContext(1, 2, 24000);
        rawAudioBuffer = await fallbackCtx.decodeAudioData(arrayBuf.slice(0));
      }
      const audioBuffer = compressAndMaster(rawAudioBuffer);
      rememberTtsCache(cacheKey, { audioBuffer: rawAudioBuffer, byteLength: arrayBuf.byteLength, providerUsed, voiceUsed });

      providerSummary = providerUsed;
      totalBytes += arrayBuf.byteLength;
      totalSpeechSec += audioBuffer.duration;

      ordered[idx] = {
        text: item.text,
        requestedStartSec: item.requestedStartSec,
        audioBuffer,
        byteLength: arrayBuf.byteLength,
        providerUsed,
        voiceUsed,
      };
    } catch (err) {
      if (!firstError) {
        firstError = err instanceof Error ? err : new Error(String(err));
      }
      if (!tolerateErrors) {
        throw firstError;
      }
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      completed += 1;
      onProgress?.(completed, lines.length, item.text);
    }
  };

  onProgress?.(0, lines.length, lines[0].text);
  // Match server Edge TTS 2-lane pool so requests never queue behind 4+ others and time out!
  const concurrency = Math.min(config.provider === 'edge' ? 2 : 3, lines.length);
  let nextIdx = 0;
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < concurrency; w++) {
    workers.push(
      (async () => {
        while (nextIdx < lines.length && Date.now() < deadlineAt) {
          const cur = nextIdx++;
          await fetchOne(cur);
        }
      })(),
    );
  }
  await Promise.all(workers);

  const segments = ordered.filter((s): s is DecodedTtsSegment => s !== null);
  if (segments.length === 0 && firstError && !tolerateErrors) {
    throw firstError;
  }

  onProgress?.(lines.length, lines.length, 'Hoàn tất giải mã giọng đọc');
  return {
    segments,
    totalSpeechSec,
    totalBytes,
    providerSummary,
  };
}

export interface PlacedTtsSegment {
  seg: DecodedTtsSegment;
  startSec: number;
  endSec: number;
  playbackRate: number;
  slotIndex?: number;
}

export interface SyncedSubtitlePlacement {
  slotIndex: number;
  startSec: number;
  endSec: number;
  wordTimings: WordTiming[];
  text: string;
}

export function computePlacedTtsTimeline(
  durationSec: number,
  segments: DecodedTtsSegment[],
  config: OfflineTtsConfig,
  slotIndices?: number[],
): PlacedTtsSegment[] {
  const placed: PlacedTtsSegment[] = [];
  if (segments.length === 0 || durationSec <= 0.1) return placed;
  let cursor = 0.08;
  const targetRate = Number.isFinite(config.rate) ? Math.max(0.95, Math.min(4.0, config.rate)) : 1.24;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const requested = seg.requestedStartSec !== null ? Math.max(0.05, seg.requestedStartSec) : cursor;
    // Prevent overlaps with previous spoken line while staying tightly anchored to requested slot time
    const desiredStart = Math.max(cursor, requested);
    if (desiredStart >= durationSec - 0.12) continue;

    const dsp = getSpeechDspAnalysis(seg.audioBuffer);
    const activeDur = Math.max(0.16, dsp.trimEndSec - dsp.trimStartSec);
    // Speed was already applied cleanly via WSOLA timeCompressAudioBuffer(rawBuf, config.rate)
    let playbackRate = 1.0;
    let effectiveDur = activeDur;

    // Fit cleanly inside remaining video duration if autoFitDuration is enabled
    const remaining = Math.max(0.2, durationSec - 0.06 - desiredStart);
    if (config.autoFitDuration && effectiveDur > remaining) {
      const neededRate = activeDur / remaining;
      playbackRate = Math.min(4.0, Math.max(playbackRate, neededRate));
      effectiveDur = Math.min(remaining, activeDur / playbackRate);
    } else {
      effectiveDur = Math.min(remaining, effectiveDur);
    }
    void targetRate;

    const endSec = Math.min(durationSec - 0.02, desiredStart + effectiveDur);
    placed.push({
      seg,
      startSec: desiredStart,
      endSec,
      playbackRate,
      slotIndex: slotIndices ? slotIndices[i] : i,
    });
    cursor = endSec + 0.08;
  }
  return placed;
}

export function scheduleTtsWithAutoDucking(
  offlineCtx: OfflineAudioContext,
  durationSec: number,
  musicBus: GainNode | null,
  sfxBus: GainNode | null,
  voiceBus: GainNode,
  segments: DecodedTtsSegment[],
  config: OfflineTtsConfig,
  windowStartSec = 0,
  windowDurSec = durationSec,
  prePlaced?: PlacedTtsSegment[],
  pocketFilters?: { musicPocket?: BiquadFilterNode | null; sfxPocket?: BiquadFilterNode | null },
): { placedCount: number } {
  if (segments.length === 0 && (!prePlaced || prePlaced.length === 0)) return { placedCount: 0 };
  if (durationSec <= 0.1 || windowDurSec <= 0.02) return { placedCount: 0 };

  const placed =
    prePlaced && prePlaced.length > 0
      ? prePlaced
      : computePlacedTtsTimeline(durationSec, segments, config);

  if (placed.length === 0) return { placedCount: 0 };

  const winEndSec = windowStartSec + windowDurSec;
  let localPlacedCount = 0;

  // Schedule each decoded AudioBuffer slice overlapping [windowStartSec, winEndSec]
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    const buf = p.seg.audioBuffer;
    if (!buf || !Number.isFinite(buf.duration) || buf.duration <= 0.02) continue;
    const overlapStart = Math.max(p.startSec, windowStartSec);
    const overlapEnd = Math.min(p.endSec, winEndSec);
    if (overlapEnd - overlapStart <= 0.015) continue;

    const dsp = getSpeechDspAnalysis(buf);
    const safeRate = Number.isFinite(p.playbackRate) ? Math.max(0.5, Math.min(4.0, p.playbackRate)) : 1.0;
    const localStart = Math.max(0, Math.min(windowDurSec - 0.01, overlapStart - windowStartSec));
    const localEnd = Math.max(localStart + 0.01, Math.min(windowDurSec, overlapEnd - windowStartSec));
    // Start right on syllable 1 using dead-air trim offset
    const audioOffset = Math.max(
      0,
      Math.min(buf.duration - 0.015, dsp.trimStartSec + (overlapStart - p.startSec) * safeRate),
    );
    const maxPlaySrcDur = Math.max(0.01, Math.min(buf.duration, dsp.trimEndSec) - audioOffset);
    if (maxPlaySrcDur <= 0.01) continue;
    const audioPlayDur = Math.min(maxPlaySrcDur, Math.max(0.01, (overlapEnd - overlapStart) * safeRate));

    localPlacedCount++;
    const src = offlineCtx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(safeRate, localStart);

    // Every buffer is BS.1770 K-weighted leveled to -15.5 LUFS, so broadband gain is unified 1.0!
    // Apply only the exact per-clip adaptive clarity EQ boost needed to match EN & VI seamlessly.
    const lineGain = offlineCtx.createGain();
    lineGain.gain.setValueAtTime(1.0, localStart);
    if (overlapEnd >= p.endSec - 0.01 && localEnd - localStart > 0.08) {
      const fadeStart = Math.max(localStart, localEnd - 0.035);
      lineGain.gain.setValueAtTime(1.0, fadeStart);
      lineGain.gain.linearRampToValueAtTime(0.001, Math.max(fadeStart + 0.005, localEnd));
    }

    if ((dsp.clarityBoostDb > 0.3 || dsp.airBoostDb > 0.3) && typeof offlineCtx.createBiquadFilter === 'function') {
      const adaptPres = offlineCtx.createBiquadFilter();
      adaptPres.type = 'peaking';
      adaptPres.frequency.setValueAtTime(2200, localStart);
      adaptPres.Q.setValueAtTime(0.85, localStart);
      adaptPres.gain.setValueAtTime(dsp.clarityBoostDb, localStart);

      const adaptAir = offlineCtx.createBiquadFilter();
      adaptAir.type = 'highshelf';
      adaptAir.frequency.setValueAtTime(4800, localStart);
      adaptAir.gain.setValueAtTime(dsp.airBoostDb, localStart);

      src.connect(adaptPres).connect(adaptAir).connect(lineGain).connect(voiceBus);
    } else {
      src.connect(lineGain).connect(voiceBus);
    }
    src.start(localStart, audioOffset, audioPlayDur);
  }

  // Merge adjacent/overlapping speech intervals to avoid pumping ducking curves
  const intervals = placed
    .map((p) => ({ start: Math.max(0, p.startSec - 0.08), end: Math.min(durationSec, p.endSec + 0.22) }))
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (!last || iv.start > last.end + 0.08) {
      merged.push({ ...iv });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }

  const duckStrength = Math.max(0.18, Math.min(0.62, Number.isFinite(config.duckingStrength) ? config.duckingStrength : 0.46));
  const musicDuckGain = Math.max(0.46, 1 - duckStrength * 0.85);
  const sfxDuckGain = Math.max(0.68, 1 - duckStrength * 0.48);

  const scheduleParamDuck = (
    param: AudioParam,
    baseVal: number,
    duckVal: number,
    padIn: number,
    rampIn: number,
    padOut: number,
    rampOut: number,
  ) => {
    param.setValueAtTime(baseVal, 0);
    let lastT = 0;
    for (const w of merged) {
      if (w.end < windowStartSec - 0.2 || w.start > winEndSec + 0.2) continue;
      const ws = w.start - windowStartSec;
      const we = w.end - windowStartSec;
      if (ws < 0 && we > 0) {
        param.setValueAtTime(duckVal, 0);
      }
      const rampInStart = Math.max(lastT, Math.min(windowDurSec, ws - padIn));
      const holdStart = Math.max(rampInStart, Math.min(windowDurSec, ws + rampIn));
      const holdEnd = Math.max(holdStart, Math.min(windowDurSec, we - padOut));
      const restoreEnd = Math.max(holdEnd, Math.min(windowDurSec, we + rampOut));

      if (ws >= 0 && rampInStart < windowDurSec) {
        param.setValueAtTime(baseVal, rampInStart);
        if (holdStart > rampInStart) {
          param.linearRampToValueAtTime(duckVal, holdStart);
        } else {
          param.setValueAtTime(duckVal, holdStart);
        }
      }
      param.setValueAtTime(duckVal, holdEnd);
      if (we <= windowDurSec) {
        if (restoreEnd > holdEnd) {
          param.linearRampToValueAtTime(baseVal, restoreEnd);
        } else {
          param.setValueAtTime(baseVal, restoreEnd);
        }
        lastT = restoreEnd;
      } else {
        lastT = holdEnd;
      }
    }
  };

  if (musicBus) {
    const baseMusic = Math.max(0.2, musicBus.gain.value || 1.0);
    scheduleParamDuck(musicBus.gain, baseMusic, baseMusic * musicDuckGain, 0.05, 0.07, 0.14, 0.12);
  }
  if (sfxBus) {
    const baseSfx = Math.max(0.4, sfxBus.gain.value || 1.0);
    scheduleParamDuck(sfxBus.gain, baseSfx, baseSfx * sfxDuckGain, 0.04, 0.06, 0.10, 0.10);
  }
  // Dynamic spectral vocal-pocket sidechain ducking @ 2.2 kHz keeps bass & booms punchy while voices cut right through!
  if (pocketFilters?.musicPocket) {
    scheduleParamDuck(pocketFilters.musicPocket.gain, 0.0, -4.5, 0.05, 0.06, 0.14, 0.12);
  }
  if (pocketFilters?.sfxPocket) {
    scheduleParamDuck(pocketFilters.sfxPocket.gain, 0.0, -3.5, 0.04, 0.05, 0.12, 0.11);
  }

  return { placedCount: localPlacedCount };
}

export async function previewDecodedSegmentsInSpeaker(segments: DecodedTtsSegment[]): Promise<void> {
  if (segments.length === 0 || typeof AudioContext === 'undefined') return;
  const ctx = new AudioContext();
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    let cursor = ctx.currentTime + 0.04;
    for (const seg of segments) {
      const src = ctx.createBufferSource();
      src.buffer = seg.audioBuffer;
      src.connect(ctx.destination);
      src.start(cursor);
      cursor += seg.audioBuffer.duration + 0.25;
    }
  } catch {
    // Preview is user-initiated; ignore transient audio device errors
  }
}
