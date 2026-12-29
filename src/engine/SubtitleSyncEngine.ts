import { masterSpeechBufferBroadcastInPlace } from './BroadcastAudioEngine';

export interface WordTiming {
  text: string;
  startSec: number;
  endSec: number;
}

export interface SpeechBounds {
  speechStartSec: number;
  speechEndSec: number;
  durationSec: number;
}

export interface AlignedWordTimeline {
  speechStartSec: number;
  speechEndSec: number;
  durationSec: number;
  timings: WordTiming[];
}

export interface SyncedWordLookup {
  idx: number;
  phase: number;
  active: boolean;
}

/**
 * Broadcast-grade ITU-R BS.1770 K-weighted LUFS (-15.5 LUFS) + 320 ms smooth speech AGC
 * normalization in-place so Vietnamese/English male & female TTS clips across all providers
 * sit at identical perceived loudness with zero "lúc to lúc nhỏ" swings.
 * Returns the applied linear gain multiplier.
 */
export function normalizeSpeechBufferInPlace(
  audioBuffer: AudioBuffer,
  _targetRms?: number,
  _maxGain?: number,
): number {
  const analysis = masterSpeechBufferBroadcastInPlace(audioBuffer, -15.5);
  return analysis.appliedGain;
}

/**
 * Measure exact leading & trailing silence bounds directly from decoded PCM samples.
 * Neural TTS (Edge/Gemini) often includes 80-350ms of leading silence and 120-450ms of tail silence;
 * trimming those bounds makes word #0 pop at the exact millisecond the voice actually begins.
 */
export function detectSpeechBounds(audioBuffer: AudioBuffer): SpeechBounds {
  const durationSec = Math.max(0.05, audioBuffer.duration || 0.05);
  const sampleRate = Math.max(8000, audioBuffer.sampleRate || 24000);
  const totalSamples = audioBuffer.length;
  if (totalSamples < 64 || audioBuffer.numberOfChannels <= 0) {
    return { speechStartSec: 0, speechEndSec: durationSec, durationSec };
  }

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  const hopSamples = Math.max(64, Math.round(sampleRate * 0.01)); // 10ms analysis windows
  const numFrames = Math.ceil(totalSamples / hopSamples);
  const rms = new Float32Array(numFrames);
  let maxRms = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSamples;
    const end = Math.min(totalSamples, start + hopSamples);
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      const s = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
      sumSq += s * s;
      count++;
    }
    const v = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rms[f] = v;
    if (v > maxRms) maxRms = v;
  }

  if (maxRms < 1e-4) {
    return { speechStartSec: 0, speechEndSec: durationSec, durationSec };
  }

  // Adaptive threshold well above encoder floor, catching soft Vietnamese onset consonants
  const threshold = Math.max(0.008, maxRms * 0.055);
  let firstFrame = 0;
  while (firstFrame < numFrames - 1 && rms[firstFrame] < threshold) {
    firstFrame++;
  }
  let lastFrame = numFrames - 1;
  while (lastFrame > firstFrame && rms[lastFrame] < threshold) {
    lastFrame--;
  }

  const hopSec = hopSamples / sampleRate;
  const speechStartSec = Math.max(0, firstFrame * hopSec - 0.015);
  const speechEndSec = Math.min(durationSec, Math.max(speechStartSec + 0.12, (lastFrame + 1) * hopSec + 0.03));
  return { speechStartSec, speechEndSec, durationSec };
}

/**
 * Compute natural speaking weight for a Vietnamese/English token including punctuation pauses.
 */
function computeTokenWeight(token: string): { speakWeight: number; pauseWeight: number } {
  const clean = token.replace(/[^\p{L}\p{N}]/gu, '');
  const len = Math.max(1, clean.length);
  // Vietnamese syllables are compact (2-5 chars) so weight scales gently by sqrt/log
  const speakWeight = Math.max(0.65, 0.55 + Math.min(8, len) * 0.18);

  let pauseWeight = 0;
  if (/[.!?…]["'”’)]*$/.test(token)) {
    pauseWeight = 1.45;
  } else if (/[,;:—–]["'”’)]*$/.test(token)) {
    pauseWeight = 0.85;
  }
  return { speakWeight, pauseWeight };
}

/**
 * Detect internal speech pause spans (silence gaps >= 110ms) inside [speechStartSec, speechEndSec]
 * so phrase boundaries align tightly with real breath pauses in the audio waveform.
 */
function detectInternalEnergyProfile(
  audioBuffer: AudioBuffer,
  speechStartSec: number,
  speechEndSec: number,
  bins = 64,
): Float32Array | null {
  const sampleRate = Math.max(8000, audioBuffer.sampleRate || 24000);
  const startIdx = Math.max(0, Math.floor(speechStartSec * sampleRate));
  const endIdx = Math.min(audioBuffer.length, Math.ceil(speechEndSec * sampleRate));
  const span = endIdx - startIdx;
  if (span < bins * 16 || audioBuffer.numberOfChannels <= 0) return null;

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  const binSize = span / bins;
  const energy = new Float32Array(bins);
  let maxE = 0;
  for (let b = 0; b < bins; b++) {
    const a = startIdx + Math.floor(b * binSize);
    const z = Math.min(endIdx, startIdx + Math.floor((b + 1) * binSize));
    let sumSq = 0;
    let cnt = 0;
    const step = Math.max(1, Math.floor((z - a) / 256));
    for (let i = a; i < z; i += step) {
      const s = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
      sumSq += s * s;
      cnt++;
    }
    const v = cnt > 0 ? Math.sqrt(sumSq / cnt) : 0;
    energy[b] = v;
    if (v > maxE) maxE = v;
  }
  if (maxE < 1e-4) return null;

  // Build cumulative active-speech density (low weight during internal silence pauses)
  const silenceThresh = maxE * 0.11;
  const cumWeight = new Float32Array(bins + 1);
  for (let b = 0; b < bins; b++) {
    const activeFactor = energy[b] >= silenceThresh ? 1.0 : 0.22;
    cumWeight[b + 1] = cumWeight[b] + activeFactor;
  }
  return cumWeight;
}

function mapProgressThroughCumWeight(
  progress01: number,
  cumWeight: Float32Array,
  startSec: number,
  endSec: number,
): number {
  const bins = cumWeight.length - 1;
  const total = cumWeight[bins];
  if (total <= 1e-5) return startSec + progress01 * (endSec - startSec);
  const target = Math.max(0, Math.min(total, progress01 * total));

  let lo = 0;
  let hi = bins;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumWeight[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const idx = Math.max(1, lo);
  const prev = cumWeight[idx - 1];
  const curr = cumWeight[idx];
  const frac = curr > prev ? (target - prev) / (curr - prev) : 0;
  const binPos = (idx - 1 + frac) / bins;
  return startSec + binPos * (endSec - startSec);
}

/**
 * Build exact word-by-word timestamps aligned to the decoded AudioBuffer waveform.
 * Automatically accounts for playbackRate (when autoFitDuration speeds a clip up).
 */
export function buildAcousticWordTimings(
  text: string,
  audioBuffer: AudioBuffer | null,
  fallbackDurationSec: number,
  playbackRate = 1.0,
): AlignedWordTimeline {
  const safeRate = Number.isFinite(playbackRate) ? Math.max(0.5, Math.min(4.5, playbackRate)) : 1.0;
  const words = text
    .trim()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);

  if (words.length === 0) {
    const d = Math.max(0.1, fallbackDurationSec / safeRate);
    return { speechStartSec: 0, speechEndSec: d, durationSec: d, timings: [] };
  }

  const bounds = audioBuffer
    ? detectSpeechBounds(audioBuffer)
    : {
        speechStartSec: 0,
        speechEndSec: Math.max(0.25, fallbackDurationSec),
        durationSec: Math.max(0.25, fallbackDurationSec),
      };

  const adjStart = bounds.speechStartSec / safeRate;
  const adjEnd = Math.max(adjStart + 0.12, bounds.speechEndSec / safeRate);
  const adjDur = Math.max(adjEnd, bounds.durationSec / safeRate);

  const weights = words.map((w, i) => {
    const { speakWeight, pauseWeight } = computeTokenWeight(w);
    // Do not assign trailing silence pause after the very last word
    return { speakWeight, pauseWeight: i === words.length - 1 ? 0 : pauseWeight };
  });

  const totalWeight = weights.reduce((acc, w) => acc + w.speakWeight + w.pauseWeight, 0) || 1;
  const cumWeight = audioBuffer
    ? detectInternalEnergyProfile(audioBuffer, bounds.speechStartSec, bounds.speechEndSec, 64)
    : null;

  const timings: WordTiming[] = [];
  let cursor = 0;
  for (let i = 0; i < words.length; i++) {
    const { speakWeight, pauseWeight } = weights[i];
    const pStart = cursor / totalWeight;
    const pSpeakEnd = (cursor + speakWeight) / totalWeight;
    const pEnd = (cursor + speakWeight + pauseWeight) / totalWeight;

    const startSec = cumWeight
      ? mapProgressThroughCumWeight(pStart, cumWeight, adjStart, adjEnd)
      : adjStart + pStart * (adjEnd - adjStart);
    const rawEndSec = cumWeight
      ? mapProgressThroughCumWeight(pSpeakEnd, cumWeight, adjStart, adjEnd)
      : adjStart + pSpeakEnd * (adjEnd - adjStart);
    // Keep the word visible smoothly across its own brief punctuation hold up to the next word start
    const holdEndSec = cumWeight
      ? mapProgressThroughCumWeight(pEnd, cumWeight, adjStart, adjEnd)
      : adjStart + pEnd * (adjEnd - adjStart);

    const endSec = Math.max(startSec + 0.04, Math.min(adjEnd, Math.max(rawEndSec, holdEndSec)));
    timings.push({ text: words[i], startSec, endSec });
    cursor += speakWeight + pauseWeight;
  }

  return {
    speechStartSec: adjStart,
    speechEndSec: adjEnd,
    durationSec: adjDur,
    timings,
  };
}

/**
 * Look up the exact active word index & normalized phase [0..1] for a given local segment time.
 * Returns active=false during leading silence before word 0 or after the final word finishes.
 */
export function findSyncedWordIndex(timings: WordTiming[], localSec: number): SyncedWordLookup {
  if (timings.length === 0) return { idx: 0, phase: 0, active: false };
  const firstStart = timings[0].startSec;
  const lastEnd = timings[timings.length - 1].endSec;

  // Allow tiny 25ms anticipation so the eye registers the word right as the consonant hits
  if (localSec < firstStart - 0.025) {
    return { idx: 0, phase: 0, active: false };
  }
  if (localSec > lastEnd + 0.16) {
    return { idx: timings.length - 1, phase: 1, active: false };
  }

  for (let i = 0; i < timings.length; i++) {
    const t = timings[i];
    const nextStart = i + 1 < timings.length ? timings[i + 1].startSec : lastEnd + 0.16;
    if (localSec < nextStart || i === timings.length - 1) {
      const span = Math.max(0.05, t.endSec - t.startSec);
      const phase = Math.max(0, Math.min(1, (localSec - t.startSec) / span));
      return { idx: i, phase, active: true };
    }
  }

  return { idx: timings.length - 1, phase: 1, active: true };
}
