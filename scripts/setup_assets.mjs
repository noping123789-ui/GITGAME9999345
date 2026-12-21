import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const force = process.argv.includes('--force');
const full = process.argv.includes('--full');
const bundleDir = path.join(ROOT, 'assets_bundle');

function countFiles(dir, ext) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) total += countFiles(fullPath, ext);
    else if (!ext || entry.name.toLowerCase().endsWith(ext)) total += 1;
  }
  return total;
}

function extractArchive(filename, label) {
  const archivePath = path.join(bundleDir, filename);
  if (!fs.existsSync(archivePath)) {
    console.warn(`[setup:assets] Missing assets_bundle/${filename} — skipping ${label}.`);
    return false;
  }
  console.log(`[setup:assets] Extracting ${filename} (${label})...`);
  const res = spawnSync('tar', ['-xzf', archivePath, '-C', ROOT], {
    stdio: 'inherit',
    shell: false,
  });
  if (res.error || res.status !== 0) {
    console.error(`[setup:assets] Failed to extract ${filename}:`, res.error?.message || `exit ${res.status}`);
    process.exitCode = 1;
    return false;
  }
  return true;
}

// 1. Runtime AUDIO (.ogg + metadata + licenses + previews)
const audioIndex = path.join(ROOT, 'AUDIO', 'METADATA', 'audio_bank_index.json');
if (force || !fs.existsSync(audioIndex)) {
  if (extractArchive('audio_runtime.tar.gz', '523 .ogg + metadata + licenses')) {
    console.log(`[setup:assets] AUDIO ready (${countFiles(path.join(ROOT, 'AUDIO'), '.ogg')} .ogg files).`);
  }
} else {
  console.log(`[setup:assets] AUDIO ready (${countFiles(path.join(ROOT, 'AUDIO'), '.ogg')} .ogg files).`);
}

// 2. DIALOGUE/categories (16 JSON files / 21,500 lines)
const dialogueCategoriesDir = path.join(ROOT, 'DIALOGUE', 'categories');
const dialogueScript = path.join(ROOT, 'scripts', 'generate_dialogue_library.mjs');
if (force || countFiles(dialogueCategoriesDir, '.json') < 16) {
  const extracted = extractArchive('dialogue_categories.tar.gz', '16 JSON / 21,500 lines');
  if (!extracted && fs.existsSync(dialogueScript)) {
    console.log('[setup:assets] Fallback: generating DIALOGUE/categories via script...');
    const res = spawnSync(process.execPath, [dialogueScript], {
      cwd: ROOT,
      stdio: 'inherit',
      shell: false,
    });
    if (res.error || res.status !== 0) {
      console.error('[setup:assets] Failed to generate dialogue library:', res.error?.message || `exit ${res.status}`);
      process.exitCode = 1;
    }
  }
  console.log(`[setup:assets] DIALOGUE ready (${countFiles(dialogueCategoriesDir, '.json')} category JSON files).`);
} else {
  console.log(`[setup:assets] DIALOGUE ready (${countFiles(dialogueCategoriesDir, '.json')} category JSON files).`);
}

// 3. Cached TTS voice files (.tts_cache/)
const ttsCacheDir = path.join(ROOT, '.tts_cache');
if (force || countFiles(ttsCacheDir, '') < 10) {
  if (extractArchive('tts_cache.tar.gz', 'cached TTS voice files')) {
    console.log(`[setup:assets] TTS cache ready (${countFiles(ttsCacheDir, '')} files).`);
  }
} else {
  console.log(`[setup:assets] TTS cache ready (${countFiles(ttsCacheDir, '')} files).`);
}

// 4. Optional full backup (--full): all 387 WAV masters + screenshots
if (full) {
  const wavBassCount = countFiles(path.join(ROOT, 'AUDIO', 'BASS'), '.wav');
  const wavKickCount = countFiles(path.join(ROOT, 'AUDIO', 'KICK'), '.wav');
  const wavGenCount = countFiles(path.join(ROOT, 'AUDIO', 'GENERATED'), '.wav');
  const shotsDir = path.join(ROOT, 'public', 'assets', 'aistudio');

  if (force || wavBassCount < 150) extractArchive('audio_wav_bass.tar.gz', '150 BASS .wav masters');
  if (force || wavKickCount < 150) extractArchive('audio_wav_kick.tar.gz', '150 KICK .wav masters');
  if (force || wavGenCount < 87) extractArchive('audio_wav_generated.tar.gz', '87 GENERATED .wav masters');
  if (force || countFiles(shotsDir, '.png') < 1) extractArchive('aistudio_screenshots.tar.gz', 'chat screenshots');

  console.log(`[setup:assets] Full masters ready (${countFiles(path.join(ROOT, 'AUDIO'), '.wav')} .wav files).`);
}
