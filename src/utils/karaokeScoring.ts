import {
  KaraokeGrade,
  KaraokeLineJudgement,
  KaraokeScoreSummary,
} from '../types/music';
import { computePitchDeltaSemitones } from '../audio/pitchDetector';

export interface ScoreFrameInput {
  timeMs: number;
  lineIndex: number;
  refVoiced: boolean;
  refMidi: number;
  userVoiced: boolean;
  userMidi: number;
  octaveSmart: boolean;
}

export interface LiveScoreState {
  score: number;
  grade: KaraokeGrade;
  combo: number;
  maxCombo: number;
  pitchAccuracyPct: number;
  rhythmCoveragePct: number;
  scoredFrames: number;
  emittedLineJudgement?: KaraokeLineJudgement;
}

export function gradeFromScore(score: number): KaraokeGrade {
  if (score >= 94) return 'S+';
  if (score >= 86) return 'S';
  if (score >= 76) return 'A';
  if (score >= 62) return 'B';
  return 'C';
}

export class KaraokeScoringSession {
  private voicedTargetFrames = 0;
  private sungOnTargetFrames = 0;
  private scoredFrames = 0;
  private sumFrameScore = 0;
  private sumSignedDelta = 0;
  private deltaCount = 0;

  private combo = 0;
  private maxCombo = 0;
  private unvoicedStreakMs = 0;
  private lastFrameMs = 0;

  private perfectCount = 0;
  private greatCount = 0;
  private goodCount = 0;
  private missCount = 0;

  private currentLineIdx = -1;
  private lineVoicedFrames = 0;
  private lineScoreSum = 0;

  public reset(): void {
    this.voicedTargetFrames = 0;
    this.sungOnTargetFrames = 0;
    this.scoredFrames = 0;
    this.sumFrameScore = 0;
    this.sumSignedDelta = 0;
    this.deltaCount = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.unvoicedStreakMs = 0;
    this.lastFrameMs = 0;
    this.perfectCount = 0;
    this.greatCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.currentLineIdx = -1;
    this.lineVoicedFrames = 0;
    this.lineScoreSum = 0;
  }

  public notifySeek(): void {
    this.lastFrameMs = 0;
    this.unvoicedStreakMs = 0;
  }

  private finalizeCurrentLine(): KaraokeLineJudgement | undefined {
    if (this.currentLineIdx < 0 || this.lineVoicedFrames < 4) {
      this.lineVoicedFrames = 0;
      this.lineScoreSum = 0;
      return undefined;
    }
    const avg = this.lineScoreSum / this.lineVoicedFrames;
    this.lineVoicedFrames = 0;
    this.lineScoreSum = 0;

    if (avg >= 84) return 'perfect';
    if (avg >= 66) return 'great';
    if (avg >= 42) return 'good';
    return 'miss';
  }

  public recordFrame(input: ScoreFrameInput): LiveScoreState {
    let emittedLineJudgement: KaraokeLineJudgement | undefined;
    if (input.lineIndex !== this.currentLineIdx) {
      emittedLineJudgement = this.finalizeCurrentLine();
      this.currentLineIdx = input.lineIndex;
    }

    const dt =
      this.lastFrameMs > 0 && input.timeMs >= this.lastFrameMs
        ? Math.min(200, input.timeMs - this.lastFrameMs)
        : 33;
    this.lastFrameMs = input.timeMs;

    // Never penalize or award points during instrumental passages
    if (input.refVoiced && input.refMidi > 0) {
      this.voicedTargetFrames++;

      if (!input.userVoiced || input.userMidi <= 0) {
        this.unvoicedStreakMs += dt;
        if (this.unvoicedStreakMs > 1400) {
          this.combo = 0;
        }
      } else {
        this.unvoicedStreakMs = 0;
        this.sungOnTargetFrames++;
        this.scoredFrames++;

        const delta = computePitchDeltaSemitones(
          input.userMidi,
          input.refMidi,
          input.octaveSmart
        );
        const absDelta = Math.abs(delta);

        let pts = 12;
        if (absDelta <= 0.48) {
          pts = 100;
          this.perfectCount++;
          this.combo++;
        } else if (absDelta <= 0.95) {
          pts = 78;
          this.greatCount++;
          this.combo++;
        } else if (absDelta <= 1.55) {
          pts = 46;
          this.goodCount++;
        } else {
          pts = 12;
          this.missCount++;
          this.combo = 0;
        }

        if (this.combo > this.maxCombo) {
          this.maxCombo = this.combo;
        }

        this.sumFrameScore += pts;
        this.sumSignedDelta += delta;
        this.deltaCount++;

        this.lineVoicedFrames++;
        this.lineScoreSum += pts;
      }
    }

    const metrics = this.computeMetrics();
    return {
      score: metrics.totalScore,
      grade: metrics.grade,
      combo: this.combo,
      maxCombo: this.maxCombo,
      pitchAccuracyPct: metrics.pitchAccuracyPct,
      rhythmCoveragePct: metrics.rhythmCoveragePct,
      scoredFrames: this.scoredFrames,
      emittedLineJudgement,
    };
  }

  private computeMetrics(): {
    totalScore: number;
    grade: KaraokeGrade;
    pitchAccuracyPct: number;
    rhythmCoveragePct: number;
    avgDeltaSemitones: number;
    suggestedKeyShift: number;
  } {
    const pitchAccuracyPct =
      this.scoredFrames > 0 ? Math.min(100, this.sumFrameScore / this.scoredFrames) : 0;
    const rhythmCoveragePct =
      this.voicedTargetFrames > 0
        ? Math.min(100, (this.sungOnTargetFrames / this.voicedTargetFrames) * 100)
        : 0;

    let totalScore = 0;
    if (this.scoredFrames > 0) {
      // Blend pitch quality (72%) + singing engagement/timing coverage (28%)
      const raw = pitchAccuracyPct * 0.72 + rhythmCoveragePct * 0.28;
      // Gentle studio curve so hitting notes cleanly rewards natural 85-98 karaoke feel
      const curved = Math.min(100, raw * 1.04);
      totalScore = Number(curved.toFixed(1));
    }

    const avgDelta = this.deltaCount > 0 ? this.sumSignedDelta / this.deltaCount : 0;
    let suggestedKeyShift = 0;
    if (this.deltaCount >= 20 && Math.abs(avgDelta) >= 0.75) {
      suggestedKeyShift = Math.max(-3, Math.min(3, Math.round(avgDelta)));
    }

    return {
      totalScore,
      grade: gradeFromScore(totalScore),
      pitchAccuracyPct: Math.round(pitchAccuracyPct),
      rhythmCoveragePct: Math.round(rhythmCoveragePct),
      avgDeltaSemitones: Number(avgDelta.toFixed(2)),
      suggestedKeyShift,
    };
  }

  public getSummary(track: { id: string; title: string; artist: string }): KaraokeScoreSummary {
    const metrics = this.computeMetrics();
    return {
      trackId: track.id,
      trackTitle: track.title,
      artist: track.artist,
      totalScore: metrics.totalScore,
      grade: metrics.grade,
      pitchAccuracyPct: metrics.pitchAccuracyPct,
      rhythmCoveragePct: metrics.rhythmCoveragePct,
      maxCombo: this.maxCombo,
      avgDeltaSemitones: metrics.avgDeltaSemitones,
      perfectCount: this.perfectCount,
      greatCount: this.greatCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      suggestedKeyShift: metrics.suggestedKeyShift,
      scoredFrames: this.scoredFrames,
    };
  }
}
