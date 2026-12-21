import React from 'react';
import {
  Factory,
  Gamepad2,
  Pause,
  Play,
  Square,
  Download,
  SlidersHorizontal,
  Mic,
  MicOff,
  Film,
  Maximize2,
  Clock,
} from 'lucide-react';
import type { StreamSlotInfo } from '../types/game';
import type {
  VideoContainerFormat,
  VideoExportConfig,
  VideoExportStatus,
  VideoFpsPreset,
  VideoResolutionPreset,
} from '../engine/VideoExportEngine';

const STREAM_COUNT_OPTIONS = [1, 2, 4, 6, 8, 10] as const;

const DURATION_OPTIONS = [
  { sec: 30, label: '30s (Shorts)' },
  { sec: 60, label: '60s (1 Phút)' },
  { sec: 180, label: '3 Phút' },
  { sec: 300, label: '5 Phút' },
  { sec: 600, label: '10 Phút' },
  { sec: 1800, label: '30 Phút' },
  { sec: 3600, label: '1 Giờ' },
];

const RESOLUTION_OPTIONS: Array<{ id: VideoResolutionPreset; label: string; tag: string }> = [
  { id: '8k', label: '8K Ultra', tag: '8K' },
  { id: '4k', label: '4K Sắc Nét', tag: '4K' },
  { id: '1440p', label: '2K QHD', tag: '2K' },
  { id: '1080p', label: '1080p HD', tag: 'FHD' },
  { id: '720p', label: '720p Nhanh', tag: 'HD' },
];

const FPS_OPTIONS: VideoFpsPreset[] = [30, 60, 120];

export function getFactoryGridDims(count: number): { cols: number; rows: number } {
  const c = Math.max(1, Math.min(10, count));
  const cols = c === 1 ? 1 : c <= 4 ? 2 : c <= 6 ? 3 : c <= 8 ? 4 : 5;
  const rows = c <= 2 ? 1 : 2;
  return { cols, rows };
}

interface VideoFactoryShellProps {
  open: boolean;
  onExit: () => void;
  streamCount: number;
  onChangeStreamCount: (count: number) => void;
  streamSlots: StreamSlotInfo[];
  paused: boolean;
  onTogglePause: () => void;
  recording: boolean;
  videoConfig: VideoExportConfig;
  onUpdateVideoConfig: (patch: Partial<VideoExportConfig>) => void;
  videoProgress: VideoExportStatus | null;
  exportedCount: number;
  onStartBatchExport: (count: number) => void;
  onStopExport: () => void;
  onOpenStudio: () => void;
  commentatorEnabled: boolean;
  onToggleCommentator: () => void;
  fpsLive: number;
  onZoomFighter: (fighterId: string) => void;
}

export const VideoFactoryShell: React.FC<VideoFactoryShellProps> = ({
  open,
  onExit,
  streamCount,
  onChangeStreamCount,
  streamSlots,
  paused,
  onTogglePause,
  recording,
  videoConfig,
  onUpdateVideoConfig,
  videoProgress,
  exportedCount,
  onStartBatchExport,
  onStopExport,
  onOpenStudio,
  commentatorEnabled,
  onToggleCommentator,
  fpsLive,
  onZoomFighter,
}) => {
  if (!open) return null;

  const { cols, rows } = getFactoryGridDims(streamCount);
  const gridColsClass =
    cols === 1
      ? 'grid-cols-1'
      : cols === 2
        ? 'grid-cols-2'
        : cols === 3
          ? 'grid-cols-3'
          : cols === 4
            ? 'grid-cols-4'
            : 'grid-cols-5';
  const gridRowsClass = rows === 1 ? 'grid-rows-1' : 'grid-rows-2';

  const visibleSlots = streamSlots.slice(0, streamCount);
  const isOfflineRendering = recording && videoProgress?.modeUsed === 'offline_webcodecs';

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col font-sans text-slate-100 select-none">
      {/* Top Command Bar (modeled after Racing Video Factory shell) */}
      <header className="pointer-events-auto h-[68px] shrink-0 bg-[#080d18]/95 border-b border-cyan-500/25 px-3 flex items-center justify-between gap-2 backdrop-blur-md">
        {/* Left: Brand & Mode Switcher */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex flex-col leading-tight pr-1">
            <span className="text-[11px] font-black tracking-wide text-amber-300 uppercase">
              OMEGA ARENA
            </span>
            <span className="text-[10px] font-bold text-cyan-300 uppercase">
              Video Factory
            </span>
          </div>

          <div className="flex items-center bg-[#0f172a] border border-slate-700/80 rounded-lg p-0.5">
            <button
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-bold text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Gamepad2 className="w-3.5 h-3.5" /> Chế Độ Chơi
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-black bg-emerald-500 text-slate-950 shadow-sm"
            >
              <Factory className="w-3.5 h-3.5" /> Nhà Máy ({streamCount})
            </button>
          </div>
        </div>

        {/* Center: Primary Actions */}
        <div className="flex items-center gap-1.5 flex-wrap justify-center">
          <button
            onClick={onTogglePause}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-bold transition-colors ${
              paused
                ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200 hover:bg-emerald-600/40'
                : 'bg-amber-500/15 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
            }`}
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? 'TIẾP TỤC' : 'TẠM DỪNG'}
          </button>

          {recording && (
            <button
              onClick={onStopExport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-colors"
            >
              <Square className="w-3 h-3 fill-current" /> DỪNG XUẤT
            </button>
          )}

          <button
            disabled={recording}
            onClick={() => onStartBatchExport(streamCount)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gradient-to-r from-sky-500 to-cyan-400 hover:from-sky-400 hover:to-cyan-300 disabled:opacity-55 text-slate-950 text-[11px] font-black shadow transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            {isOfflineRendering
              ? `ĐANG XUẤT ${videoProgress.progressPct}%`
              : `XUẤT ${streamCount} VIDEO (${videoConfig.container.toUpperCase()})`}
          </button>

          <div className="inline-flex items-center gap-1 bg-[#0f172a] border border-slate-700/80 rounded-md px-2 py-1">
            <Clock className="w-3 h-3 text-cyan-300" />
            <select
              value={videoConfig.clipDurationSec}
              onChange={(e) => onUpdateVideoConfig({ clipDurationSec: Number(e.target.value) })}
              disabled={recording}
              className="bg-transparent text-[11px] font-bold text-slate-100 outline-none cursor-pointer"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.sec} value={opt.sec} className="bg-slate-900 text-slate-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={onToggleCommentator}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-bold transition-colors ${
              commentatorEnabled
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {commentatorEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            BLV: {commentatorEnabled ? 'BẬT' : 'TẮT'}
          </button>

          <button
            onClick={onOpenStudio}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#111c32] hover:bg-[#192846] border border-slate-700 text-[11px] font-bold text-slate-200"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300" /> Cài Đặt
          </button>
        </div>

        {/* Right: Quick Live Status */}
        <div className="hidden lg:flex items-center gap-2 shrink-0 text-[11px]">
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0f172a] border border-slate-700/80 font-mono-tabular">
            <Film className="w-3 h-3 text-emerald-300" /> Đã xuất: <b className="text-emerald-300">{exportedCount}</b>
          </span>
          <span className="px-2 py-1 rounded bg-[#0f172a] border border-slate-700/80 font-mono-tabular text-sky-300 font-bold">
            FPS {Math.round(fpsLive)}
          </span>
        </div>
      </header>

      {/* Main Body: Left Config Sidebar + Right Multi-Stream Grid */}
      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar (276px) */}
        <aside className="pointer-events-auto w-[276px] shrink-0 bg-[#070d19]/96 border-r border-cyan-500/20 p-3 flex flex-col gap-3 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div>
              <div className="text-[11px] font-black tracking-wide text-slate-100 uppercase">
                Bảng Điều Khiển Cấu Hình
              </div>
              <div className="text-[10px] text-slate-400">
                1 WebGLRenderer · Scissor Test
              </div>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                recording
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : 'bg-sky-500/15 text-sky-300 border border-sky-400/30'
              }`}
            >
              {recording ? 'Đang xuất' : 'Sẵn sàng'}
            </span>
          </div>

          {/* Stream Count */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-300">Số Luồng Chạy Đồng Thời</span>
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-bold text-[10px]">
                {streamCount} Video
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {STREAM_COUNT_OPTIONS.map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => onChangeStreamCount(cnt)}
                  className={`py-1.5 rounded text-[11px] font-black transition-colors border ${
                    streamCount === cnt
                      ? 'bg-sky-500 border-sky-300 text-slate-950 shadow'
                      : 'bg-[#0f172a] border-slate-700/80 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {cnt}x
                </button>
              ))}
            </div>
            <p className="text-[10px] text-amber-300/90 leading-snug">
              Dùng chung 1 canvas duy nhất, tự giãn lưới {cols}×{rows} không lag GPU.
            </p>
          </div>

          {/* Resolution */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-300">Độ Phân Giải Xuất</div>
            <div className="grid grid-cols-2 gap-1.5">
              {RESOLUTION_OPTIONS.map((res) => (
                <button
                  key={res.id}
                  disabled={recording}
                  onClick={() => onUpdateVideoConfig({ resolution: res.id })}
                  className={`px-2 py-1.5 rounded-md border text-left flex items-center justify-between transition-colors ${
                    videoConfig.resolution === res.id
                      ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                      : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800/80'
                  }`}
                >
                  <span className="text-[11px] font-bold">{res.label}</span>
                  <span className="text-[9px] font-black px-1 rounded bg-slate-900/80 text-cyan-300">
                    {res.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* FPS */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-300">Tốc Độ Khung Hình Video</div>
            <div className="grid grid-cols-3 gap-1.5">
              {FPS_OPTIONS.map((f) => (
                <button
                  key={f}
                  disabled={recording}
                  onClick={() => onUpdateVideoConfig({ fps: f })}
                  className={`py-1.5 rounded-md border text-[11px] font-black transition-colors ${
                    videoConfig.fps === f
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800/80'
                  }`}
                >
                  {f} FPS
                </button>
              ))}
            </div>
          </div>

          {/* Container */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-300">Định Dạng Tệp Video</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['mp4', 'webm'] as VideoContainerFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  disabled={recording}
                  onClick={() => onUpdateVideoConfig({ container: fmt })}
                  className={`py-1.5 px-2 rounded-md border text-center transition-colors ${
                    videoConfig.container === fmt
                      ? 'bg-sky-500/25 border-sky-400 text-white'
                      : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800/80'
                  }`}
                >
                  <div className="text-[11px] font-black uppercase">.{fmt}</div>
                  <div className="text-[9px] text-slate-400">
                    {fmt === 'mp4' ? 'H.264 / AAC' : 'VP9 / Opus'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Batch Progress Card inside sidebar when exporting */}
          {isOfflineRendering && videoProgress && (
            <div className="mt-auto rounded-lg border border-cyan-500/40 bg-[#0b1830] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-black text-cyan-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {videoProgress.batchTotal && videoProgress.batchTotal > 1
                    ? `Clip ${videoProgress.batchIndex}/${videoProgress.batchTotal}`
                    : 'Đang kết xuất Offline'}
                </span>
                <span className="font-mono-tabular font-black text-white">
                  {videoProgress.progressPct}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-150"
                  style={{ width: `${Math.max(2, Math.min(100, videoProgress.progressPct))}%` }}
                />
              </div>
              <div className="text-[10px] text-slate-300 leading-snug break-words">{videoProgress.phaseLabel}</div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
                <span>
                  {videoProgress.framesEncoded}/{videoProgress.totalFrames} fr
                </span>
                <span className="text-emerald-300">
                  {videoProgress.renderFps ? `${videoProgress.renderFps} fps` : '...'}
                </span>
                <span>{videoProgress.estimatedSizeMb.toFixed(1)} MB</span>
              </div>
            </div>
          )}

          {!isOfflineRendering && (
            <div className="mt-auto rounded-lg border border-slate-800 bg-[#0c1425] p-2.5 text-[10px] text-slate-400 leading-relaxed">
              Âm thanh xuất nối tiếp từng cửa sổ 60s chuẩn đồng bộ, hỗ trợ xuất video 5 phút đến 1 tiếng không mất tiếng.
            </div>
          )}
        </aside>

        {/* Right Area: Transparent Grid Overlay directly above the single WebGL canvas */}
        <div className="flex-1 relative min-w-0">
          <div className={`w-full h-full grid ${gridColsClass} ${gridRowsClass}`}>
            {visibleSlots.map((slot) => (
              <div
                key={`${slot.index}-${slot.fighterId}`}
                className="relative border border-cyan-400/35 flex flex-col justify-between p-1.5"
              >
                {/* Tile Top Header */}
                <div className="flex items-start justify-between gap-1">
                  <div className="bg-[#070d19]/85 border border-cyan-500/40 rounded px-1.5 py-0.5 max-w-[78%]">
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-black text-amber-300">
                        LUỒNG #{String(slot.index).padStart(2, '0')}
                      </span>
                      <span
                        className={`text-[8px] font-bold px-1 rounded ${
                          slot.team === 'teamA'
                            ? 'bg-sky-500/30 text-sky-200'
                            : 'bg-rose-500/30 text-rose-200'
                        }`}
                      >
                        {slot.hpPct}%
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-white truncate leading-tight">
                      {slot.name}
                    </div>
                  </div>

                  <button
                    onClick={() => onZoomFighter(slot.fighterId)}
                    className="pointer-events-auto p-1 rounded bg-[#0c1425]/90 hover:bg-sky-500 hover:text-slate-950 border border-cyan-500/40 text-cyan-200 transition-colors"
                    title="Phóng to nhân vật này"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>

                {/* Tile Bottom Footer */}
                <div className="flex items-center justify-between gap-1.5 bg-[#070d19]/85 border border-slate-700/70 rounded px-1.5 py-0.5">
                  <div className="w-14 h-1.5 rounded-sm bg-slate-800 overflow-hidden shrink-0">
                    <div
                      className={`h-full ${slot.team === 'teamA' ? 'bg-sky-400' : 'bg-rose-500'}`}
                      style={{ width: `${slot.hpPct}%` }}
                    />
                  </div>
                  <span className="text-[9px] text-slate-200 truncate">
                    {slot.activeSkill || slot.charClass}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Status Strip */}
      <footer className="pointer-events-auto h-8 shrink-0 bg-[#080d18]/95 border-t border-cyan-500/20 px-3 flex items-center justify-between text-[10px] text-slate-300">
        <div className="flex items-center gap-3 truncate">
          <span>
            Trạng thái:{' '}
            <b className={recording ? 'text-emerald-300' : paused ? 'text-amber-300' : 'text-sky-300'}>
              {recording ? 'SẢN XUẤT HÀNG LOẠT' : paused ? 'TẠM DỪNG' : 'ĐANG CHẠY ĐA LUỒNG'}
            </b>
          </span>
          <span className="hidden sm:inline">Chu kỳ cắt: {videoConfig.clipDurationSec}s / clip</span>
          <span className="hidden md:inline">
            Mã hóa: WebCodecs ({videoConfig.container.toUpperCase()}) · Khóa xuất tuần tự
          </span>
        </div>
        <div className="font-mono-tabular shrink-0">
          {streamCount} luồng ({cols}×{rows}) · Đã xuất: <b className="text-emerald-300">{exportedCount}</b>
        </div>
      </footer>
    </div>
  );
};
