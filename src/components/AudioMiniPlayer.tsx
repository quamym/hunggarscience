'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import audioOverviewsSeed from '../../seed/vol-1-no-sash/audio_overviews.json';

export interface NotebookLmTrack {
  key: string;
  title: string;
  durationLabel: string;
}

export const NOTEBOOKLM_AUDIO_TRACKS: NotebookLmTrack[] = audioOverviewsSeed.overviews.map((o) => ({
  key: o.overview_id,
  title: o.title,
  durationLabel: o.duration_formatted,
}));

const STORAGE_PREFIX = 'qmma_audio_pos_';

export default function AudioMiniPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 1.25 | 1.5>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);

  const activeTrack = NOTEBOOKLM_AUDIO_TRACKS[trackIndex];

  const loadAndPlayTrack = useCallback(
    async (idx: number, overrideStartSec?: number) => {
      const target = NOTEBOOKLM_AUDIO_TRACKS[idx];
      if (!target || !audioRef.current) return;
      setTrackIndex(idx);
      setErrorMsg(null);
      setLoadingUrl(true);

      try {
        const res = await fetch(`/api/curriculum/audio/${encodeURIComponent(target.key)}`);
        const data = (await res.json()) as { signedUrl?: string; error?: string };
        if (!res.ok || !data.signedUrl) {
          setErrorMsg(data.error || 'Audio track unavailable yet');
          setPlaying(false);
          return;
        }

        const audio = audioRef.current;
        audio.src = data.signedUrl;
        audio.playbackRate = speed;

        const saved =
          overrideStartSec ??
          Number(window.localStorage.getItem(`${STORAGE_PREFIX}${target.key}`) || '0');
        audio.onloadedmetadata = () => {
          if (saved > 0 && saved < audio.duration) {
            audio.currentTime = saved;
          }
          setDuration(audio.duration || 0);
        };

        await audio.play();
        setPlaying(true);
      } catch {
        setErrorMsg('Unable to stream audio overview');
        setPlaying(false);
      } finally {
        setLoadingUrl(false);
      }
    },
    [speed]
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ trackKey?: string; startSec?: number }>).detail;
      if (!detail?.trackKey) return;
      const idx = NOTEBOOKLM_AUDIO_TRACKS.findIndex((t) => t.key === detail.trackKey);
      if (idx >= 0) {
        void loadAndPlayTrack(idx, detail.startSec ?? 0);
      }
    };
    window.addEventListener('qmma:play-audio', handler);
    return () => window.removeEventListener('qmma:play-audio', handler);
  }, [loadAndPlayTrack]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !activeTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: activeTrack.title,
      artist: 'QMMA Hung Gar Learning Center',
      album: 'Vol 1: No Sash Audio Overviews',
      artwork: [{ src: '/brand/tiger-crane-seal.png', sizes: '192x192', type: 'image/png' }],
    });
    navigator.mediaSession.setActionHandler('play', () => void togglePlay(true));
    navigator.mediaSession.setActionHandler('pause', () => void togglePlay(false));
    navigator.mediaSession.setActionHandler('seekbackward', () => skipBy(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => skipBy(15));
  }, [activeTrack]);

  async function togglePlay(forcePlay?: boolean) {
    const audio = audioRef.current;
    if (!audio) return;
    const shouldPlay = forcePlay ?? !playing;

    if (shouldPlay) {
      if (!audio.src) {
        await loadAndPlayTrack(trackIndex);
        return;
      }
      await audio.play();
      setPlaying(true);
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  function skipBy(deltaSeconds: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration || 99999, audio.currentTime + deltaSeconds));
  }

  function cycleSpeed() {
    const next: 1 | 1.25 | 1.5 = speed === 1 ? 1.25 : speed === 1.25 ? 1.5 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }

  function formatSec(sec: number): string {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-inkborder bg-sumi-ebony text-xuan-card shadow-lg">
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio) return;
          setCurrentTime(audio.currentTime);
          window.localStorage.setItem(
            `${STORAGE_PREFIX}${activeTrack.key}`,
            String(Math.floor(audio.currentTime))
          );
        }}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setErrorMsg('Audio stream not uploaded to R2 yet');
        }}
      />

      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Headphones className="h-5 w-5 shrink-0 text-brass" />
          <div className="min-w-0">
            <select
              aria-label="Select NotebookLM Audio Track"
              value={trackIndex}
              onChange={(e) => void loadAndPlayTrack(Number(e.target.value))}
              className="w-full max-w-[230px] truncate rounded bg-sumi px-2 py-0.5 text-xs font-semibold text-xuan-card sm:max-w-xs"
            >
              {NOTEBOOKLM_AUDIO_TRACKS.map((t, i) => (
                <option key={t.key} value={i}>
                  {t.title} ({t.durationLabel})
                </option>
              ))}
            </select>
            <p className="truncate font-mono text-[11px] text-xuan-card/70">
              {errorMsg ? errorMsg : `${formatSec(currentTime)} / ${formatSec(duration)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => skipBy(-15)}
            aria-label="Back 15 seconds"
            className="rounded p-2 text-xuan-card/80 hover:bg-sumi hover:text-xuan-card"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={loadingUrl}
            onClick={() => void togglePlay()}
            aria-label={playing ? 'Pause audio' : 'Play audio'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-cinnabar text-xuan-card transition hover:bg-cinnabar-dark disabled:opacity-50"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 pl-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => skipBy(15)}
            aria-label="Forward 15 seconds"
            className="rounded p-2 text-xuan-card/80 hover:bg-sumi hover:text-xuan-card"
          >
            <RotateCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            className="ml-1 rounded border border-xuan-card/20 px-2 py-1 font-mono text-xs font-semibold text-brass hover:bg-sumi"
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
