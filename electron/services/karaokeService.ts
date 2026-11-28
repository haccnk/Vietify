import { app } from 'electron';
import { ChildProcess, execFileSync, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import NodeID3 from 'node-id3';
import {
  KaraokeAiProgressEvent,
  KaraokeAiSeparationResult,
  KaraokeAiStatus,
  KaraokeBeatCandidate,
  KaraokeBeatTag,
  KaraokePitchContour,
  KaraokePitchPoint,
  KaraokeRecordingItem,
  KaraokeSaveRecordingPayload,
  StreamResolution,
  Track,
} from '../../src/types/music';
import { detectPitchYin } from '../../src/audio/pitchDetector';
import { getYouTubeYtDlpCookieArgs } from './authService';
import { execYtDlp, getFfmpegPath } from './binaryManager';
import { BS_ROFORMER_ARCH_PY } from './bsRoformerPy';
import { mediaServer } from './mediaServer';
import { libraryStore } from './store';
import {
  cleanSearchTerm,
  extractArtistTokens,
  hasTokenMatch,
  normalizeCmp,
} from './streamService';

interface YtSearchCandidate {
  id?: string;
  title?: string;
  channel?: string;
  uploader?: string;
  duration?: number;
  live_status?: string;
}

interface YtStreamInfoJson {
  url?: string;
  duration?: number;
  protocol?: string;
  http_headers?: Record<string, string>;
}

const activeKaraokeChildren = new Set<ChildProcess>();
const beatSearchCache = new Map<string, KaraokeBeatCandidate[]>();
const beatStreamCache = new Map<
  string,
  { streamUrl: string; headers: Record<string, string>; duration?: number; expiresAt: number }
>();
const pitchContourCache = new Map<string, KaraokePitchContour>();
const aiProgressListeners = new Set<(ev: KaraokeAiProgressEvent) => void>();
const inFlightAiSeparations = new Map<string, Promise<KaraokeAiSeparationResult>>();

let cachedAiStatus: KaraokeAiStatus | null = null;
let cachedPythonExe: string | null | undefined = undefined;
let aiWorkerProc: ChildProcess | null = null;
let aiWorkerReadyPromise: Promise<void> | null = null;
const aiPendingReqs = new Map<
  string,
  {
    trackId: string;
    resolve: (res: {
      instrumentalPath: string;
      vocalsPath: string;
      pitchPath: string;
      deviceUsed: string;
      elapsedSec: number;
    }) => void;
    reject: (err: Error) => void;
  }
>();

export function subscribeKaraokeAiProgress(
  cb: (ev: KaraokeAiProgressEvent) => void
): () => void {
  aiProgressListeners.add(cb);
  return () => aiProgressListeners.delete(cb);
}

function emitAiProgress(ev: KaraokeAiProgressEvent): void {
  for (const fn of aiProgressListeners) {
    fn(ev);
  }
}

export function cancelAllKaraokeProcesses(): void {
  if (aiWorkerProc) {
    try {
      aiWorkerProc.kill();
    } catch {
      // Ignore already exited daemon
    }
    aiWorkerProc = null;
    aiWorkerReadyPromise = null;
  }
  for (const pending of aiPendingReqs.values()) {
    pending.reject(new Error('Karaoke AI worker terminated'));
  }
  aiPendingReqs.clear();
  for (const child of activeKaraokeChildren) {
    try {
      child.kill();
    } catch {
      // Ignore already exited process
    }
  }
  activeKaraokeChildren.clear();
}

function sanitizeFilename(name: string, fallback = 'Karaoke'): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return cleaned.slice(0, 85) || fallback;
}

function resolveFfmpegInput(sourceUrl: string): string {
  try {
    const parsed = new URL(sourceUrl);
    if (parsed.hostname === '127.0.0.1' && parsed.pathname === '/local') {
      const localPath = parsed.searchParams.get('path');
      if (localPath && fs.existsSync(localPath)) {
        return localPath;
      }
    }
  } catch {
    // Non-URL local path
  }
  return sourceUrl;
}

function classifyBeatTag(title: string): KaraokeBeatTag {
  const lower = title.toLowerCase();
  if (/tone\s*n[ữưu]|giọng\s*n[ữưu]|\bfemale\s*(key|tone|ver)/i.test(lower)) {
    return 'female-key';
  }
  if (/tone\s*nam|giọng\s*nam|\bmale\s*(key|tone|ver)/i.test(lower)) {
    return 'male-key';
  }
  if (/\b(acoustic|piano|guitar|unplugged)\b/i.test(lower)) {
    return 'acoustic';
  }
  if (/tone\s*g[ốo]c|beat\s*chu[ẩa]n|off[\s-]?vocal|original\s*key/i.test(lower)) {
    return 'original-key';
  }
  return 'instrumental';
}

function scoreBeatCandidate(cand: YtSearchCandidate, track: Track): number {
  if (!cand.id || cand.live_status === 'is_live') return -9999;
  const dur = cand.duration ?? 0;
  if (track.duration > 30 && (dur > track.duration * 2.2 || dur > 900 || dur < 40)) {
    return -9999;
  }

  const titleLower = (cand.title || '').toLowerCase();
  const chanLower = (cand.channel || cand.uploader || '').toLowerCase();
  const cleanTitle = cleanSearchTerm(track.title);
  const wantTitleNorm = normalizeCmp(cleanTitle);
  const gotTitleNorm = normalizeCmp(cand.title || '');
  const artistTokens = extractArtistTokens(track);

  let score = 0;

  if (wantTitleNorm.length >= 2 && gotTitleNorm.includes(wantTitleNorm)) {
    score += 110;
  } else if (
    wantTitleNorm.length >= 4 &&
    wantTitleNorm.slice(0, Math.min(8, wantTitleNorm.length)).length >= 4 &&
    gotTitleNorm.includes(wantTitleNorm.slice(0, Math.min(8, wantTitleNorm.length)))
  ) {
    score += 45;
  } else {
    score -= 80;
  }

  if (
    hasTokenMatch(artistTokens, gotTitleNorm) ||
    hasTokenMatch(artistTokens, normalizeCmp(chanLower))
  ) {
    score += 40;
  }

  if (/\b(karaoke|beat|instrumental|off[\s-]?vocal|inst\.?|playback|nhạc nền)\b/i.test(titleLower)) {
    score += 125;
  } else if (/karaoke|beat|backing track/i.test(chanLower)) {
    score += 75;
  } else {
    score -= 90;
  }

  if (/tone\s*g[ốo]c|beat\s*chu[ẩa]n|official\s*inst/i.test(titleLower)) {
    score += 25;
  }

  if (track.duration > 20 && dur > 0) {
    const diff = Math.abs(dur - track.duration);
    if (diff <= 4) score += 130;
    else if (diff <= 10) score += 90;
    else if (diff <= 20) score += 45;
    else score -= 60;
  }

  const rejectTerms = ['medley', 'liên khúc', 'mashup', '1 hour', 'nhạc chế', 'parody', 'reaction', 'remix'];
  for (const kw of rejectTerms) {
    if (titleLower.includes(kw) && !track.title.toLowerCase().includes(kw)) {
      score -= 130;
    }
  }
  if (/\blive\b/i.test(titleLower) && !/\blive\b/i.test(track.title)) {
    score -= 70;
  }

  return score;
}

export async function searchKaraokeBeats(track: Track): Promise<KaraokeBeatCandidate[]> {
  const cached = beatSearchCache.get(track.id);
  if (cached) return cached;

  const primaryArtist = track.artist.split(',')[0].split('&')[0].trim();
  const cleanTitle = cleanSearchTerm(track.title);
  const query = `${cleanTitle} ${primaryArtist} karaoke beat instrumental`.trim();

  const stdout = await execYtDlp(
    [`ytsearch8:${query}`, '--flat-playlist', '--dump-json', '--no-warnings'],
    { timeoutMs: 22000 }
  );

  const candidates: YtSearchCandidate[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as YtSearchCandidate;
      if (parsed.id) candidates.push(parsed);
    } catch {
      // Ignore malformed JSON line
    }
  }

  const scored = candidates
    .map((c) => ({ cand: c, score: scoreBeatCandidate(c, track) }))
    .filter((entry) => entry.score >= 80 && Boolean(entry.cand.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ cand, score }): KaraokeBeatCandidate => {
      const vid = cand.id!;
      const title = cand.title || `${track.title} (Karaoke Beat)`;
      return {
        youtubeId: vid,
        title,
        channel: cand.channel || cand.uploader || 'YouTube Karaoke',
        duration: cand.duration ? Math.round(cand.duration) : track.duration,
        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        tag: classifyBeatTag(title),
        score,
      };
    });

  if (beatSearchCache.size >= 30) {
    const first = beatSearchCache.keys().next().value;
    if (first) beatSearchCache.delete(first);
  }
  beatSearchCache.set(track.id, scored);
  return scored;
}

const BEAT_FORMAT_SELECTOR =
  'bestaudio[protocol=https][ext=m4a]/bestaudio[protocol=https][ext=webm]/bestaudio[protocol=https]';

async function extractDirectBeatStream(youtubeId: string, title: string): Promise<YtStreamInfoJson> {
  const targetUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const args = [targetUrl, '-f', BEAT_FORMAT_SELECTOR, '-j', '--no-playlist', '--no-warnings'];
  const hasCookies = getYouTubeYtDlpCookieArgs().length > 0;

  try {
    const stdout = await execYtDlp(args, { timeoutMs: 25000 });
    const info = JSON.parse(stdout) as YtStreamInfoJson;
    if (!info.url || /\.m3u8(\?|$)/i.test(info.url)) {
      throw new Error(`No direct Beat stream URL for "${title}"`);
    }
    return info;
  } catch (err) {
    if (hasCookies) {
      const stdoutNoCookies = await execYtDlp(args, { timeoutMs: 25000, skipCookies: true });
      const info = JSON.parse(stdoutNoCookies) as YtStreamInfoJson;
      if (!info.url || /\.m3u8(\?|$)/i.test(info.url)) {
        throw new Error(`No direct Beat stream URL for "${title}"`);
      }
      return info;
    }
    throw err;
  }
}

export async function resolveKaraokeBeatStream(
  youtubeId: string,
  title: string
): Promise<StreamResolution> {
  const token = `karaoke_beat_${youtubeId}`;
  const register = (url: string, headers: Record<string, string>) =>
    mediaServer.registerRemoteStream(token, url, headers, 25 * 60 * 1000, async () => {
      beatStreamCache.delete(youtubeId);
      const fresh = await extractDirectBeatStream(youtubeId, title);
      if (!fresh.url) return null;
      const freshHeaders = fresh.http_headers ?? {};
      beatStreamCache.set(youtubeId, {
        streamUrl: fresh.url,
        headers: freshHeaders,
        duration: fresh.duration ? Math.round(fresh.duration) : undefined,
        expiresAt: Date.now() + 25 * 60 * 1000,
      });
      return { url: fresh.url, headers: freshHeaders };
    });

  const cached = beatStreamCache.get(youtubeId);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      url: register(cached.streamUrl, cached.headers),
      isLocal: false,
      youtubeId,
      actualDuration: cached.duration,
    };
  }

  const info = await extractDirectBeatStream(youtubeId, title);
  const headers = info.http_headers ?? {};
  const actualDuration = info.duration ? Math.round(info.duration) : undefined;
  beatStreamCache.set(youtubeId, {
    streamUrl: info.url!,
    headers,
    duration: actualDuration,
    expiresAt: Date.now() + 25 * 60 * 1000,
  });

  return {
    url: register(info.url!, headers),
    isLocal: false,
    youtubeId,
    actualDuration,
  };
}

function medianOfSorted(vals: number[]): number {
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function smoothPitchContourPoints(points: KaraokePitchPoint[]): {
  points: KaraokePitchPoint[];
  medianMidi: number;
} {
  // Suppress isolated single-frame pitch pops (require neighbor support within 1 frame)
  const denoised = points.map((p, i) => {
    if (!p.voiced) return p;
    const prev = points[i - 1];
    const next = points[i + 1];
    const hasSupport = Boolean(prev?.voiced) || Boolean(next?.voiced);
    if (!hasSupport) {
      return { ...p, voiced: false, midi: 0 };
    }
    return p;
  });

  const voicedMidis: number[] = [];
  const smoothed = denoised.map((p, idx) => {
    if (!p.voiced) return p;
    const windowMidis: number[] = [];
    for (let k = Math.max(0, idx - 2); k <= Math.min(denoised.length - 1, idx + 2); k++) {
      if (denoised[k].voiced && denoised[k].midi > 0) {
        windowMidis.push(denoised[k].midi);
      }
    }
    const midi = windowMidis.length > 0 ? Number(medianOfSorted(windowMidis).toFixed(2)) : p.midi;
    voicedMidis.push(midi);
    return { ...p, midi };
  });

  const medianMidi = voicedMidis.length > 0 ? Number(medianOfSorted(voicedMidis).toFixed(2)) : 60;
  return { points: smoothed, medianMidi };
}

export async function extractKaraokePitchContour(
  track: Track,
  sourceUrl: string
): Promise<KaraokePitchContour> {
  const cached = pitchContourCache.get(track.id);
  if (cached && cached.points.length > 0) return cached;

  const ffmpeg = getFfmpegPath();
  const inputArg = resolveFfmpegInput(sourceUrl);
  const SAMPLE_RATE = 16000;
  const HOP_SAMPLES = 800; // 50ms per frame
  const FRAME_SAMPLES = 1024;
  const BYTES_PER_SAMPLE = 4; // f32le

  const rawPoints = await new Promise<KaraokePitchPoint[]>((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputArg,
        '-af',
        'pan=mono|c0=0.5*c0+0.5*c1,highpass=f=160,lowpass=f=1100',
        '-ar',
        String(SAMPLE_RATE),
        '-ac',
        '1',
        '-f',
        'f32le',
        'pipe:1',
      ],
      { windowsHide: true }
    );
    activeKaraokeChildren.add(child);

    let pendingBytes: Buffer<ArrayBufferLike> = Buffer.alloc(0);
    let sampleAcc = new Float32Array(0);
    let frameIndex = 0;
    let stderr = '';
    let settled = false;
    const points: KaraokePitchPoint[] = [];

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        activeKaraokeChildren.delete(child);
        if (points.length > 0) resolve(points);
        else reject(new Error('Pitch extraction timed out'));
      }
    }, 45_000);

    const processAvailableSamples = () => {
      let consumed = 0;
      while (sampleAcc.length - consumed >= FRAME_SAMPLES) {
        const frame = sampleAcc.subarray(consumed, consumed + FRAME_SAMPLES);
        const res = detectPitchYin(frame, SAMPLE_RATE, {
          minFreq: 110,
          maxFreq: 950,
          threshold: 0.17,
          rmsThreshold: 0.012,
        });
        points.push({
          timeMs: frameIndex * 50,
          midi: res.voiced ? Number(res.midi.toFixed(2)) : 0,
          confidence: Number(res.confidence.toFixed(2)),
          voiced: res.voiced,
        });
        frameIndex++;
        consumed += HOP_SAMPLES;
      }
      if (consumed > 0) {
        sampleAcc = sampleAcc.slice(consumed);
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      const combined = pendingBytes.length > 0 ? Buffer.concat([pendingBytes, chunk]) : chunk;
      const usableSamples = Math.floor(combined.length / BYTES_PER_SAMPLE);
      const usableBytes = usableSamples * BYTES_PER_SAMPLE;
      pendingBytes = combined.subarray(usableBytes);

      if (usableSamples > 0) {
        const nextSamples = new Float32Array(sampleAcc.length + usableSamples);
        nextSamples.set(sampleAcc, 0);
        for (let i = 0; i < usableSamples; i++) {
          nextSamples[sampleAcc.length + i] = combined.readFloatLE(i * BYTES_PER_SAMPLE);
        }
        sampleAcc = nextSamples;
        processAvailableSamples();
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        processAvailableSamples();
        if (code === 0 || points.length > 0) {
          resolve(points);
        } else {
          reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
        }
      }
    });
  });

  const { points, medianMidi } = smoothPitchContourPoints(rawPoints);
  const contour: KaraokePitchContour = {
    trackId: track.id,
    hopMs: 50,
    medianMidi,
    points,
  };

  if (pitchContourCache.size >= 25) {
    const first = pitchContourCache.keys().next().value;
    if (first) pitchContourCache.delete(first);
  }
  pitchContourCache.set(track.id, contour);
  return contour;
}

export async function renderKaraokeHdPitch(
  sourceUrl: string,
  trackId: string,
  semitones: number
): Promise<{ url: string }> {
  const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
  if (clamped === 0) {
    return { url: sourceUrl };
  }

  const inputArg = resolveFfmpegInput(sourceUrl);
  const cacheDir = path.join(os.tmpdir(), 'aether-karaoke-cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const safeId = sanitizeFilename(trackId, 'track').slice(0, 28);
  const hash = crypto.createHash('sha1').update(inputArg).digest('hex').slice(0, 12);
  const outPath = path.join(cacheDir, `${safeId}_${hash}_k${clamped}.mp3`);

  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 8192) {
    return { url: mediaServer.getLocalAudioUrl(outPath) };
  }

  const pitchFactor = Math.pow(2, clamped / 12).toFixed(6);
  const ffmpeg = getFfmpegPath();

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        '-y',
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputArg,
        '-af',
        `rubberband=pitch=${pitchFactor}:formant=preserved`,
        '-c:a',
        'libmp3lame',
        '-b:a',
        '256k',
        outPath,
      ],
      { windowsHide: true }
    );
    activeKaraokeChildren.add(child);

    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        activeKaraokeChildren.delete(child);
        reject(new Error('HD tone rendering timed out'));
      }
    }, 90_000);

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 4096) {
          resolve();
        } else {
          reject(new Error(stderr.trim() || `FFmpeg librubberband exited with code ${code}`));
        }
      }
    });
  });

  return { url: mediaServer.getLocalAudioUrl(outPath) };
}

export async function saveKaraokeRecording(
  payload: KaraokeSaveRecordingPayload
): Promise<KaraokeRecordingItem> {
  const bytes = Buffer.from(payload.audioBytes);
  if (bytes.length === 0) {
    throw new Error('Recording buffer is empty');
  }

  const baseDir = libraryStore.getSettings().downloadDir;
  const outDir = path.join(baseDir, 'Karaoke Recordings');
  fs.mkdirSync(outDir, { recursive: true });

  const artistClean = sanitizeFilename(payload.artist, 'Unknown');
  const titleClean = sanitizeFilename(payload.title, 'Karaoke Track');
  const scoreBadge =
    typeof payload.score === 'number' && payload.grade
      ? ` [Karaoke ${payload.grade} ${Math.round(payload.score)}]`
      : ' [Karaoke]';
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = path.join(outDir, `${artistClean} - ${titleClean}${scoreBadge}_${ts}.mp3`);

  const ffmpeg = getFfmpegPath();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        'pipe:0',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '320k',
        outPath,
      ],
      { windowsHide: true }
    );
    activeKaraokeChildren.add(child);

    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        activeKaraokeChildren.delete(child);
        reject(new Error('Recording encoding timed out'));
      }
    }, 60_000);

    child.stdin.on('error', () => {
      // Ignore EPIPE if ffmpeg closes early
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeKaraokeChildren.delete(child);
        if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
          resolve();
        } else {
          reject(new Error(stderr.trim() || `FFmpeg exited with code ${code}`));
        }
      }
    });

    child.stdin.end(bytes);
  });

  try {
    NodeID3.write(
      {
        title: `${payload.title} (Karaoke Cover)`,
        artist: payload.artist,
        album: 'Aether Karaoke Studio',
      },
      outPath
    );
  } catch {
    // Non-fatal ID3 tagging failure
  }

  const item: KaraokeRecordingItem = {
    id: `krec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    trackId: payload.trackId,
    title: payload.title,
    artist: payload.artist,
    filePath: outPath,
    duration: Math.max(1, Math.round(payload.durationSec)),
    score: payload.score,
    grade: payload.grade,
    createdAt: Date.now(),
  };

  libraryStore.addKaraokeRecording(item);
  return item;
}

const KARAOKE_AI_WORKER_PY = `
import argparse
import json
import math
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

os.environ.setdefault("PYTHONIOENCODING", "utf-8")
os.environ.setdefault("PYTHONUTF8", "1")
for _stream in (sys.stdin, sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

_emit_lock = threading.Lock()

def emit(obj):
    line = json.dumps(obj, ensure_ascii=True) + "\\n"
    with _emit_lock:
        sys.stdout.write(line)
        sys.stdout.flush()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ffmpeg", required=True)
    args = parser.parse_args()
    ffmpeg_bin = args.ffmpeg

    import numpy as np
    import torch
    import torchaudio.functional as AF

    cuda_ok = bool(torch.cuda.is_available())
    device = "cuda" if cuda_ok else "cpu"
    device_name = torch.cuda.get_device_name(0) if cuda_ok else "CPU"

    has_roformer = False
    SeparationCancelled = None
    try:
        from huggingface_hub import hf_hub_download
        from bs_roformer_arch import (
            SeparationCancelled as _SepCancelled,
            build_bs_roformer_1297,
            separate_bs_roformer_vocals,
        )
        SeparationCancelled = _SepCancelled
        has_roformer = True
    except Exception:
        hf_hub_download = None
        build_bs_roformer_1297 = None
        separate_bs_roformer_vocals = None
        class _FallbackCancelled(Exception):
            pass
        SeparationCancelled = _FallbackCancelled

    has_demucs = False
    try:
        import demucs.pretrained as dp
        from demucs.apply import apply_model
        has_demucs = True
    except Exception:
        dp = None
        apply_model = None

    has_fcpe = False
    try:
        import torchfcpe
        has_fcpe = True
    except Exception:
        torchfcpe = None

    roformer_model = None
    roformer_failed = False
    demucs_model = None
    fcpe_model = None

    emit({
        "type": "ready",
        "cuda": cuda_ok,
        "device": device_name,
        "hasFcpe": has_fcpe,
        "hasRoformer": has_roformer,
    })

    def ensure_models(req_id, track_id):
        nonlocal roformer_model, roformer_failed, demucs_model, fcpe_model
        if roformer_model is None and not roformer_failed and has_roformer:
            try:
                emit({
                    "type": "progress",
                    "reqId": req_id,
                    "trackId": track_id,
                    "stage": "loading-model",
                    "progress": 12,
                    "message": f"Đang tải/nạp AI BS-RoFormer 1297 ({device_name})...",
                })
                ckpt_path = hf_hub_download(
                    repo_id="Eddycrack864/Music-Source-Separation-Training",
                    filename="model_bs_roformer_ep_317_sdr_12.9755.ckpt",
                )
                ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
                sd = ckpt.get("state_dict", ckpt) if isinstance(ckpt, dict) else ckpt
                cleaned_sd = {
                    (k[7:] if k.startswith("module.") else k): v
                    for k, v in sd.items()
                }
                model = build_bs_roformer_1297()
                model.load_state_dict(cleaned_sd, strict=True)
                roformer_model = model.to(device).eval()
                del ckpt, sd, cleaned_sd
            except Exception as rf_err:
                roformer_failed = True
                roformer_model = None
                sys.stderr.write(f"[KaraokeAI] BS-RoFormer load failed, falling back to HTDemucs: {rf_err}\\n")
                sys.stderr.flush()

        if roformer_model is None and demucs_model is None:
            if not has_demucs:
                raise RuntimeError("Neither BS-RoFormer nor HTDemucs separation backend available")
            emit({
                "type": "progress",
                "reqId": req_id,
                "trackId": track_id,
                "stage": "loading-model",
                "progress": 12,
                "message": f"Đang nạp AI HTDemucs ({device_name})...",
            })
            demucs_model = dp.get_model("htdemucs")
            demucs_model.to(device).eval()

        if has_fcpe and fcpe_model is None:
            fcpe_model = torchfcpe.spawn_bundled_infer_model(device=device)

    def encode_mp3(pcm_tensor, sample_rate, bitrate, final_path):
        part_path = final_path + ".part"
        interleaved = np.ascontiguousarray(pcm_tensor.detach().cpu().numpy().T, dtype=np.float32)
        proc = subprocess.Popen(
            [
                ffmpeg_bin, "-y", "-nostdin", "-hide_banner", "-loglevel", "error",
                "-f", "f32le", "-ar", str(sample_rate), "-ac", "2", "-i", "pipe:0",
                "-c:a", "libmp3lame", "-b:a", bitrate, "-f", "mp3", part_path,
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        )
        _, stderr_bytes = proc.communicate(input=interleaved.tobytes())
        if proc.returncode != 0:
            err_txt = stderr_bytes.decode("utf-8", errors="ignore").strip()
            raise RuntimeError(f"FFmpeg MP3 encode failed ({bitrate}): {err_txt}")
        os.replace(part_path, final_path)

    def extract_pitch_json(vocals_44k, track_id, out_path, separator_tag="bs-roformer-1297"):
        hop_16k = 800  # 50ms per point
        vocals_mono_16k = AF.resample(vocals_44k.mean(dim=0, keepdim=True), 44100, 16000)[0]
        total_16k = vocals_mono_16k.shape[0]
        n_points = max(1, total_16k // hop_16k)

        rms_vals = []
        for idx in range(n_points):
            s = idx * hop_16k
            seg = vocals_mono_16k[s : s + hop_16k]
            rms_vals.append(float(torch.sqrt(torch.mean(seg * seg)).item()) if seg.numel() > 0 else 0.0)

        p90_rms = float(np.percentile(rms_vals, 90)) if len(rms_vals) > 0 else 0.0
        rms_gate = max(0.018, p90_rms * 0.14)

        points = []
        if has_fcpe and fcpe_model is not None:
            with torch.no_grad():
                inp = vocals_mono_16k.to(device).unsqueeze(0).unsqueeze(-1)
                f0 = fcpe_model.infer(
                    inp,
                    sr=16000,
                    decoder_mode="local_argmax",
                    threshold=0.045,
                    f0_min=85.0,
                    f0_max=980.0,
                    interp_uv=False,
                )[0, :, 0].detach().cpu().numpy()

            # FCPE hop is 10ms (160 samples @ 16kHz) -> aggregate 5 frames per 50ms slot
            for idx in range(n_points):
                rms = rms_vals[idx]
                if rms < rms_gate:
                    points.append({"timeMs": idx * 50, "midi": 0.0, "confidence": 0.0, "voiced": False})
                    continue
                slice_hz = f0[idx * 5 : (idx + 1) * 5]
                pos = slice_hz[slice_hz > 75.0]
                if len(pos) >= 3:
                    hz = float(np.median(pos))
                    midi = 69.0 + 12.0 * math.log2(hz / 440.0)
                    conf = round(min(0.99, 0.72 + 0.05 * len(pos)), 2)
                    points.append({"timeMs": idx * 50, "midi": round(midi, 2), "confidence": conf, "voiced": True})
                else:
                    points.append({"timeMs": idx * 50, "midi": 0.0, "confidence": 0.0, "voiced": False})
        else:
            for idx in range(n_points):
                points.append({"timeMs": idx * 50, "midi": 0.0, "confidence": 0.0, "voiced": False})

        # 1. Remove isolated < 2-frame (<100ms) voiced micro-blips
        i = 0
        while i < len(points):
            if points[i]["voiced"]:
                j = i
                while j < len(points) and points[j]["voiced"]:
                    j += 1
                if j - i < 2:
                    for k in range(i, j):
                        points[k]["voiced"] = False
                        points[k]["midi"] = 0.0
                        points[k]["confidence"] = 0.0
                i = j
            else:
                i += 1

        # 2. Bridge single-frame (50ms) consonant dropouts when both sides agree within 2.5 semitones
        for i in range(1, len(points) - 1):
            if not points[i]["voiced"] and points[i - 1]["voiced"] and points[i + 1]["voiced"]:
                if abs(points[i - 1]["midi"] - points[i + 1]["midi"]) <= 2.5:
                    points[i]["voiced"] = True
                    points[i]["midi"] = round((points[i - 1]["midi"] + points[i + 1]["midi"]) * 0.5, 2)
                    points[i]["confidence"] = 0.75

        # 3. Two-pass octave/subharmonic glitch repair
        for _pass in range(2):
            for i in range(len(points)):
                if not points[i]["voiced"]:
                    continue
                left = [points[k]["midi"] for k in range(max(0, i - 4), i) if points[k]["voiced"]]
                right = [points[k]["midi"] for k in range(i + 1, min(len(points), i + 5)) if points[k]["voiced"]]
                if left and right:
                    ref = float(np.median(left + right))
                    diff = points[i]["midi"] - ref
                    if abs(diff) > 6.0:
                        if abs(abs(diff) - 12.0) <= 3.0:
                            points[i]["midi"] = round(points[i]["midi"] - (12.0 if diff > 0 else -12.0), 2)
                        elif abs(float(np.median(left)) - float(np.median(right))) <= 3.0:
                            points[i]["midi"] = round(ref, 2)

        # 4. 5-frame median smoother across voiced frames
        voiced_midis = []
        smoothed = []
        for i, pt in enumerate(points):
            if not pt["voiced"]:
                smoothed.append(pt)
                continue
            win = [points[k]["midi"] for k in range(max(0, i - 2), min(len(points), i + 3)) if points[k]["voiced"] and points[k]["midi"] > 0]
            m = round(float(np.median(win)), 2) if win else pt["midi"]
            voiced_midis.append(m)
            smoothed.append({**pt, "midi": m})

        median_midi = round(float(np.median(voiced_midis)), 2) if voiced_midis else 60.0
        contour = {
            "trackId": track_id,
            "version": 4,
            "separator": separator_tag,
            "hopMs": 50,
            "medianMidi": median_midi,
            "points": smoothed,
        }
        part_json = out_path + ".part"
        with open(part_json, "w", encoding="utf-8") as fp:
            json.dump(contour, fp)
        os.replace(part_json, out_path)

    job_lock = threading.Lock()
    job_cond = threading.Condition(job_lock)
    cancel_event = threading.Event()
    pending_job = None
    eof_flag = False
    active_proc = None

    def abort_active_proc():
        with job_lock:
            p = active_proc
        if p is not None and p.poll() is None:
            try:
                p.terminate()
            except Exception:
                pass

    def reader_thread():
        nonlocal pending_job, eof_flag
        try:
            for raw_line in sys.stdin:
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    req = json.loads(line)
                except Exception:
                    continue
                req_id = req.get("reqId", "")
                cmd = req.get("cmd", "")
                if cmd == "ping":
                    emit({"type": "pong", "reqId": req_id})
                    continue
                if cmd == "cancel":
                    with job_lock:
                        if pending_job is not None:
                            old = pending_job
                            pending_job = None
                            emit({
                                "type": "cancelled",
                                "reqId": old.get("reqId", ""),
                                "trackId": old.get("trackId", ""),
                            })
                        cancel_event.set()
                        job_cond.notify_all()
                    abort_active_proc()
                    continue
                if cmd == "separate":
                    with job_lock:
                        if pending_job is not None:
                            old = pending_job
                            emit({
                                "type": "cancelled",
                                "reqId": old.get("reqId", ""),
                                "trackId": old.get("trackId", ""),
                            })
                        pending_job = req
                        cancel_event.set()
                        job_cond.notify_all()
                    abort_active_proc()
        finally:
            with job_lock:
                eof_flag = True
                cancel_event.set()
                job_cond.notify_all()
            abort_active_proc()

    t_reader = threading.Thread(target=reader_thread, daemon=True)
    t_reader.start()

    while True:
        with job_lock:
            while pending_job is None and not eof_flag:
                job_cond.wait()
            if pending_job is None and eof_flag:
                break
            req = pending_job
            pending_job = None
            cancel_event.clear()

        req_id = req.get("reqId", "")
        track_id = req.get("trackId", "")
        inp = req.get("input", "")
        out_dir = req.get("outDir", "")
        t0 = time.time()

        try:
            os.makedirs(out_dir, exist_ok=True)
            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            ensure_models(req_id, track_id)
            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            emit({
                "type": "progress",
                "reqId": req_id,
                "trackId": track_id,
                "stage": "decoding",
                "progress": 24,
                "message": "Đang giải mã luồng nhạc chuẩn 44.1kHz...",
            })
            dec = subprocess.Popen(
                [
                    ffmpeg_bin, "-nostdin", "-hide_banner", "-loglevel", "error",
                    "-i", inp, "-f", "f32le", "-ac", "2", "-ar", "44100", "pipe:1",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            )
            with job_lock:
                active_proc = dec
            try:
                pcm_bytes, dec_err = dec.communicate()
            finally:
                with job_lock:
                    if active_proc is dec:
                        active_proc = None

            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")
            if dec.returncode != 0 or len(pcm_bytes) < 8192:
                raise RuntimeError(dec_err.decode("utf-8", errors="ignore").strip() or "Decode audio failed")

            arr = np.frombuffer(pcm_bytes, dtype=np.float32)
            samples = (len(arr) // 2) * 2
            stereo = np.array(arr[:samples].reshape(-1, 2).T, dtype=np.float32, copy=True)
            wav = torch.from_numpy(stereo)

            if roformer_model is not None:
                last_pct = 35
                emit({
                    "type": "progress",
                    "reqId": req_id,
                    "trackId": track_id,
                    "stage": "separating",
                    "progress": 35,
                    "message": f"AI BS-RoFormer 1297 đang tách sạch giọng ca sĩ ({device_name})...",
                })
                def on_chunk_prog(frac):
                    nonlocal last_pct
                    if cancel_event.is_set():
                        return
                    pct = 35 + int(frac * 43)
                    if pct >= last_pct + 4 or frac >= 0.99:
                        last_pct = pct
                        emit({
                            "type": "progress",
                            "reqId": req_id,
                            "trackId": track_id,
                            "stage": "separating",
                            "progress": min(78, pct),
                            "message": f"AI BS-RoFormer 1297 đang tách sạch giọng ca sĩ ({device_name})...",
                        })
                vocals_tensor, inst_tensor = separate_bs_roformer_vocals(
                    roformer_model,
                    wav,
                    device,
                    chunk_size=352800,
                    num_overlap=2,
                    use_bf16=cuda_ok,
                    progress_cb=on_chunk_prog,
                    cancel_check=cancel_event.is_set,
                )
                separator_tag = "bs-roformer-1297"
            else:
                emit({
                    "type": "progress",
                    "reqId": req_id,
                    "trackId": track_id,
                    "stage": "separating",
                    "progress": 42,
                    "message": f"AI HTDemucs đang tách giọng ca sĩ ({device_name})...",
                })
                ref = wav.mean(0)
                ref_mean = float(ref.mean().item())
                ref_std = max(float(ref.std().item()), 1e-5)
                wav_norm = ((wav - ref_mean) / ref_std).to(device)

                with torch.no_grad():
                    stems = apply_model(
                        demucs_model,
                        wav_norm.unsqueeze(0),
                        shifts=1,
                        split=True,
                        overlap=0.25,
                        progress=False,
                    )[0]
                    if cuda_ok:
                        torch.cuda.synchronize()
                stems = (stems.cpu() * ref_std) + ref_mean

                vocal_idx = demucs_model.sources.index("vocals")
                vocals_tensor = stems[vocal_idx]
                inst_tensor = torch.zeros_like(vocals_tensor)
                for s_idx in range(stems.shape[0]):
                    if s_idx != vocal_idx:
                        inst_tensor += stems[s_idx]

                del wav_norm, stems
                separator_tag = "htdemucs"

            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            peak = max(float(vocals_tensor.abs().max().item()), float(inst_tensor.abs().max().item()))
            if peak > 0.99:
                scale = 0.98 / peak
                vocals_tensor = vocals_tensor * scale
                inst_tensor = inst_tensor * scale

            if cuda_ok:
                torch.cuda.empty_cache()

            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            emit({
                "type": "progress",
                "reqId": req_id,
                "trackId": track_id,
                "stage": "pitch",
                "progress": 80,
                "message": "AI torchfcpe đang dựng đường Tone gốc sạch...",
            })
            inst_path = os.path.join(out_dir, "instrumental.mp3")
            voc_path = os.path.join(out_dir, "vocals.mp3")
            pitch_path = os.path.join(out_dir, "pitch.json")

            extract_pitch_json(vocals_tensor, track_id, pitch_path, separator_tag)

            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            emit({
                "type": "progress",
                "reqId": req_id,
                "trackId": track_id,
                "stage": "encoding",
                "progress": 92,
                "message": "Đang đóng gói Beat tách lời MP3 HD...",
            })
            with ThreadPoolExecutor(max_workers=2) as pool:
                f1 = pool.submit(encode_mp3, inst_tensor, 44100, "256k", inst_path)
                f2 = pool.submit(encode_mp3, vocals_tensor, 44100, "192k", voc_path)
                f1.result()
                f2.result()

            if cancel_event.is_set():
                raise SeparationCancelled("cancelled")

            elapsed = round(time.time() - t0, 2)
            emit({
                "type": "progress",
                "reqId": req_id,
                "trackId": track_id,
                "stage": "done",
                "progress": 100,
                "message": f"Hoàn tất tách lời AI ({elapsed}s)",
            })
            emit({
                "type": "result",
                "reqId": req_id,
                "trackId": track_id,
                "instrumentalPath": inst_path,
                "vocalsPath": voc_path,
                "pitchPath": pitch_path,
                "deviceUsed": device_name,
                "elapsedSec": elapsed,
            })
        except SeparationCancelled:
            emit({
                "type": "cancelled",
                "reqId": req_id,
                "trackId": track_id,
            })
        except Exception as exc:
            emit({
                "type": "error",
                "reqId": req_id,
                "trackId": track_id,
                "message": str(exc),
            })

if __name__ == "__main__":
    main()
`;

function findPythonExecutable(): string | null {
  if (cachedPythonExe !== undefined) return cachedPythonExe;
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    'python',
    'python3',
    path.join(localAppData, 'Programs', 'Python', 'Python310', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'),
  ].filter(Boolean);

  for (const cmd of candidates) {
    try {
      if (path.isAbsolute(cmd) && !fs.existsSync(cmd)) continue;
      execFileSync(cmd, ['--version'], { stdio: 'ignore', windowsHide: true, timeout: 4000 });
      cachedPythonExe = cmd;
      return cmd;
    } catch {
      // Try next candidate
    }
  }
  cachedPythonExe = null;
  return null;
}

export async function getKaraokeAiStatus(): Promise<KaraokeAiStatus> {
  if (cachedAiStatus) return cachedAiStatus;

  const py = findPythonExecutable();
  if (!py) {
    cachedAiStatus = {
      available: false,
      device: 'CPU DSP',
      cuda: false,
      hasDemucs: false,
      hasFcpe: false,
      modelLabel: 'Dual-Band DSP Fallback',
      reason: 'Python 3 not found on system',
    };
    return cachedAiStatus;
  }

  try {
    const probeCode = [
      'import json',
      'cuda = False; dev = "CPU"; has_demucs = False; has_fcpe = False; has_einops = False; has_hf = False',
      'try:',
      '  import torch; cuda = bool(torch.cuda.is_available()); dev = torch.cuda.get_device_name(0) if cuda else "CPU"',
      'except Exception: pass',
      'try:',
      '  import einops; has_einops = True',
      'except Exception: pass',
      'try:',
      '  import huggingface_hub; has_hf = True',
      'except Exception: pass',
      'try:',
      '  import demucs; has_demucs = True',
      'except Exception: pass',
      'try:',
      '  import torchfcpe; has_fcpe = True',
      'except Exception: pass',
      'print(json.dumps({"cuda": cuda, "device": dev, "hasDemucs": has_demucs, "hasFcpe": has_fcpe, "hasEinops": has_einops, "hasHf": has_hf}))',
    ].join('\n');

    const stdout = execFileSync(py, ['-c', probeCode], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12_000,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    const parsed = JSON.parse(stdout.trim()) as {
      cuda?: boolean;
      device?: string;
      hasDemucs?: boolean;
      hasFcpe?: boolean;
      hasEinops?: boolean;
      hasHf?: boolean;
    };
    const hasRoformer = Boolean(parsed.hasEinops && parsed.hasHf);
    const hasDemucs = Boolean(parsed.hasDemucs);
    const available = hasRoformer || hasDemucs;
    const device = parsed.device || 'CPU';
    const hasFcpe = Boolean(parsed.hasFcpe);
    const engineName = hasRoformer ? 'BS-RoFormer 1297' : 'HTDemucs';
    cachedAiStatus = {
      available,
      pythonPath: py,
      device,
      cuda: Boolean(parsed.cuda),
      hasDemucs: available,
      hasFcpe,
      modelLabel: available
        ? `${engineName}${hasFcpe ? ' + torchfcpe' : ''} (${parsed.cuda ? device : 'CPU'})`
        : 'Dual-Band DSP Fallback',
      reason: available ? undefined : 'Neither BS-RoFormer deps (einops/huggingface_hub) nor demucs installed',
    };
    return cachedAiStatus;
  } catch (err) {
    cachedAiStatus = {
      available: false,
      pythonPath: py,
      device: 'CPU',
      cuda: false,
      hasDemucs: false,
      hasFcpe: false,
      modelLabel: 'Dual-Band DSP Fallback',
      reason: err instanceof Error ? err.message : 'Python probe error',
    };
    return cachedAiStatus;
  }
}

async function ensureAiWorkerProcess(): Promise<void> {
  if (aiWorkerProc && !aiWorkerProc.killed && aiWorkerReadyPromise) {
    return aiWorkerReadyPromise;
  }

  const status = await getKaraokeAiStatus();
  if (!status.available || !status.pythonPath) {
    throw new Error(status.reason || 'AI vocal separation runtime unavailable');
  }

  const binDir = path.join(app.getPath('appData'), 'aether-music', 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const roformerPath = path.join(binDir, 'bs_roformer_arch.py');
  const trimmedRoformer = BS_ROFORMER_ARCH_PY.trimStart();
  const existingRoformer = fs.existsSync(roformerPath) ? fs.readFileSync(roformerPath, 'utf8') : '';
  if (existingRoformer !== trimmedRoformer) {
    fs.writeFileSync(roformerPath, trimmedRoformer, 'utf8');
  }
  const scriptPath = path.join(binDir, 'karaoke_ai_worker.py');
  const trimmedScript = KARAOKE_AI_WORKER_PY.trimStart();
  const existing = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf8') : '';
  if (existing !== trimmedScript) {
    fs.writeFileSync(scriptPath, trimmedScript, 'utf8');
  }

  const ffmpeg = getFfmpegPath();
  const child = spawn(status.pythonPath, [scriptPath, '--ffmpeg', ffmpeg], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  aiWorkerProc = child;

  aiWorkerReadyPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let stderrBuf = '';

    const readyTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('AI worker startup timed out'));
      }
    }, 30_000);

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed.startsWith('{')) return;
      try {
        const msg = JSON.parse(trimmed) as {
          type?: string;
          reqId?: string;
          trackId?: string;
          stage?: KaraokeAiProgressEvent['stage'];
          progress?: number;
          message?: string;
          instrumentalPath?: string;
          vocalsPath?: string;
          pitchPath?: string;
          deviceUsed?: string;
          elapsedSec?: number;
        };

        if (msg.type === 'ready' && !settled) {
          settled = true;
          clearTimeout(readyTimer);
          resolve();
          return;
        }

        if (msg.type === 'progress' && msg.trackId && msg.stage) {
          emitAiProgress({
            trackId: msg.trackId,
            stage: msg.stage,
            progress: msg.progress ?? 0,
            message: msg.message ?? '',
          });
          return;
        }

        if (msg.type === 'result' && msg.reqId) {
          const pending = aiPendingReqs.get(msg.reqId);
          if (pending && msg.instrumentalPath && msg.vocalsPath && msg.pitchPath) {
            aiPendingReqs.delete(msg.reqId);
            pending.resolve({
              instrumentalPath: msg.instrumentalPath,
              vocalsPath: msg.vocalsPath,
              pitchPath: msg.pitchPath,
              deviceUsed: msg.deviceUsed || 'GPU',
              elapsedSec: msg.elapsedSec ?? 0,
            });
          }
          return;
        }

        if (msg.type === 'cancelled' && msg.reqId) {
          const pending = aiPendingReqs.get(msg.reqId);
          if (pending) {
            aiPendingReqs.delete(msg.reqId);
            pending.reject(new Error('AI_CANCELLED'));
          }
          return;
        }

        if (msg.type === 'error' && msg.reqId) {
          const pending = aiPendingReqs.get(msg.reqId);
          if (pending) {
            aiPendingReqs.delete(msg.reqId);
            emitAiProgress({
              trackId: pending.trackId,
              stage: 'error',
              progress: 0,
              message: msg.message || 'AI separation error',
            });
            pending.reject(new Error(msg.message || 'AI separation error'));
          }
        }
      } catch {
        // Ignore non-JSON log lines
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-2000);
    });

    child.on('exit', (code) => {
      if (aiWorkerProc === child) {
        aiWorkerProc = null;
        aiWorkerReadyPromise = null;
      }
      if (!settled) {
        settled = true;
        clearTimeout(readyTimer);
        reject(new Error(stderrBuf.trim() || `AI worker exited (${code})`));
      }
      for (const [reqId, pending] of aiPendingReqs.entries()) {
        aiPendingReqs.delete(reqId);
        pending.reject(new Error(stderrBuf.trim() || `AI worker closed unexpectedly (${code})`));
      }
    });
  });

  return aiWorkerReadyPromise;
}

export function cancelKaraokeAiSeparation(): void {
  if (aiWorkerProc && aiWorkerProc.stdin && !aiWorkerProc.killed) {
    try {
      aiWorkerProc.stdin.write(JSON.stringify({ cmd: 'cancel' }) + '\n');
    } catch {
      // Ignore closed stdin
    }
  }
  for (const [reqId, pending] of aiPendingReqs.entries()) {
    aiPendingReqs.delete(reqId);
    pending.reject(new Error('AI_CANCELLED'));
  }
}

export async function separateKaraokeAiStems(
  track: Track,
  sourceUrl: string,
  force = false
): Promise<KaraokeAiSeparationResult> {
  // Reject mismatched proxy stream URLs immediately before reading cache or starting AI GPU work
  try {
    const parsedUrl = new URL(sourceUrl);
    if (parsedUrl.hostname === '127.0.0.1' && parsedUrl.pathname === '/stream') {
      const token = parsedUrl.searchParams.get('token') || '';
      if (token !== track.id) {
        throw new Error(`AI_TRACK_MISMATCH: Stream token "${token}" does not match track "${track.id}"`);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('AI_TRACK_MISMATCH')) {
      throw err;
    }
  }

  const existing = !force ? inFlightAiSeparations.get(track.id) : undefined;
  if (existing) return existing;

  const job = (async (): Promise<KaraokeAiSeparationResult> => {
    const cacheKey = crypto
      .createHash('sha1')
      .update(`${track.id}|${track.title}|${track.artist}`)
      .digest('hex')
      .slice(0, 16);
    const cacheDir = path.join(app.getPath('appData'), 'aether-music', 'karaoke-stems', cacheKey);
    const instPath = path.join(cacheDir, 'instrumental.mp3');
    const vocPath = path.join(cacheDir, 'vocals.mp3');
    const pitchPath = path.join(cacheDir, 'pitch.json');

    if (
      !force &&
      fs.existsSync(instPath) &&
      fs.statSync(instPath).size > 16_384 &&
      fs.existsSync(vocPath) &&
      fs.statSync(vocPath).size > 8_192 &&
      fs.existsSync(pitchPath)
    ) {
      try {
        const pitchContour = JSON.parse(fs.readFileSync(pitchPath, 'utf8')) as KaraokePitchContour;
        if (
          pitchContour.version === 4 &&
          Array.isArray(pitchContour.points) &&
          pitchContour.points.length > 0
        ) {
          pitchContour.trackId = track.id;
          pitchContourCache.set(track.id, pitchContour);
          return {
            trackId: track.id,
            instrumentalUrl: mediaServer.getLocalAudioUrl(instPath),
            vocalsUrl: mediaServer.getLocalAudioUrl(vocPath),
            instrumentalPath: instPath,
            vocalsPath: vocPath,
            pitchContour,
            deviceUsed: 'Cached AI Stems',
            cached: true,
            elapsedSec: 0,
          };
        }
      } catch {
        // Recompute stems & pitch contour if cached pitch.json is unreadable
      }
    }

    emitAiProgress({
      trackId: track.id,
      stage: 'starting',
      progress: 5,
      message: 'Đang khởi động AI tách lời...',
    });

    await ensureAiWorkerProcess();
    if (!aiWorkerProc || !aiWorkerProc.stdin || aiWorkerProc.killed) {
      throw new Error('AI worker process unavailable');
    }

    const inputArg = resolveFfmpegInput(sourceUrl);
    const reqId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Cancel any stale pending separation for older tracks before queuing this track
    for (const [oldReqId, oldPending] of aiPendingReqs.entries()) {
      if (oldPending.trackId !== track.id) {
        aiPendingReqs.delete(oldReqId);
        oldPending.reject(new Error('AI_CANCELLED'));
      }
    }

    const workerResult = await new Promise<{
      instrumentalPath: string;
      vocalsPath: string;
      pitchPath: string;
      deviceUsed: string;
      elapsedSec: number;
    }>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (aiPendingReqs.delete(reqId)) {
          reject(new Error('AI vocal separation timed out'));
        }
      }, 300_000);

      aiPendingReqs.set(reqId, {
        trackId: track.id,
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      aiWorkerProc!.stdin!.write(
        JSON.stringify({
          cmd: 'separate',
          reqId,
          trackId: track.id,
          input: inputArg,
          outDir: cacheDir,
        }) + '\n'
      );
    });

    let pitchContour: KaraokePitchContour = {
      trackId: track.id,
      hopMs: 50,
      medianMidi: 60,
      points: [],
    };
    try {
      pitchContour = JSON.parse(fs.readFileSync(workerResult.pitchPath, 'utf8')) as KaraokePitchContour;
    } catch {
      // Fallback to YIN on clean vocals stem if pitch JSON empty
    }
    const hasFcpePoints = pitchContour.points.some((p) => p.voiced);
    if (!hasFcpePoints) {
      pitchContour = await extractKaraokePitchContour(
        { ...track, id: `${track.id}_vocals` },
        workerResult.vocalsPath
      );
      pitchContour.trackId = track.id;
      pitchContour.version = 4;
      try {
        const part = `${workerResult.pitchPath}.part`;
        fs.writeFileSync(part, JSON.stringify(pitchContour), 'utf8');
        fs.renameSync(part, workerResult.pitchPath);
      } catch {
        // Non-fatal cache metadata write failure
      }
    } else {
      pitchContour.trackId = track.id;
      pitchContour.version = pitchContour.version ?? 4;
    }
    pitchContourCache.set(track.id, pitchContour);

    return {
      trackId: track.id,
      instrumentalUrl: mediaServer.getLocalAudioUrl(workerResult.instrumentalPath),
      vocalsUrl: mediaServer.getLocalAudioUrl(workerResult.vocalsPath),
      instrumentalPath: workerResult.instrumentalPath,
      vocalsPath: workerResult.vocalsPath,
      pitchContour,
      deviceUsed: workerResult.deviceUsed,
      cached: false,
      elapsedSec: workerResult.elapsedSec,
    };
  })().finally(() => {
    if (inFlightAiSeparations.get(track.id) === job) {
      inFlightAiSeparations.delete(track.id);
    }
  });

  inFlightAiSeparations.set(track.id, job);
  return job;
}
