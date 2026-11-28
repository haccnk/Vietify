import React, { useEffect, useMemo, useRef } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { deriveCrystalThemeFromPalette, rgbToCss, rgbToHex } from '../../utils/colorExtractor';

/**
 * 2-Tier Liquid Glass Backdrop & Dynamic Theme Syncer:
 * - Tier 1: Smoothly morphs refractive ribbons & CSS accent tokens (--accent, --accent-2, ...)
 *           across 750ms when the active album cover changes, plus syncs Electron's Dynamic Island.
 * - Tier 2: Samples bass energy from audioEngine.getFrequencyData() at ~30fps using only GPU
 *           transform/opacity and halts rAF automatically on pause, hidden tab, or low-GPU mode.
 */
export const LiquidBackdrop: React.FC = () => {
  const ambientPalette = usePlayerStore((s) => s.ambientPalette);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const bassReactive = useGlassThemeStore((s) => s.bassReactive);
  const lowGpuGlass = useGlassThemeStore((s) => s.lowGpuGlass);
  const islandDockMode = useGlassThemeStore((s) => s.islandDockMode);
  const setIslandDockMode = useGlassThemeStore((s) => s.setIslandDockMode);

  const ribbonARef = useRef<HTMLDivElement | null>(null);
  const ribbonBRef = useRef<HTMLDivElement | null>(null);
  const ribbonCRef = useRef<HTMLDivElement | null>(null);

  const crystalTheme = useMemo(
    () => deriveCrystalThemeFromPalette(ambientPalette),
    [ambientPalette]
  );

  // Sync CSS variables onto .liquid-stage and notify Electron Dynamic Island via IPC
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.liquid-stage');
    const isFrost = glassTheme === 'frost';

    if (stage) {
      stage.style.setProperty(
        '--stage-bg',
        rgbToHex(isFrost ? crystalTheme.stageBgFrost : crystalTheme.stageBgDark)
      );
      stage.style.setProperty(
        '--lg-glass',
        isFrost ? crystalTheme.glassFrostBg : crystalTheme.glassDarkBg
      );
      stage.style.setProperty(
        '--lg-glass-strong',
        isFrost ? crystalTheme.glassStrongFrostBg : crystalTheme.glassStrongDarkBg
      );
      stage.style.setProperty(
        '--lg-glass-pill',
        isFrost ? crystalTheme.glassPillFrostBg : crystalTheme.glassPillDarkBg
      );
      stage.style.setProperty(
        '--lg-glass-pill-hover',
        isFrost ? crystalTheme.glassPillFrostHover : crystalTheme.glassPillDarkHover
      );
      stage.style.setProperty(
        '--lg-border',
        isFrost ? crystalTheme.glassBorderFrost : crystalTheme.glassBorderDark
      );
      stage.style.setProperty(
        '--lg-sheen',
        isFrost ? crystalTheme.sheenFrost : crystalTheme.sheenDark
      );
      stage.style.setProperty(
        '--accent',
        isFrost ? crystalTheme.accentFrostHex : crystalTheme.accentDarkHex
      );
      stage.style.setProperty(
        '--accent-2',
        isFrost ? crystalTheme.accentSecondaryFrostHex : crystalTheme.accentSecondaryDarkHex
      );
      stage.style.setProperty(
        '--accent-soft',
        isFrost ? crystalTheme.accentSoftFrost : crystalTheme.accentSoftDark
      );
      stage.style.setProperty(
        '--accent-glow',
        isFrost ? crystalTheme.accentGlowFrost : crystalTheme.accentGlowDark
      );
      stage.style.setProperty(
        '--accent-contrast',
        isFrost ? crystalTheme.accentFrostContrast : crystalTheme.accentDarkContrast
      );
    }

    window.aetherAPI?.syncGlassTheme({
      glassTheme,
      accentDark: crystalTheme.accentDarkHex,
      accentFrost: crystalTheme.accentFrostHex,
      accentSecondary: isFrost
        ? crystalTheme.accentSecondaryFrostHex
        : crystalTheme.accentSecondaryDarkHex,
      lowGpuGlass,
      islandDockMode,
    });
  }, [crystalTheme, glassTheme, lowGpuGlass, islandDockMode]);

  // Reflect quick dock-mode toggles initiated directly from Dynamic Island
  useEffect(() => {
    const offTheme = window.aetherAPI?.onGlassThemeSync((payload) => {
      if (
        payload.islandDockMode &&
        payload.islandDockMode !== useGlassThemeStore.getState().islandDockMode
      ) {
        setIslandDockMode(payload.islandDockMode);
      }
    });
    return () => offTheme?.();
  }, [setIslandDockMode]);

  // Pointer specular glint listener for Apple Liquid Glass (.glass-sheen)
  useEffect(() => {
    if (lowGpuGlass) return;

    let pendingRaf = 0;
    let activeTarget: HTMLElement | null = null;
    let activeRect: DOMRect | null = null;
    let nextX = 0;
    let nextY = 0;

    const clearGlint = () => {
      if (pendingRaf) {
        cancelAnimationFrame(pendingRaf);
        pendingRaf = 0;
      }
      if (activeTarget) {
        delete activeTarget.dataset.glint;
        activeTarget = null;
      }
      activeRect = null;
    };

    const invalidateRect = () => {
      activeRect = null;
    };

    const updateCoords = (el: HTMLElement, rect: DOMRect) => {
      el.style.setProperty('--mx', `${(nextX - rect.left).toFixed(0)}px`);
      el.style.setProperty('--my', `${(nextY - rect.top).toFixed(0)}px`);
    };

    const applyGlint = () => {
      pendingRaf = 0;
      if (!activeTarget) return;
      if (!activeRect) {
        activeRect = activeTarget.getBoundingClientRect();
      }
      if (activeRect.width <= 0 || activeRect.height <= 0) return;
      updateCoords(activeTarget, activeRect);
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('.glass-sheen') ?? null;
      if (!target) {
        clearGlint();
        return;
      }
      nextX = e.clientX;
      nextY = e.clientY;

      if (target !== activeTarget) {
        if (activeTarget) {
          delete activeTarget.dataset.glint;
        }
        if (pendingRaf) {
          cancelAnimationFrame(pendingRaf);
          pendingRaf = 0;
        }
        activeTarget = target;
        activeRect = target.getBoundingClientRect();
        if (activeRect.width > 0 && activeRect.height > 0) {
          updateCoords(target, activeRect);
        }
        target.dataset.glint = '1';
        return;
      }

      if (!pendingRaf) {
        pendingRaf = requestAnimationFrame(applyGlint);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', invalidateRect, { capture: true, passive: true });
    window.addEventListener('resize', invalidateRect, { passive: true });
    document.addEventListener('mouseleave', clearGlint);
    window.addEventListener('blur', clearGlint);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', invalidateRect, { capture: true });
      window.removeEventListener('resize', invalidateRect);
      document.removeEventListener('mouseleave', clearGlint);
      window.removeEventListener('blur', clearGlint);
      clearGlint();
    };
  }, [lowGpuGlass]);

  // Tier 2: Audio-Reactive Bass Breathing (~30fps throttled, GPU transform & opacity only)
  useEffect(() => {
    const resetRibbons = () => {
      if (ribbonARef.current) {
        ribbonARef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        ribbonARef.current.style.opacity = '';
      }
      if (ribbonBRef.current) {
        ribbonBRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        ribbonBRef.current.style.opacity = '';
      }
      if (ribbonCRef.current) {
        ribbonCRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        ribbonCRef.current.style.opacity = '';
      }
    };

    if (!isPlaying || !bassReactive || lowGpuGlass) {
      resetRibbons();
      return;
    }

    let rafId = 0;
    let lastSampleAt = 0;
    let smoothBass = 0;
    const freqBuf = new Uint8Array(new ArrayBuffer(64));
    const isFrost = glassTheme === 'frost';

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (now - lastSampleAt >= 33) {
        lastSampleAt = now;
        let bassRaw = 0;
        if (audioEngine.getFrequencyData(freqBuf)) {
          let sum = 0;
          for (let i = 1; i <= 8; i++) {
            sum += freqBuf[i] ?? 0;
          }
          bassRaw = sum / (8 * 255);
        }

        // Fast attack, graceful release so ribbons breathe organically without harshstrobe
        const alpha = bassRaw > smoothBass ? 0.28 : 0.1;
        smoothBass += (bassRaw - smoothBass) * alpha;
        const boost = Math.min(1, smoothBass * 1.25);

        if (ribbonARef.current) {
          const s = 1 + boost * 0.14;
          ribbonARef.current.style.transform = `translate3d(${(-boost * 10).toFixed(1)}px, ${(-boost * 8).toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
          ribbonARef.current.style.opacity = (isFrost ? 0.44 + boost * 0.24 : 0.42 + boost * 0.24).toFixed(3);
        }
        if (ribbonBRef.current) {
          const s = 1 + boost * 0.11;
          ribbonBRef.current.style.transform = `translate3d(${(boost * 12).toFixed(1)}px, ${(boost * 6).toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
          ribbonBRef.current.style.opacity = (isFrost ? 0.38 + boost * 0.22 : 0.34 + boost * 0.22).toFixed(3);
        }
        if (ribbonCRef.current) {
          const s = 1 + boost * 0.09;
          ribbonCRef.current.style.transform = `translate3d(0, ${(boost * 10).toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
          ribbonCRef.current.style.opacity = (isFrost ? 0.32 + boost * 0.18 : 0.28 + boost * 0.18).toFixed(3);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) resetRibbons();
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      resetRibbons();
    };
  }, [isPlaying, bassReactive, lowGpuGlass, glassTheme]);

  const isFrost = glassTheme === 'frost';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        backgroundColor: 'var(--stage-bg)',
        transition: 'background-color 700ms ease',
      }}
    >
      {/* Subtle song-tinted architectural gradient wash */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background: isFrost
            ? `linear-gradient(135deg, ${rgbToCss(crystalTheme.stageBgFrost, 1)} 0%, #F3F7FC 48%, ${rgbToCss(crystalTheme.stageBgFrostEnd, 1)} 100%)`
            : `linear-gradient(145deg, ${rgbToCss(crystalTheme.stageBgDark, 1)} 0%, ${rgbToCss(crystalTheme.stageBgDarkEnd, 1)} 100%)`,
        }}
      />

      {/* Top-left Adaptive Refractive Ribbon A */}
      <div
        ref={ribbonARef}
        className="ribbon-drift absolute -left-[12%] -top-[18%] h-[68vh] w-[62vw] rounded-full transition-[background,opacity] duration-700"
        style={{
          background: `radial-gradient(circle at 42% 45%, ${rgbToCss(crystalTheme.ribbonA, isFrost ? 0.62 : 0.82)}, ${rgbToCss(crystalTheme.ribbonA, isFrost ? 0.24 : 0.34)} 48%, transparent 72%)`,
          filter: lowGpuGlass ? 'blur(52px)' : 'blur(82px)',
          opacity: isFrost ? 0.48 : 0.44,
          willChange: 'transform, opacity',
        }}
      />

      {/* Top-right Adaptive Refractive Ribbon B */}
      <div
        ref={ribbonBRef}
        className="ribbon-drift absolute -right-[10%] top-[6%] h-[62vh] w-[54vw] rounded-full transition-[background,opacity] duration-700"
        style={{
          animationDelay: '-4.2s',
          background: `radial-gradient(circle at 55% 42%, ${rgbToCss(crystalTheme.ribbonB, isFrost ? 0.56 : 0.74)}, ${rgbToCss(crystalTheme.ribbonB, isFrost ? 0.20 : 0.28)} 50%, transparent 72%)`,
          filter: lowGpuGlass ? 'blur(54px)' : 'blur(88px)',
          opacity: isFrost ? 0.4 : 0.36,
          willChange: 'transform, opacity',
        }}
      />

      {/* Bottom Caustic Glow Ribbon C behind Floating Now Bar */}
      <div
        ref={ribbonCRef}
        className="ribbon-drift absolute -bottom-[20%] left-[22%] h-[52vh] w-[58vw] rounded-full transition-[background,opacity] duration-700"
        style={{
          animationDelay: '-7.5s',
          background: `radial-gradient(circle at 50% 50%, ${rgbToCss(crystalTheme.ribbonC, isFrost ? 0.50 : 0.68)}, ${rgbToCss(crystalTheme.ribbonC, isFrost ? 0.16 : 0.22)} 50%, transparent 72%)`,
          filter: lowGpuGlass ? 'blur(50px)' : 'blur(90px)',
          opacity: isFrost ? 0.34 : 0.3,
          willChange: 'transform, opacity',
        }}
      />

      {/* Subtle hue-tinted vignette keeps legibility crisp without deadening ribbon color */}
      <div
        className="absolute inset-0 transition-colors duration-500"
        style={{
          background: isFrost
            ? `linear-gradient(to bottom, rgba(255,255,255,0.12), ${rgbToCss(crystalTheme.stageBgFrostEnd, 0.28)})`
            : `linear-gradient(to bottom, ${rgbToCss(crystalTheme.stageBgDark, 0.08)}, ${rgbToCss(crystalTheme.stageBgDarkEnd, 0.26)})`,
        }}
      />
    </div>
  );
};
