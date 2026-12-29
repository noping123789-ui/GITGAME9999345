import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Boxes,
  CheckCircle2,
  Flame,
  Gauge,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import {
  autoAssignAllPresetsToSkills,
  clearAllSkillEteruOverrides,
  ETERU_ELEMENT_HEX_PALETTES,
  getAllEteruReactions,
  getEteruLiveMode,
  getEteruVfxMode,
  instantiateEteruAttack,
  instantiateEteruBlock,
  instantiateEteruMiniOrPreset,
  instantiateEteruReaction,
  loadAllEteruAttacks,
  loadAllEteruBlockParts,
  loadAllEteruBlocks,
  loadAllEteruMinis,
  loadAllEteruPresets,
  setEteruLiveMode,
  setEteruVfxMode,
  setSkillEteruOverride,
  type EteruAttackItem,
  type EteruBlockItem,
  type EteruBlockPartItem,
  type EteruHandle,
  type EteruLiveMode,
  type EteruMiniItem,
  type EteruPresetItem,
  type EteruReactionItem,
  type EteruVfxMode,
} from '../engine/EteruWarehouse';
import { ELEMENT_PALETTE, type SkillArchetypeVfxPattern, type SkillElement } from '../engine/SkillCore';

export type WarehouseTab = 'presets' | 'minis' | 'blocks' | 'parts' | 'attacks' | 'reactions';

export interface EteruSpawnPayload {
  kind: 'preset' | 'mini' | 'block' | 'part' | 'attack' | 'reaction';
  id: string;
  presetId?: number;
  blockId?: string;
  partKey?: string;
  partKeys?: string[];
  element: SkillElement;
  scale?: number;
  useElementTint?: boolean;
}

export interface WarehouseSkillRef {
  skillId: string;
  element: SkillElement;
  pattern: SkillArchetypeVfxPattern;
}

interface EteruVfxWarehouseModalProps {
  open: boolean;
  onClose: () => void;
  selectedSkillId?: string;
  selectedSkillName?: string;
  defaultElement?: SkillElement;
  allSkillsForBatch?: ReadonlyArray<WarehouseSkillRef>;
  onSpawnInArena?: (payload: EteruSpawnPayload) => void;
  onBoundChange?: () => void;
}

const ALL_ELEMENTS = Object.keys(ELEMENT_PALETTE) as SkillElement[];
const PAGE_SIZE = 48;

export function EteruVfxWarehouseModal({
  open,
  onClose,
  selectedSkillId,
  selectedSkillName,
  defaultElement = 'cosmic',
  allSkillsForBatch,
  onSpawnInArena,
  onBoundChange,
}: EteruVfxWarehouseModalProps) {
  const [tab, setTab] = useState<WarehouseTab>('presets');
  const [query, setQuery] = useState('');
  const [packFilter, setPackFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [element, setElement] = useState<SkillElement>(defaultElement);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [useElementTint, setUseElementTint] = useState(false);
  const [liveMode, setLiveMode] = useState<EteruLiveMode>(() => getEteruLiveMode());
  const [vfxMode, setVfxMode] = useState<EteruVfxMode>(() => getEteruVfxMode());

  const [presets, setPresets] = useState<EteruPresetItem[]>([]);
  const [presetPacks, setPresetPacks] = useState<Array<{ key: string; count: number }>>([]);
  const [presetCats, setPresetCats] = useState<Array<{ name: string; count: number }>>([]);
  const [minis, setMinis] = useState<EteruMiniItem[]>([]);
  const [blocks, setBlocks] = useState<EteruBlockItem[]>([]);
  const [attacks, setAttacks] = useState<EteruAttackItem[]>([]);
  const [parts, setParts] = useState<EteruBlockPartItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [partsLoading, setPartsLoading] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);

  const reactions = useMemo(() => getAllEteruReactions(), []);

  const [selectedId, setSelectedId] = useState<string>('4767');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [replayNonce, setReplayNonce] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeHandleRef = useRef<EteruHandle | null>(null);
  const simTimeRef = useRef(0);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const orbitRef = useRef({ yaw: 0.45, pitch: 0.28, dist: 7.5, dragging: false, lx: 0, ly: 0 });

  playingRef.current = playing;
  speedRef.current = speed;

  // Sync active mode switches whenever modal opens
  useEffect(() => {
    if (!open) return;
    setVfxMode(getEteruVfxMode());
    setLiveMode(getEteruLiveMode());
  }, [open]);

  // Lazily load all 5,064 presets, 561 minis, 59 blocks, and 39 attacks ONLY when modal opens
  useEffect(() => {
    if (!open || (presets.length > 0 && blocks.length > 0 && minis.length > 0 && attacks.length > 0)) return;
    let cancelled = false;
    setCatalogLoading(true);
    void Promise.all([
      loadAllEteruPresets(),
      loadAllEteruBlocks(),
      loadAllEteruMinis(),
      loadAllEteruAttacks(),
    ])
      .then(([pData, b, m, a]) => {
        if (cancelled) return;
        setPresets(pData.presets);
        setPresetPacks(pData.packs);
        setPresetCats(pData.categories);
        setBlocks(b);
        setMinis(m);
        setAttacks(a);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, presets.length, blocks.length, minis.length, attacks.length]);

  // Scan all 200 block parts ONLY when the user clicks the Parts tab
  useEffect(() => {
    if (!open || tab !== 'parts' || parts.length > 0 || partsLoading) return;
    setPartsLoading(true);
    void loadAllEteruBlockParts()
      .then((list) => setParts(list))
      .finally(() => setPartsLoading(false));
  }, [open, tab, parts.length, partsLoading]);

  useEffect(() => {
    setPage(0);
  }, [tab, query, packFilter, catFilter]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (tab === 'presets') {
      return presets.filter((p) => {
        if (packFilter !== 'all' && p.pack !== packFilter) return false;
        if (catFilter !== 'all' && p.category !== catFilter) return false;
        if (!q) return true;
        return (
          p.short.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.pack.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.kind.toLowerCase().includes(q) ||
          String(p.id).includes(q)
        );
      });
    }
    if (tab === 'minis') {
      return minis.filter(
        (m) =>
          !q ||
          m.label.toLowerCase().includes(q) ||
          m.presetName.toLowerCase().includes(q) ||
          m.pack.toLowerCase().includes(q) ||
          String(m.presetId).includes(q),
      );
    }
    if (tab === 'blocks') {
      return blocks.filter(
        (b) =>
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          b.type.toLowerCase().includes(q) ||
          b.role.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q),
      );
    }
    if (tab === 'parts') {
      return parts.filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.blockName.toLowerCase().includes(q) ||
          p.blockId.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q),
      );
    }
    if (tab === 'attacks') {
      return attacks.filter(
        (a) =>
          !q ||
          a.title.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.family.toLowerCase().includes(q) ||
          a.school.toLowerCase().includes(q) ||
          a.tags.join(' ').toLowerCase().includes(q),
      );
    }
    return reactions.filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.titleVi.toLowerCase().includes(q) ||
        r.trigger.toLowerCase().includes(q) ||
        r.key.toLowerCase().includes(q),
    );
  }, [tab, query, packFilter, catFilter, presets, minis, blocks, parts, attacks, reactions]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filteredItems.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredItems, safePage],
  );

  // Auto-select valid entry when changing tabs
  useEffect(() => {
    if (!open) return;
    if (tab === 'presets' && presets.length && !presets.some((p) => String(p.id) === selectedId)) {
      const heroPreset = presets.find((p) => p.id === 4767) ?? presets[0];
      setSelectedId(String(heroPreset.id));
    } else if (tab === 'minis' && minis.length && !minis.some((m) => m.id === selectedId)) {
      setSelectedId(minis[0].id);
    } else if (tab === 'blocks' && blocks.length && !blocks.some((b) => b.id === selectedId)) {
      setSelectedId(blocks[0].id);
    } else if (tab === 'parts' && parts.length && !parts.some((p) => p.id === selectedId)) {
      setSelectedId(parts[0].id);
    } else if (tab === 'attacks' && attacks.length && !attacks.some((a) => a.id === selectedId)) {
      setSelectedId(attacks[0].id);
    } else if (tab === 'reactions' && !reactions.some((r) => r.key === selectedId)) {
      setSelectedId(reactions[0].key);
    }
  }, [open, tab, presets, minis, blocks, parts, attacks, reactions, selectedId]);

  const selectedEntry = useMemo(() => {
    if (tab === 'presets') return presets.find((p) => String(p.id) === selectedId) ?? presets[0];
    if (tab === 'minis') return minis.find((m) => m.id === selectedId) ?? minis[0];
    if (tab === 'blocks') return blocks.find((b) => b.id === selectedId) ?? blocks[0];
    if (tab === 'parts') return parts.find((p) => p.id === selectedId) ?? parts[0];
    if (tab === 'attacks') return attacks.find((a) => a.id === selectedId) ?? attacks[0];
    return reactions.find((r) => r.key === selectedId) ?? reactions[0];
  }, [tab, selectedId, presets, minis, blocks, parts, attacks, reactions]);

  // Dedicated lightweight 3D preview renderer (DPR capped at 1 for smooth FPS)
  const sceneRef = useRef<THREE.Scene | null>(null);
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d16');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 140);
    const ambient = new THREE.AmbientLight('#8fb4ff', 0.55);
    const keyLight = new THREE.DirectionalLight('#fff4e0', 1.4);
    keyLight.position.set(6, 11, 8);
    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.8);
    rimLight.position.set(-7, 5, -6);
    const grid = new THREE.GridHelper(22, 22, '#283654', '#162033');
    grid.position.y = -0.02;
    scene.add(ambient, keyLight, rimLight, grid);

    let rafId = 0;
    let last = performance.now();

    const resize = () => {
      const w = canvas.clientWidth || 420;
      const h = canvas.clientHeight || 260;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const orb = orbitRef.current;
      if (!orb.dragging && playingRef.current) {
        orb.yaw += dt * 0.16;
      }
      camera.position.set(
        Math.sin(orb.yaw) * Math.cos(orb.pitch) * orb.dist,
        Math.sin(orb.pitch) * orb.dist + 1.1,
        Math.cos(orb.yaw) * Math.cos(orb.pitch) * orb.dist,
      );
      camera.lookAt(0, 1.0, 0);

      const handle = activeHandleRef.current;
      if (handle) {
        if (playingRef.current) {
          const dur = Math.max(0.5, handle.duration || 2.8);
          simTimeRef.current = (simTimeRef.current + dt * speedRef.current) % dur;
        }
        try {
          handle.update(simTimeRef.current, dt);
        } catch {
          // ignore transient shader tick issue
        }
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (activeHandleRef.current) {
        scene.remove(activeHandleRef.current.group);
        activeHandleRef.current.dispose();
        activeHandleRef.current = null;
      }
      sceneRef.current = null;
      renderer.dispose();
    };
  }, [open]);

  // Instantiate selected item into 3D preview
  useEffect(() => {
    if (!open || !selectedEntry || !sceneRef.current) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    simTimeRef.current = 0;

    const scene = sceneRef.current;
    if (activeHandleRef.current) {
      scene.remove(activeHandleRef.current.group);
      activeHandleRef.current.dispose();
      activeHandleRef.current = null;
    }

    const palette = useElementTint ? ETERU_ELEMENT_HEX_PALETTES[element] : undefined;

    const load = async () => {
      if (tab === 'presets') {
        const p = selectedEntry as EteruPresetItem;
        orbitRef.current.dist = 8.0;
        return instantiateEteruMiniOrPreset(p.id, {
          palette,
          duration: p.duration,
          seed: p.seed,
          lod: 0,
          refId: String(p.id),
        });
      }
      if (tab === 'blocks') {
        const b = selectedEntry as EteruBlockItem;
        orbitRef.current.dist = 7.2;
        return instantiateEteruBlock(b.id, { palette, duration: b.duration });
      }
      if (tab === 'parts') {
        const p = selectedEntry as EteruBlockPartItem;
        orbitRef.current.dist = 6.8;
        return instantiateEteruBlock(p.blockId, {
          palette,
          duration: p.duration,
          partKey: p.partKey,
          partKeys: p.partKeys,
        });
      }
      if (tab === 'minis') {
        const m = selectedEntry as EteruMiniItem;
        orbitRef.current.dist = 7.5;
        return instantiateEteruMiniOrPreset(m.presetId, {
          miniParams: m.params,
          palette,
          duration: m.duration,
          refId: m.id,
        });
      }
      if (tab === 'attacks') {
        const a = selectedEntry as EteruAttackItem;
        orbitRef.current.dist = 15.5;
        return instantiateEteruAttack(a.id, { palette, compact: true });
      }
      const r = selectedEntry as EteruReactionItem;
      orbitRef.current.dist = 15.5;
      return instantiateEteruReaction(r.key, { palette, compact: true });
    };

    void load()
      .then((handle) => {
        if (cancelled) {
          handle?.dispose();
          return;
        }
        if (!handle) {
          setPreviewError('Không thể dựng hiệu ứng này trong ngữ cảnh WebGL hiện tại.');
          return;
        }
        activeHandleRef.current = handle;
        scene.add(handle.group);
        try {
          handle.update(0.35, 0.016);
          simTimeRef.current = 0.35;
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(String(err?.message ?? err));
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tab, selectedEntry, useElementTint, element, replayNonce]);

  if (!open) return null;

  const flashMsg = (text: string) => {
    setStatusMsg(text);
    setTimeout(() => setStatusMsg(null), 3200);
  };

  const switchVfxMode = (next: EteruVfxMode) => {
    setVfxMode(next);
    setEteruVfxMode(next);
    onBoundChange?.();
    flashMsg(
      next === 'eteru_replace'
        ? 'Đã bật chế độ Eteru Thay Thế: thay thế toàn bộ hiệu ứng kỹ năng cũ bằng Eteru!'
        : next === 'eteru_hybrid'
          ? 'Đã bật chế độ Kết Hợp: chạy song song Eteru + hiệu ứng gốc!'
          : 'Đã bật chế độ Cổ Điển: chỉ dùng hiệu ứng kỹ năng cũ (tắt Eteru).',
    );
  };

  const toggleLiveMode = (next: EteruLiveMode) => {
    setLiveMode(next);
    setEteruLiveMode(next);
    flashMsg(
      next === 'hero_live'
        ? 'Đã bật Eteru gốc cho Tướng chính (giới hạn 2 hiệu ứng/lần để giữ FPS mượt)!'
        : 'Đã chuyển về Siêu mượt (chạy 100% pool shader GPU đã biên dịch sẵn)!',
    );
  };

  const handleApplyAll = async () => {
    if (!allSkillsForBatch?.length || applyingAll) return;
    setApplyingAll(true);
    try {
      const count = await autoAssignAllPresetsToSkills(allSkillsForBatch);
      if (vfxMode === 'classic') {
        setVfxMode('eteru_replace');
        setEteruVfxMode('eteru_replace');
      }
      setLiveMode('hero_live');
      setEteruLiveMode('hero_live');
      onBoundChange?.();
      flashMsg(`Đã gán tự động ${presets.length || 5064} hiệu ứng Eteru tương ứng cho toàn bộ ${count} kỹ năng!`);
    } finally {
      setApplyingAll(false);
    }
  };

  const handleResetOverrides = () => {
    clearAllSkillEteruOverrides();
    setVfxMode('eteru_replace');
    setEteruVfxMode('eteru_replace');
    setLiveMode('fast');
    setEteruLiveMode('fast');
    onBoundChange?.();
    flashMsg('Đã khôi phục mặc định: Eteru Thay Thế + Siêu mượt (Pool GPU).');
  };

  const handleSpawnLive = () => {
    if (!selectedEntry || !onSpawnInArena) return;
    if (tab === 'presets') {
      const p = selectedEntry as EteruPresetItem;
      onSpawnInArena({
        kind: 'preset',
        id: String(p.id),
        presetId: p.id,
        element,
        scale: 1.15,
        useElementTint,
      });
      flashMsg(`Đã kích hoạt #${p.id} "${p.short}" trên tướng!`);
    } else if (tab === 'blocks') {
      const b = selectedEntry as EteruBlockItem;
      onSpawnInArena({ kind: 'block', id: b.id, element, scale: 1.25 });
      flashMsg(`Đã kích hoạt khối "${b.name}" trên tướng!`);
    } else if (tab === 'parts') {
      const p = selectedEntry as EteruBlockPartItem;
      onSpawnInArena({
        kind: 'part',
        id: p.id,
        blockId: p.blockId,
        partKey: p.partKey,
        partKeys: p.partKeys,
        element,
        scale: 1.25,
      });
      flashMsg(`Đã kích hoạt phần khối "${p.name}" trên tướng!`);
    } else if (tab === 'minis') {
      const m = selectedEntry as EteruMiniItem;
      onSpawnInArena({ kind: 'mini', id: m.id, element, scale: 1.15 });
      flashMsg(`Đã kích hoạt mini "${m.label}" trên tướng!`);
    } else if (tab === 'attacks') {
      const a = selectedEntry as EteruAttackItem;
      onSpawnInArena({ kind: 'attack', id: a.id, element, scale: 0.9 });
      flashMsg(`Đã kích hoạt đòn đánh "${a.title}" trên đấu trường!`);
    } else {
      const r = selectedEntry as EteruReactionItem;
      onSpawnInArena({ kind: 'reaction', id: r.key, element, scale: 0.9 });
      flashMsg(`Đã kích hoạt phản ứng "${r.titleVi}" trên đấu trường!`);
    }
  };

  const handleBindToSkill = () => {
    if (!selectedEntry || !selectedSkillId) return;
    if (tab === 'presets') {
      const p = selectedEntry as EteruPresetItem;
      setSkillEteruOverride(selectedSkillId, {
        presetId: p.id,
        presetLabel: `${p.short} (${p.pack})`,
        overrideLabel: p.short,
      });
      flashMsg(`Đã gán #${p.id} "${p.short}" cho ${selectedSkillName || selectedSkillId}!`);
    } else if (tab === 'blocks') {
      const b = selectedEntry as EteruBlockItem;
      setSkillEteruOverride(selectedSkillId, { blockId: b.id, presetId: undefined, overrideLabel: b.name });
      flashMsg(`Đã gán khối "${b.name}" cho ${selectedSkillName || selectedSkillId}!`);
    } else if (tab === 'minis') {
      const m = selectedEntry as EteruMiniItem;
      setSkillEteruOverride(selectedSkillId, {
        miniId: m.id,
        presetId: m.presetId,
        presetLabel: `${m.label} (${m.pack})`,
        overrideLabel: m.label,
      });
      flashMsg(`Đã gán mini "${m.label}" cho ${selectedSkillName || selectedSkillId}!`);
    } else if (tab === 'attacks') {
      const a = selectedEntry as EteruAttackItem;
      setSkillEteruOverride(selectedSkillId, { attackId: a.id, overrideLabel: a.title });
      flashMsg(`Đã gán đòn "${a.title}" cho ${selectedSkillName || selectedSkillId}!`);
    } else if (tab === 'reactions') {
      const r = selectedEntry as EteruReactionItem;
      setSkillEteruOverride(selectedSkillId, { reactionKey: r.key, overrideLabel: r.titleVi });
      flashMsg(`Đã gán phản ứng "${r.titleVi}" cho ${selectedSkillName || selectedSkillId}!`);
    }
    onBoundChange?.();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-3">
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-cyan-500/35 bg-[#0a0f1c] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0d1426] px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-lg">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-white">
                Kho VFX Eteru-ThreeJS-VFX Đầy Đủ
              </h2>
              <p className="text-[11px] text-cyan-200/80">
                {catalogLoading
                  ? 'Đang tải danh mục VFX Eteru...'
                  : `${presets.length || 5064} hiệu ứng (${presetPacks.length || 49} pack · ${presetCats.length || 70} loại) · ${minis.length || 561} minis · ${blocks.length || 59} khối · ${parts.length || 200} phần · ${attacks.length || 39} đòn · ${reactions.length} phản ứng`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 3-mode VFX selector */}
            <div
              className="flex items-center rounded-lg border border-amber-400/35 bg-black/45 p-0.5 text-[10px] font-semibold"
              role="group"
              aria-label="Chế độ hiệu ứng kỹ năng"
            >
              {(
                [
                  { id: 'eteru_replace', label: 'Eteru Thay Thế' },
                  { id: 'eteru_hybrid', label: 'Kết Hợp' },
                  { id: 'classic', label: 'Cổ Điển' },
                ] as const
              ).map((opt) => {
                const active = vfxMode === opt.id;
                const activeCls =
                  opt.id === 'eteru_replace'
                    ? 'border border-amber-400/60 bg-amber-500/25 text-amber-100'
                    : opt.id === 'eteru_hybrid'
                      ? 'border border-cyan-400/60 bg-cyan-500/25 text-cyan-100'
                      : 'border border-slate-400/50 bg-slate-500/30 text-white';
                return (
                  <button
                    key={opt.id}
                    onClick={() => switchVfxMode(opt.id)}
                    className={`rounded-md px-2 py-1 transition ${
                      active ? activeCls : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Performance mode switch */}
            <div className="flex items-center rounded-lg border border-white/15 bg-black/40 p-0.5 text-[10px] font-semibold">
              <button
                onClick={() => toggleLiveMode('fast')}
                className={`flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  liveMode === 'fast'
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Gauge className="h-3 w-3" />
                Siêu mượt
              </button>
              <button
                onClick={() => toggleLiveMode('hero_live')}
                className={`flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  liveMode === 'hero_live'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Eteru gốc (Tướng)
              </button>
            </div>

            {allSkillsForBatch && allSkillsForBatch.length > 0 && (
              <button
                disabled={applyingAll || catalogLoading}
                onClick={() => void handleApplyAll()}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {applyingAll ? 'Đang gán...' : `Áp dụng cho ${allSkillsForBatch.length} kỹ năng`}
              </button>
            )}

            <button
              onClick={handleResetOverrides}
              className="rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[10px] text-slate-300 hover:bg-white/15"
              title="Khôi phục mặc định"
            >
              Mặc định
            </button>

            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              aria-label="Đóng Kho VFX"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Strip + Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b1120] px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'presets', label: `${presets.length || 5064} Hiệu ứng`, icon: Wand2 },
                { id: 'minis', label: `${minis.length || 561} Minis`, icon: Sparkles },
                { id: 'blocks', label: `${blocks.length || 59} Khối`, icon: Boxes },
                {
                  id: 'parts',
                  label: partsLoading ? 'Đang quét 200...' : `${parts.length || 200} Phần khối`,
                  icon: Layers,
                },
                { id: 'attacks', label: `${attacks.length || 39} Đòn đánh`, icon: Swords },
                { id: 'reactions', label: `${reactions.length} Phản ứng`, icon: Waves },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {tab === 'presets' && (
              <>
                <select
                  value={packFilter}
                  onChange={(e) => setPackFilter(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-[11px] text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="all">Tất cả {presetPacks.length || 49} pack</option>
                  {presetPacks.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.key} ({p.count})
                    </option>
                  ))}
                </select>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="max-w-[170px] rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-[11px] text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="all">Tất cả {presetCats.length || 70} loại</option>
                  {presetCats.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              </>
            )}
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên, #ID, pack..."
                className="w-full rounded-lg border border-white/15 bg-black/40 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Split Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left Grid */}
          <div className="flex min-h-0 flex-col border-r border-white/10 lg:col-span-7">
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {catalogLoading && filteredItems.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-cyan-200/80">
                  Đang tải toàn bộ 5.064 hiệu ứng từ kho Eteru-ThreeJS-VFX...
                </div>
              ) : tab === 'parts' && partsLoading && parts.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-cyan-200/80">
                  Đang quét 200 phần khối từ 59 khối VFX gốc...
                </div>
              ) : pageItems.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Không tìm thấy hiệu ứng phù hợp.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {pageItems.map((item: any) => {
                    const key =
                      tab === 'presets'
                        ? String(item.id)
                        : tab === 'reactions'
                          ? item.key
                          : item.id;
                    const isSelected = key === selectedId;
                    const title =
                      tab === 'presets'
                        ? `#${item.id} · ${item.short}`
                        : tab === 'minis'
                          ? item.label
                          : tab === 'blocks' || tab === 'parts'
                            ? item.name
                            : tab === 'attacks'
                              ? item.title
                              : item.titleVi;
                    const subtitle =
                      tab === 'presets'
                        ? `${item.pack} · ${item.category}`
                        : tab === 'minis'
                          ? `#${item.presetId} · ${item.presetName} (${item.pack})`
                          : tab === 'blocks'
                            ? `${item.type} · ${item.role}`
                            : tab === 'parts'
                              ? `${item.blockName} · ${item.role}`
                              : tab === 'attacks'
                                ? `${item.family} · ${item.school}`
                                : `#${item.presetId} · ${item.trigger}`;
                    return (
                      <button
                        key={key}
                        onClick={() => setSelectedId(key)}
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                          isSelected
                            ? 'border-cyan-400 bg-cyan-500/15 shadow-inner'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">{title}</span>
                          {item.duration ? (
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {Number(item.duration).toFixed(1)}s
                            </span>
                          ) : null}
                        </div>
                        <span className="mt-0.5 truncate text-[10px] text-slate-400">{subtitle}</span>
                        {(tab === 'presets' || tab === 'minis') && Array.isArray(item.colors) ? (
                          <div className="mt-1.5 flex items-center gap-1">
                            {item.colors.slice(0, 3).map((hex: string, idx: number) => (
                              <span
                                key={idx}
                                className="h-2.5 w-6 rounded-sm border border-white/20"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-white/10 bg-[#0d1426] px-3 py-2 text-[11px] text-slate-300">
              <span>
                Hiển thị {pageItems.length} / {filteredItems.length} mục
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={safePage <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="rounded border border-white/15 bg-white/5 px-2 py-0.5 disabled:opacity-40"
                >
                  Trước
                </button>
                <span>
                  Trang {safePage + 1}/{totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="rounded border border-white/15 bg-white/5 px-2 py-0.5 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          </div>

          {/* Right Live 3D Preview */}
          <div className="flex min-h-0 flex-col bg-[#080c16] p-3 lg:col-span-5">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/15 bg-[#090d16]">
              <canvas
                ref={canvasRef}
                className="h-full w-full cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  orbitRef.current.dragging = true;
                  orbitRef.current.lx = e.clientX;
                  orbitRef.current.ly = e.clientY;
                }}
                onPointerMove={(e) => {
                  if (!orbitRef.current.dragging) return;
                  const dx = e.clientX - orbitRef.current.lx;
                  const dy = e.clientY - orbitRef.current.ly;
                  orbitRef.current.lx = e.clientX;
                  orbitRef.current.ly = e.clientY;
                  orbitRef.current.yaw -= dx * 0.009;
                  orbitRef.current.pitch = Math.max(0.05, Math.min(1.25, orbitRef.current.pitch + dy * 0.007));
                }}
                onPointerUp={() => { orbitRef.current.dragging = false; }}
                onPointerLeave={() => { orbitRef.current.dragging = false; }}
                onWheel={(e) => {
                  orbitRef.current.dist = Math.max(3, Math.min(28, orbitRef.current.dist + e.deltaY * 0.01));
                }}
              />
              {previewLoading && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-cyan-200">
                  Đang nạp shader & hình học Eteru...
                </div>
              )}
              {previewError && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/75 p-4 text-center text-xs text-rose-300">
                  {previewError}
                </div>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setPlaying((p) => !p)}
                className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Tạm dừng' : 'Phát'}
              </button>
              <button
                onClick={() => setReplayNonce((n) => n + 1)}
                className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Phát lại
              </button>
              <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-300">
                Tốc độ {speed.toFixed(1)}x
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.1}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-20 accent-cyan-400"
                />
              </label>
            </div>

            {selectedEntry && (
              <div className="mt-3 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <div className="font-bold text-white">
                  {tab === 'presets'
                    ? `#${(selectedEntry as EteruPresetItem).id} · ${(selectedEntry as EteruPresetItem).short}`
                    : tab === 'minis'
                      ? (selectedEntry as EteruMiniItem).label
                      : tab === 'blocks' || tab === 'parts'
                        ? (selectedEntry as EteruBlockItem | EteruBlockPartItem).name
                        : tab === 'attacks'
                          ? (selectedEntry as EteruAttackItem).title
                          : (selectedEntry as EteruReactionItem).titleVi}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  {tab === 'presets'
                    ? `${(selectedEntry as EteruPresetItem).name || 'Hiệu ứng procedural Three.js'} · Pack: ${(selectedEntry as EteruPresetItem).pack} · Loại: ${(selectedEntry as EteruPresetItem).category} · Renderer: ${(selectedEntry as EteruPresetItem).kind}`
                    : tab === 'blocks'
                      ? (selectedEntry as EteruBlockItem).description
                      : tab === 'attacks'
                        ? (selectedEntry as EteruAttackItem).summary
                        : tab === 'reactions'
                          ? (selectedEntry as EteruReactionItem).summary
                          : tab === 'minis'
                            ? `Thành phần con thuộc preset #${(selectedEntry as EteruMiniItem).presetId} (${(selectedEntry as EteruMiniItem).presetName}), pack: ${(selectedEntry as EteruMiniItem).pack}.`
                            : `Phần khối "${(selectedEntry as EteruBlockPartItem).partKey}" tách riêng từ khối ${(selectedEntry as EteruBlockPartItem).blockName}.`}
                </p>

                {/* Element tint */}
                <div className="mt-3 border-t border-white/10 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-200">
                      Hệ màu áp dụng (15 nguyên tố)
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-cyan-200">
                      <input
                        type="checkbox"
                        checked={useElementTint}
                        onChange={(e) => setUseElementTint(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      Nhuộm theo hệ
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_ELEMENTS.map((el) => {
                      const hex = ETERU_ELEMENT_HEX_PALETTES[el][1];
                      const active = element === el;
                      return (
                        <button
                          key={el}
                          onClick={() => setElement(el)}
                          className={`rounded border px-1.5 py-0.5 text-[10px] capitalize transition ${
                            active
                              ? 'border-white bg-white/15 font-semibold text-white'
                              : 'border-white/10 bg-black/30 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <span
                            className="mr-1 inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: hex }}
                          />
                          {el}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2">
              {statusMsg && (
                <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] text-emerald-200">
                  {statusMsg}
                </div>
              )}
              <div className="flex gap-2">
                {onSpawnInArena && (
                  <button
                    onClick={handleSpawnLive}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-2 text-xs font-bold text-white shadow-lg hover:brightness-110"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    Kích hoạt vào Game
                  </button>
                )}
                {selectedSkillId && tab !== 'parts' && (
                  <button
                    onClick={handleBindToSkill}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/30"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Gán cho Kỹ năng
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function getEteruReactionMeta(key?: EteruReactionKey): EteruReactionItem | undefined {
  if (!key) return undefined;
  return getAllEteruReactions().find((r) => r.key === key);
}
type EteruReactionKey = import('../engine/EteruWarehouse').EteruReactionKey;
