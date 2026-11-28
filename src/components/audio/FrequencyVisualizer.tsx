import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { deriveCrystalThemeFromPalette } from '../../utils/colorExtractor';

interface FrequencyVisualizerProps {
  bars?: number;
  width?: number;
  height?: number;
  className?: string;
}

export const FrequencyVisualizer: React.FC<FrequencyVisualizerProps> = ({
  bars = 24,
  width = 112,
  height = 28,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const palette = usePlayerStore((s) => s.ambientPalette);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const crystal = deriveCrystalThemeFromPalette(palette);
    const primaryHex = glassTheme === 'frost' ? crystal.accentFrostHex : crystal.accentDarkHex;
    const secondaryHex =
      glassTheme === 'frost' ? crystal.accentSecondaryFrostHex : crystal.accentSecondaryDarkHex;

    const freqData = new Uint8Array(new ArrayBuffer(128));
    const smoothed = new Float32Array(bars);
    let raf = 0;

    const drawBars = (hasAudio: boolean) => {
      ctx.clearRect(0, 0, width, height);

      const gap = 2;
      const barWidth = Math.max(2, (width - gap * (bars - 1)) / bars);

      const grad = ctx.createLinearGradient(0, height, width, 0);
      grad.addColorStop(0, primaryHex);
      grad.addColorStop(1, secondaryHex);
      ctx.fillStyle = grad;

      for (let i = 0; i < bars; i++) {
        const bin = 1 + Math.floor((i / bars) * 48);
        const raw = hasAudio ? (freqData[bin] ?? 0) / 255 : 0.08;
        smoothed[i] = hasAudio ? smoothed[i] + (raw - smoothed[i]) * 0.24 : 0.08;

        const barH = Math.max(3, smoothed[i] * (height - 2));
        const x = i * (barWidth + gap);
        const y = (height - barH) / 2;

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
        ctx.fill();
      }
    };

    if (!isPlaying) {
      drawBars(false);
      return;
    }

    const render = () => {
      const hasAudio = audioEngine.getFrequencyData(freqData);
      drawBars(hasAudio);
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [bars, width, height, isPlaying, palette, glassTheme]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={className}
    />
  );
};
