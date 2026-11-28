import { LyricLine, LyricWord } from '../types/music';

export interface LeadInCountdown {
  active: boolean;
  dotsRemaining: 1 | 2 | 3;
  progress: number;
  nextLineText: string;
}

const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;

function tokenizeLineText(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Split words keeping trailing whitespace so word layout preserves exact spacing
  const rawMatches = trimmed.match(/\S+\s*/g);
  if (!rawMatches) return [trimmed];

  const tokens: string[] = [];
  for (const chunk of rawMatches) {
    // If a single token is long CJK (Japanese/Chinese/Korean without spaces), split per character
    const core = chunk.trim();
    if (CJK_CHAR_RE.test(core) && core.length > 2) {
      const chars = Array.from(core);
      for (let i = 0; i < chars.length; i++) {
        const suffix = i === chars.length - 1 ? chunk.slice(core.length) : '';
        tokens.push(chars[i] + suffix);
      }
    } else {
      tokens.push(chunk);
    }
  }
  return tokens;
}

function tokenWeight(token: string): number {
  const trimmed = token.trim();
  const letters = trimmed.replace(/[.,!?;:…"'()[\]~♪•-]/g, '');
  const base = Math.max(1.2, letters.length * 0.85 + (CJK_CHAR_RE.test(letters) ? 1.4 : 0.6));
  const lastChar = trimmed[trimmed.length - 1] ?? '';
  let pauseBoost = 0;
  if (lastChar === ',') pauseBoost = 1.6;
  else if (lastChar === '.' || lastChar === '?' || lastChar === '!' || lastChar === '…') {
    pauseBoost = 2.4;
  }
  return base + pauseBoost;
}

/**
 * Returns Enhanced LRC word timings if available on the line, or smoothly
 * interpolates syllable-weighted word timings across the line window.
 */
export function buildLineWordTimings(line: LyricLine): LyricWord[] {
  if (Array.isArray(line.words) && line.words.length > 0) {
    return line.words;
  }

  const tokens = tokenizeLineText(line.text);
  if (tokens.length === 0) return [];

  const totalSpan = Math.max(350, line.endTimeMs - line.timeMs);
  // Reserve slight breath margin at end if line duration is generous
  const singSpan = totalSpan > 1800 ? Math.min(totalSpan - 180, totalSpan * 0.92) : totalSpan;

  const weights = tokens.map(tokenWeight);
  const weightSum = weights.reduce((acc, w) => acc + w, 0) || tokens.length;

  const out: LyricWord[] = [];
  let cursorMs = line.timeMs;

  for (let i = 0; i < tokens.length; i++) {
    const portion = (weights[i] / weightSum) * singSpan;
    const endMs =
      i === tokens.length - 1
        ? line.timeMs + singSpan
        : Math.max(cursorMs + 60, cursorMs + portion);
    out.push({
      timeMs: Math.round(cursorMs),
      endTimeMs: Math.round(endMs),
      text: tokens[i],
    });
    cursorMs = endMs;
  }

  return out;
}

/**
 * Returns 0..1 fill progress for an individual word at `timeMs`.
 */
export function computeWordSweepRatio(word: LyricWord, timeMs: number): number {
  if (timeMs <= word.timeMs) return 0;
  if (timeMs >= word.endTimeMs) return 1;
  const span = Math.max(40, word.endTimeMs - word.timeMs);
  return Math.max(0, Math.min(1, (timeMs - word.timeMs) / span));
}

/**
 * Displays a 3-dot lead-in countdown ("● ● ●") during intros or instrumental
 * breaks (>= 2800ms gap) right within 2400ms before the next sung line starts.
 */
export function computeLeadInCountdown(
  lines: LyricLine[],
  activeIndex: number,
  effectiveTimeMs: number
): LeadInCountdown | null {
  if (lines.length === 0) return null;

  // Case A: Intro before line 0
  if (activeIndex < 0) {
    const first = lines[0];
    if (!first || first.text === '♪') return null;
    const untilStart = first.timeMs - effectiveTimeMs;
    if (first.timeMs >= 2800 && untilStart > 40 && untilStart <= 2400) {
      const dotsRemaining: 1 | 2 | 3 = untilStart > 1600 ? 3 : untilStart > 800 ? 2 : 1;
      return {
        active: true,
        dotsRemaining,
        progress: Math.max(0, Math.min(1, 1 - untilStart / 2400)),
        nextLineText: first.text,
      };
    }
    return null;
  }

  // Case B: Instrumental gap after an instrumental marker ('♪') or long phrase break
  const cur = lines[activeIndex];
  const next = lines[activeIndex + 1];
  if (!cur || !next || next.text === '♪') return null;

  const gapMs = next.timeMs - cur.timeMs;
  const untilNext = next.timeMs - effectiveTimeMs;
  const isInterlude = cur.text === '♪' || gapMs >= 6500;
  if (!isInterlude) return null;

  if (untilNext > 40 && untilNext <= 2400) {
    const dotsRemaining: 1 | 2 | 3 = untilNext > 1600 ? 3 : untilNext > 800 ? 2 : 1;
    return {
      active: true,
      dotsRemaining,
      progress: Math.max(0, Math.min(1, 1 - untilNext / 2400)),
      nextLineText: next.text,
    };
  }

  return null;
}
