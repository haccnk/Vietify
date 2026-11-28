import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sliders, X } from '@phosphor-icons/react';
import { audioEngine, EQ_FREQUENCIES, EQ_PRESETS } from '../../audio/AudioEngine';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn } from '../../utils/format';

const FREQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];

interface VerticalPillSliderProps {
  label: string;
  value: number;
  enabled: boolean;
  onChange: (nextVal: number, commit: boolean) => void;
  onCommit: () => void;
}

const VerticalPillSlider: React.FC<VerticalPillSliderProps> = ({
  label,
  value,
  enabled,
  onChange,
  onCommit,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampStep = (db: number) => {
    const snapped = Math.round(db * 2) / 2;
    return Math.max(-12, Math.min(12, snapped));
  };

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const normBottom = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
    onChange(clampStep(-12 + normBottom * 24), false);
  };

  const pct = Math.max(6, Math.min(100, ((value + 12) / 24) * 100));

  return (
    <div className="flex flex-col items-center gap-2">
      <span
        className="font-mono text-[10.5px] font-semibold tabular-nums"
        style={{ color: enabled && Math.abs(value) > 0.1 ? 'var(--accent)' : 'var(--lg-text-muted)' }}
      >
        {value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1)}
      </span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} Hz EQ`}
        aria-valuemin={-12}
        aria-valuemax={12}
        aria-valuenow={value}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateFromClientY(e.clientY);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          setDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          onCommit();
        }}
        onPointerCancel={(e) => {
          if (!dragging) return;
          setDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          onCommit();
        }}
        onWheel={(e) => {
          e.preventDefault();
          onChange(clampStep(value + (e.deltaY < 0 ? 1 : -1)), true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(clampStep(value + 0.5), true);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(clampStep(value - 0.5), true);
          }
        }}
        onDoubleClick={() => onChange(0, true)}
        style={{
          backgroundColor: 'var(--lg-well)',
          borderColor: dragging ? 'var(--accent)' : 'var(--lg-border-soft)',
        }}
        className="relative flex h-40 w-8 sm:w-9 cursor-ns-resize touch-none select-none items-end overflow-hidden rounded-full border transition-colors"
      >
        {/* Center 0 dB hairline */}
        <span
          className="pointer-events-none absolute inset-x-1.5 top-1/2 h-px"
          style={{ backgroundColor: 'var(--lg-eq-grid)' }}
        />

        {/* One UI 7 Chunky Vertical Pill Fill */}
        <div
          className={cn(
            'pointer-events-none w-full rounded-full',
            !dragging && 'transition-[height] duration-75',
            !enabled && 'opacity-40'
          )}
          style={{
            height: `${pct}%`,
            background: enabled
              ? 'linear-gradient(to top, var(--accent-soft), var(--accent))'
              : 'rgba(148, 163, 184, 0.4)',
            boxShadow: enabled ? '0 -4px 14px var(--accent-glow)' : undefined,
          }}
        />
      </div>

      <span className="font-mono text-[11px] font-semibold text-[var(--lg-text-2)]">{label}</span>
    </div>
  );
};

export const EqualizerModal: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isEqOpen);
  const setEqOpen = usePlayerStore((s) => s.setEqOpen);
  const settings = usePlayerStore((s) => s.settings);
  const updateSettings = usePlayerStore((s) => s.updateSettings);
  const t = usePlayerStore((s) => s.t());

  const [draftBands, setDraftBands] = useState<number[] | null>(null);
  const draftBandsRef = useRef<number[] | null>(null);

  useEffect(() => {
    if (!isOpen) {
      draftBandsRef.current = null;
      setDraftBands(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEqOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setEqOpen]);

  const handleBandChange = (idx: number, val: number, commit: boolean) => {
    const baseBands = draftBandsRef.current ?? settings.eqBands;
    const nextBands = [...baseBands];
    nextBands[idx] = val;

    if (!commit) {
      draftBandsRef.current = nextBands;
      setDraftBands(nextBands);
      audioEngine.setEqualizer(true, nextBands);
      return;
    }

    draftBandsRef.current = null;
    setDraftBands(null);
    void updateSettings({
      eqBands: nextBands,
      eqPreset: 'custom',
      eqEnabled: true,
    });
  };

  const handleBandCommit = () => {
    const finalBands = draftBandsRef.current;
    draftBandsRef.current = null;
    setDraftBands(null);
    if (!finalBands) return;
    void updateSettings({
      eqBands: finalBands,
      eqPreset: 'custom',
      eqEnabled: true,
    });
  };

  const applyPreset = (presetKey: string) => {
    const bands = EQ_PRESETS[presetKey];
    if (!bands) return;
    draftBandsRef.current = null;
    setDraftBands(null);
    void updateSettings({
      eqPreset: presetKey,
      eqBands: [...bands],
      eqEnabled: true,
    });
  };

  const activeBands = draftBands ?? settings.eqBands;
  const activeEnabled = draftBands !== null ? true : settings.eqEnabled;

  // Build smooth SVG polyline/curve points across all 10 bands
  const svgWidth = 560;
  const svgHeight = 96;
  const points = activeBands.map((db, idx) => {
    const x = (idx / (EQ_FREQUENCIES.length - 1)) * (svgWidth - 32) + 16;
    const norm = (12 - db) / 24;
    const y = norm * (svgHeight - 20) + 10;
    return { x, y };
  });

  const pathD = points.reduce((acc, p, idx, arr) => {
    if (idx === 0) return `M ${p.x} ${p.y}`;
    const prev = arr[idx - 1];
    const cx = (prev.x + p.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
  }, '');

  const areaD =
    points.length > 0
      ? `${pathD} L ${points[points.length - 1].x} ${svgHeight - 6} L ${points[0].x} ${svgHeight - 6} Z`
      : '';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={() => setEqOpen(false)}
          style={{ backgroundColor: 'var(--lg-modal-scrim)' }}
          className="fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.32, ease: [0.22, 1.15, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-dock glass-sheen w-full max-w-[700px] rounded-[28px] p-6 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--lg-border)]"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Sliders size={20} weight="bold" />
                </div>
                <div>
                  <h2 className="text-[17px] font-bold text-[var(--lg-text)]">{t.eq.title}</h2>
                  <p className="text-[12px] text-[var(--lg-text-muted)]">
                    Web Audio BiquadFilter 10-Band DSP • One UI Pill Control
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void updateSettings({ eqEnabled: !settings.eqEnabled })}
                  style={
                    settings.eqEnabled
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                  className="liquid-capsule rounded-full px-4 py-1.5 text-[12px] font-semibold text-[var(--lg-text)]"
                >
                  {t.eq.enabled}: {settings.eqEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setEqOpen(false)}
                  className="liquid-capsule flex h-9 w-9 items-center justify-center rounded-full text-[var(--lg-text)]"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Presets */}
            <div className="mt-5 flex flex-wrap gap-2">
              {Object.keys(EQ_PRESETS).map((key) => {
                const active = settings.eqPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-contrast)',
                            borderColor: 'transparent',
                          }
                        : undefined
                    }
                    className={cn(
                      'liquid-capsule rounded-full px-3.5 py-1.5 text-[12px] transition-all',
                      active ? 'font-bold shadow-sm' : 'font-medium text-[var(--lg-text-2)]'
                    )}
                  >
                    {t.eq.presets[key as keyof typeof t.eq.presets]}
                  </button>
                );
              })}
            </div>

            {/* Adaptive Morphing SVG Frequency Response */}
            <div
              className="mt-5 overflow-hidden rounded-[20px] border p-3"
              style={{
                backgroundColor: 'var(--lg-chart-bg)',
                borderColor: 'var(--lg-border-soft)',
              }}
            >
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="h-24 w-full">
                <defs>
                  <linearGradient id="eqAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line
                  x1={16}
                  y1={svgHeight / 2}
                  x2={svgWidth - 16}
                  y2={svgHeight / 2}
                  stroke="var(--lg-eq-grid)"
                  strokeDasharray="4 4"
                />
                {areaD && activeEnabled && (
                  <motion.path
                    d={areaD}
                    animate={{ d: areaD }}
                    transition={{ duration: draftBands ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                    fill="url(#eqAreaGrad)"
                  />
                )}
                <motion.path
                  d={pathD}
                  animate={{ d: pathD }}
                  transition={{ duration: draftBands ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                  fill="none"
                  stroke={activeEnabled ? 'var(--accent)' : 'var(--lg-text-muted)'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                {points.map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.x}
                    cy={pt.y}
                    r={4}
                    fill={activeEnabled ? 'var(--lg-text)' : 'var(--lg-text-muted)'}
                    stroke="var(--accent)"
                    strokeWidth={activeEnabled ? 1.5 : 0}
                  />
                ))}
              </svg>
            </div>

            {/* 10 Chunky One UI Vertical Pill Sliders */}
            <div className="mt-5 grid grid-cols-10 gap-1.5 sm:gap-2">
              {FREQ_LABELS.map((label, idx) => (
                <VerticalPillSlider
                  key={label}
                  label={label}
                  value={activeBands[idx] ?? 0}
                  enabled={activeEnabled}
                  onChange={(val, commit) => handleBandChange(idx, val, commit)}
                  onCommit={handleBandCommit}
                />
              ))}
            </div>

            {/* Crossfade Control */}
            <div
              className="mt-6 flex items-center justify-between rounded-[18px] border px-4 py-3"
              style={{
                backgroundColor: 'var(--lg-glass-subtle)',
                borderColor: 'var(--lg-border-soft)',
              }}
            >
              <div>
                <p className="text-[13.5px] font-semibold text-[var(--lg-text)]">
                  {t.eq.crossfade}
                </p>
                <p
                  className="font-mono text-[12px] font-semibold tabular-nums"
                  style={{ color: 'var(--accent)' }}
                >
                  {settings.crossfadeSeconds === 0
                    ? t.eq.crossfadeOff
                    : t.eq.crossfadeSec.replace('{s}', String(settings.crossfadeSeconds))}
                </p>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={settings.crossfadeSeconds}
                onChange={(e) =>
                  void updateSettings({ crossfadeSeconds: parseInt(e.target.value, 10) })
                }
                style={
                  {
                    '--range-pct': `${Math.round((settings.crossfadeSeconds / 12) * 100)}%`,
                  } as React.CSSProperties
                }
                className="aether-range w-48 shrink-0"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
