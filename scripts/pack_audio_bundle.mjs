import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const SRC_INDEX_PATH = path.join(ROOT, 'AUDIO', 'METADATA', 'audio_bank_index.json');
const SRC_LICENSE_MD = path.join(ROOT, 'AUDIO', 'LICENSES', 'ASSET_LICENSE_MANIFEST.md');
const OUT_DIR = path.join(ROOT, 'public', 'AUDIO_PACK');
const OUT_BIN_PATH = path.join(OUT_DIR, 'audio_pack.bin');
const OUT_INDEX_PATH = path.join(OUT_DIR, 'audio_bank_index.json');
const OUT_LICENSE_MD = path.join(OUT_DIR, 'ASSET_LICENSE_MANIFEST.md');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omega-mp3-pack-'));

async function convertToMp3Buffer(srcPath, tmpPath) {
  await execFileAsync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    srcPath,
    '-vn',
    '-codec:a',
    'libmp3lame',
    '-b:a',
    '64k',
    '-ar',
    '44100',
    '-f',
    'mp3',
    tmpPath,
  ]);
  return fs.readFileSync(tmpPath);
}

async function run() {
  if (!fs.existsSync(SRC_INDEX_PATH)) {
    throw new Error(`Missing ${SRC_INDEX_PATH}`);
  }
  const index = JSON.parse(fs.readFileSync(SRC_INDEX_PATH, 'utf8'));
  const assets = Array.isArray(index.assets) ? index.assets : [];
  if (assets.length === 0) {
    throw new Error('audio_bank_index.json has 0 assets');
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const concurrency = Math.max(4, Math.min(12, os.cpus().length));
  const results = new Array(assets.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= assets.length) break;
      const asset = assets[idx];
      const rel = String(asset.oggUrl || '').replace(/^\//, '');
      const srcPath = path.join(ROOT, rel);
      if (!fs.existsSync(srcPath)) {
        throw new Error(`Missing audio source: ${srcPath}`);
      }
      const tmpMp3 = path.join(TMP_DIR, `${idx}_${asset.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.mp3`);
      const buf = await convertToMp3Buffer(srcPath, tmpMp3);
      try {
        fs.unlinkSync(tmpMp3);
      } catch {
        // ignore temp cleanup errors
      }
      results[idx] = buf;
    }
  }

  console.log(`[AudioPack] Converting ${assets.length} audio assets to MP3 with ${concurrency} workers...`);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const chunks = [];
  let offset = 0;
  const packedAssets = assets.map((asset, i) => {
    const buf = results[i];
    const length = buf.byteLength;
    const entry = {
      id: asset.id,
      name: asset.name,
      category: asset.category,
      subCategory: asset.subCategory,
      tags: asset.tags,
      oggUrl: asset.oggUrl,
      mp3Url: String(asset.oggUrl || '').replace(/\.ogg$/i, '.mp3'),
      packOffset: offset,
      packLength: length,
      durationSec: asset.durationSec,
      peakDb: asset.peakDb,
      rmsDb: asset.rmsDb,
      license: asset.license,
      priority: asset.priority,
    };
    chunks.push(buf);
    offset += length;
    return entry;
  });

  const packedBuffer = Buffer.concat(chunks);
  fs.writeFileSync(OUT_BIN_PATH, packedBuffer);

  const outIndex = {
    packUrl: '/AUDIO_PACK/audio_pack.bin',
    packFormat: 'mp3',
    packTotalBytes: packedBuffer.byteLength,
    summary: {
      ...(index.summary || {}),
      runtimeFormat: 'mp3-bundle',
      packedAssets: packedAssets.length,
    },
    assets: packedAssets,
  };
  fs.writeFileSync(OUT_INDEX_PATH, JSON.stringify(outIndex));

  if (fs.existsSync(SRC_LICENSE_MD)) {
    fs.copyFileSync(SRC_LICENSE_MD, OUT_LICENSE_MD);
  }

  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    // ignore
  }

  console.log(
    `[AudioPack] Packed ${packedAssets.length} MP3 assets -> ${OUT_BIN_PATH} (${(packedBuffer.byteLength / 1024 / 1024).toFixed(2)} MB)`,
  );
}

run().catch((err) => {
  console.error('[AudioPack] Failed:', err);
  process.exit(1);
});
