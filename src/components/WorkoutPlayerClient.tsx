'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Headphones,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Wind,
} from 'lucide-react';
import type { GeneratedWorkout, WorkoutBlock } from '@/engine/types';

interface WorkoutPlayerProps {
  sessionId: string;
  initialMode: 'MODE_A' | 'MODE_B';
  initialCreditStatus: string;
  initialWorkout: GeneratedWorkout;
}

const PHASE_NAMES: Record<number, string> = {
  1: 'Phase 1: Joint Prep & Vagal Breathwork',
  2: 'Phase 2: Neural Footwork & Coordination',
  3: 'Phase 3: Stance & Structural Isometrics',
  4: 'Phase 4: Strike, Bridge & Taolu Synthesis',
  5: 'Phase 5: Power & Bone Loading (Da Sam Sing)',
  6: 'Phase 6: Metabolic Conditioning',
  7: 'Phase 7: PNF CRAC & 1:2 Vagal Recovery',
};

export default function WorkoutPlayerClient({
  sessionId,
  initialMode,
  initialCreditStatus,
  initialWorkout,
}: WorkoutPlayerProps) {
  const storageKey = `qmma_workout_state_${sessionId}`;

  const [workout, setWorkout] = useState<GeneratedWorkout>(initialWorkout);
  const [mode, setMode] = useState<'MODE_A' | 'MODE_B'>(initialMode);
  const [activeIndex, setActiveIndex] = useState(0);
  const [checkedPhases, setCheckedPhases] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(
    initialWorkout.blocks[0]?.targetSeconds ?? 180
  );
  const [totalElapsedSec, setTotalElapsedSec] = useState(0);
  const [breathPacerOn, setBreathPacerOn] = useState(true);
  const [breathTick, setBreathTick] = useState(0); // 12s cycle: 0..3 Inhale (4s), 4..11 Exhale (8s)
  const [swappingBlockId, setSwappingBlockId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loggedOutcome, setLoggedOutcome] = useState<{
    creditStatus: string;
    completionPct: number;
  } | null>(
    initialCreditStatus !== 'IN_PROGRESS'
      ? { creditStatus: initialCreditStatus, completionPct: 100 }
      : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const blocks = workout.blocks ?? [];
  const currentBlock: WorkoutBlock | undefined = blocks[activeIndex];

  const scheduledPhases = useMemo(
    () => Array.from(new Set(blocks.map((b) => b.phaseIndex))).sort((a, b) => a - b),
    [blocks]
  );
  const completionPct = useMemo(() => {
    if (scheduledPhases.length === 0) return 0;
    return Math.round((checkedPhases.length / scheduledPhases.length) * 100);
  }, [checkedPhases, scheduledPhases]);

  // Hydrate resilient localStorage state on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        activeIndex?: number;
        checkedPhases?: number[];
        totalElapsedSec?: number;
        mode?: 'MODE_A' | 'MODE_B';
      };
      if (typeof saved.activeIndex === 'number' && saved.activeIndex < blocks.length) {
        setActiveIndex(saved.activeIndex);
        setSecondsLeft(blocks[saved.activeIndex]?.targetSeconds ?? 180);
      }
      if (Array.isArray(saved.checkedPhases)) setCheckedPhases(saved.checkedPhases);
      if (typeof saved.totalElapsedSec === 'number') setTotalElapsedSec(saved.totalElapsedSec);
      if (saved.mode) setMode(saved.mode);
    } catch {
      // Ignore corrupt local state
    }
  }, [storageKey, blocks.length]);

  // Persist local state on interaction/ticks
  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ activeIndex, checkedPhases, totalElapsedSec, mode })
      );
    } catch {
      // Non-fatal
    }
  }, [storageKey, activeIndex, checkedPhases, totalElapsedSec, mode]);

  // 1s Mode A Timer & 1:2 Breath Pacer
  useEffect(() => {
    if (!running || loggedOutcome) return;
    const id = window.setInterval(() => {
      setTotalElapsedSec((s) => s + 1);
      setBreathTick((t) => (t + 1) % 12);
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, loggedOutcome]);

  function togglePhaseCheck(phaseIndex: number) {
    setCheckedPhases((prev) =>
      prev.includes(phaseIndex) ? prev.filter((p) => p !== phaseIndex) : [...prev, phaseIndex]
    );
  }

  function advanceBlock(markCurrentDone: boolean) {
    if (markCurrentDone && currentBlock && !checkedPhases.includes(currentBlock.phaseIndex)) {
      setCheckedPhases((prev) => [...prev, currentBlock.phaseIndex]);
    }
    if (activeIndex + 1 < blocks.length) {
      const nextIdx = activeIndex + 1;
      setActiveIndex(nextIdx);
      setSecondsLeft(blocks[nextIdx].targetSeconds);
    } else {
      setRunning(false);
    }
  }

  async function handleSwapDrill(blockId: string) {
    setErrorMsg(null);
    setSwappingBlockId(blockId);
    try {
      const res = await fetch(`/api/workouts/${encodeURIComponent(sessionId)}/complete`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'swap', targetBlockId: blockId }),
      });
      const data = (await res.json()) as { workout?: GeneratedWorkout; error?: string };
      if (!res.ok || !data.workout) {
        setErrorMsg(data.error || 'No eligible safe swap found');
        return;
      }
      setWorkout(data.workout);
    } catch {
      setErrorMsg('Failed to swap drill');
    } finally {
      setSwappingBlockId(null);
    }
  }

  async function handleFinishWorkout(markAll = false) {
    setErrorMsg(null);
    setSubmitting(true);
    const phasesToSubmit = markAll ? scheduledPhases : checkedPhases;
    try {
      const res = await fetch(`/api/workouts/${encodeURIComponent(sessionId)}/complete`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          completedPhaseIndices: phasesToSubmit,
          actualDurationSeconds: totalElapsedSec,
        }),
      });
      const data = (await res.json()) as {
        creditStatus?: string;
        completionPct?: number;
        error?: string;
      };
      if (!res.ok || !data.creditStatus) {
        setErrorMsg(data.error || 'Failed to log workout');
        return;
      }
      window.localStorage.removeItem(storageKey);
      setLoggedOutcome({
        creditStatus: data.creditStatus,
        completionPct: data.completionPct ?? completionPct,
      });
    } catch {
      setErrorMsg('Network error saving workout');
    } finally {
      setSubmitting(false);
    }
  }

  function playAudioCue(overviewId: string, startSec: number) {
    window.dispatchEvent(
      new CustomEvent('qmma:play-audio', { detail: { trackKey: overviewId, startSec } })
    );
  }

  function formatClock(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  if (loggedOutcome) {
    const earned = loggedOutcome.creditStatus === 'STREAK_ELIGIBLE';
    return (
      <div className="qmma-card mx-auto max-w-xl p-8 text-center">
        <CheckCircle2 className={`mx-auto mb-3 h-12 w-12 ${earned ? 'text-jade' : 'text-brass'}`} />
        <h1 className="font-serif text-2xl font-bold">
          {earned ? 'Workout Complete — Streak Credit Earned!' : 'Partial Session Logged'}
        </h1>
        <p className="mt-2 text-sm text-sumi-muted">
          Completion: <strong>{loggedOutcome.completionPct}%</strong> ({earned ? '>= 75% threshold met' : '< 75% partial credit only'}).
        </p>
        <Link href="/app/today" className="qmma-btn-primary mt-6">
          Return to Today Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Mode Toggle & Safety Banners */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
            {workout.effectiveDurationMinutes}-Min Session • {checkedPhases.length}/
            {scheduledPhases.length} Phases ({completionPct}%)
          </p>
          <h1 className="font-serif text-xl font-bold">Hung Gar Training Session</h1>
        </div>

        <div className="flex rounded-lg border border-inkborder bg-xuan-card p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode('MODE_A')}
            className={`rounded-md px-3 py-1.5 ${
              mode === 'MODE_A' ? 'bg-sumi-ebony text-xuan-card' : 'text-sumi-muted'
            }`}
          >
            Mode A: Timer
          </button>
          <button
            type="button"
            onClick={() => setMode('MODE_B')}
            className={`rounded-md px-3 py-1.5 ${
              mode === 'MODE_B' ? 'bg-cinnabar text-xuan-card' : 'text-sumi-muted'
            }`}
          >
            Mode B: Card
          </button>
        </div>
      </div>

      {workout.safetyBanners.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-brass/50 bg-brass/10 p-3 text-xs text-sumi">
          {workout.safetyBanners.map((banner, i) => (
            <p key={i} className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-cinnabar" />
              <span>{banner}</span>
            </p>
          ))}
        </div>
      )}

      {errorMsg && (
        <p className="rounded-lg border border-cinnabar/40 bg-cinnabar/10 p-3 text-xs text-cinnabar">
          {errorMsg}
        </p>
      )}

      {/* MODE A: Dark Sumi Ebony Guided Player */}
      {mode === 'MODE_A' && currentBlock && (
        <div className="rounded-2xl bg-sumi-ebony p-6 text-xuan-card shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-brass">
              {PHASE_NAMES[currentBlock.phaseIndex] || `Phase ${currentBlock.phaseIndex}`}
            </span>
            <span className="font-mono text-xs text-xuan-card/70">
              Block {activeIndex + 1} / {blocks.length}
            </span>
          </div>

          <div className="my-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-brass">{currentBlock.techniqueId}</p>
              <h2 className="font-serif text-2xl font-bold">{currentBlock.title}</h2>
              <p className="mt-1 text-xs text-xuan-card/75">
                {currentBlock.prescription.cadenceNote}
                {currentBlock.prescription.isometricHoldSec
                  ? ` • Hold <= ${currentBlock.prescription.isometricHoldSec}s`
                  : ''}
                {currentBlock.prescription.daSamSingCycles
                  ? ` • ${currentBlock.prescription.daSamSingCycles} cycles`
                  : ''}
              </p>
            </div>

            <div className="text-right">
              <p className="font-mono text-4xl font-bold tracking-tight text-xuan-card">
                {formatClock(secondsLeft)}
              </p>
            </div>
          </div>

          {/* Day-1 AUDIO_CUE_CARD Fallback (Zero Broken <video> Placeholders) */}
          <div className="rounded-xl border border-white/15 bg-sumi p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-brass">
              Form &amp; Execution Cues
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-xuan-card/90">
              {currentBlock.cueSummary.map((cue, i) => (
                <li key={i}>{cue}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() =>
                playAudioCue(
                  currentBlock.fallbackAudioRef.overviewId,
                  currentBlock.fallbackAudioRef.startSec
                )
              }
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-brass/40 px-3 py-1.5 text-xs font-semibold text-brass hover:bg-white/5"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>Play {currentBlock.fallbackAudioRef.label}</span>
            </button>
          </div>

          {/* 1:2 Breathing Pacer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Wind className={`h-5 w-5 ${breathTick < 4 ? 'text-jade' : 'text-brass'}`} />
              <span className="text-xs font-semibold uppercase tracking-wide">
                1:2 Breathing Pacer:{' '}
                {breathPacerOn
                  ? breathTick < 4
                    ? `INHALE (${4 - breathTick}s)`
                    : `EXHALE (${12 - breathTick}s)`
                  : 'OFF'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBreathPacerOn(!breathPacerOn)}
              className="text-xs underline text-xuan-card/70"
            >
              {breathPacerOn ? 'Mute Pacer' : 'Enable Pacer'}
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRunning(!running)}
                className="qmma-btn-primary gap-2"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{running ? 'Pause' : 'Begin Timer'}</span>
              </button>

              {currentBlock.swapEligible && (
                <button
                  type="button"
                  disabled={swappingBlockId === currentBlock.blockId}
                  onClick={() => void handleSwapDrill(currentBlock.blockId)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-xuan-card hover:bg-white/10"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{swappingBlockId === currentBlock.blockId ? 'Swapping...' : 'Swap Drill'}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => advanceBlock(true)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-jade px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              <SkipForward className="h-4 w-4" />
              <span>{activeIndex + 1 < blocks.length ? 'Done & Next Block' : 'Check Final Phase'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE B: Clean Scrollable Workout Card */}
      {mode === 'MODE_B' && (
        <div className="space-y-3">
          {blocks.map((block) => {
            const done = checkedPhases.includes(block.phaseIndex);
            return (
              <div key={block.blockId} className="qmma-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => togglePhaseCheck(block.phaseIndex)}
                      className="mt-1 h-5 w-5 accent-cinnabar"
                    />
                    <div>
                      <p className="text-xs font-semibold uppercase text-cinnabar">
                        {PHASE_NAMES[block.phaseIndex] || `Phase ${block.phaseIndex}`} •{' '}
                        {Math.round(block.targetSeconds / 60)}m
                      </p>
                      <h3 className="font-serif text-lg font-bold text-sumi">
                        {block.techniqueId}: {block.title}
                      </h3>
                      <p className="text-xs text-sumi-muted">{block.prescription.cadenceNote}</p>
                      <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-sumi-muted">
                        {block.cueSummary.map((cue, idx) => (
                          <li key={idx}>{cue}</li>
                        ))}
                      </ul>
                    </div>
                  </label>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        playAudioCue(block.fallbackAudioRef.overviewId, block.fallbackAudioRef.startSec)
                      }
                      className="inline-flex items-center gap-1 rounded border border-inkborder px-2.5 py-1 text-xs font-medium hover:bg-xuan"
                    >
                      <Headphones className="h-3 w-3 text-brass" />
                      <span>Audio</span>
                    </button>

                    {block.swapEligible && (
                      <button
                        type="button"
                        disabled={swappingBlockId === block.blockId}
                        onClick={() => void handleSwapDrill(block.blockId)}
                        className="inline-flex items-center gap-1 rounded border border-inkborder px-2.5 py-1 text-xs font-medium text-sumi-muted hover:bg-xuan"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Swap</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Session Completion Footer */}
      <div className="qmma-card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-xs text-sumi-muted">
          Complete <strong>&gt;= 75%</strong> of scheduled phases ({completionPct}% checked) to earn
          weekly streak credit.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleFinishWorkout(false)}
            className="qmma-btn-secondary"
          >
            {submitting ? 'Saving...' : `Log Session (${completionPct}%)`}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleFinishWorkout(true)}
            className="qmma-btn-primary"
          >
            Mark All &amp; Finish
          </button>
        </div>
      </div>
    </div>
  );
}
