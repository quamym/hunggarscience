'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Headphones,
  ListChecks,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import TechniqueBiomechButton from '@/components/TechniqueBiomechButton';
import VisualAidFigure from '@/components/VisualAidFigure';
import { getPhaseVisual, getTechniqueVisual } from '@/lib/techniqueVisuals';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import {
  deriveCompletedPhaseIndices,
  migrateSavedWorkoutCompletionState,
  toggleBlockCompletion,
  togglePhaseCompletion,
} from '@/lib/workouts/technique-progress';
import type { GeneratedWorkout, WorkoutBlock } from '@/engine/types';

interface WorkoutPlayerProps {
  sessionId: string;
  initialMode: 'MODE_A' | 'MODE_B';
  initialCreditStatus: string;
  initialWorkout: GeneratedWorkout;
}

const PHASE_NAMES: Record<number, string> = {
  1: 'Phase 1: Salute, Joint CARs & Ukemi Warm-Up',
  2: 'Phase 2: Rooted Stances & Spatial Footwork',
  3: 'Phase 3: Strikes, Bridges & Southern Kicks',
  4: 'Phase 4: Haptics, Pad Engines & Intercept Combos',
  5: 'Phase 5: Classical Taolu (Lau Gar Kuen)',
  6: 'Phase 6: Osteogenic Bone, Bag & Core Armor',
  7: 'Phase 7: Warm PNF CRAC & 1:2 Vagal Recovery',
};

const PHASE_SHORT: Record<number, string> = {
  1: 'Warm-Up',
  2: 'Stances',
  3: 'Strikes & Bridges',
  4: 'Combos',
  5: 'Taolu',
  6: 'Conditioning',
  7: 'PNF & Vagal',
};

function playGentleCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.7);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // AudioContext unavailable or blocked; fail silently
  }
}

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
  const [completedBlockIds, setCompletedBlockIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(
    initialWorkout.blocks[0]?.targetSeconds ?? 180
  );
  const prevSecondsLeftRef = useRef<number>(initialWorkout.blocks[0]?.targetSeconds ?? 180);
  const [totalElapsedSec, setTotalElapsedSec] = useState(0);
  const [breathPacerOn, setBreathPacerOn] = useState(true);
  const [timerChimeOn, setTimerChimeOn] = useState(true);
  const hydratedStorageKeyRef = useRef<string | null>(null);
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
  const currentTechVisual = currentBlock ? getTechniqueVisual(currentBlock.techniqueId) : null;
  const currentPhaseVisual = currentBlock ? getPhaseVisual(currentBlock.phaseIndex) : null;
  const totalScheduledMinutes = Math.round(
    blocks.reduce((sum, blk) => sum + blk.targetSeconds, 0) / 60
  );

  const scheduledPhases = useMemo(
    () => Array.from(new Set(blocks.map((b) => b.phaseIndex))).sort((a, b) => a - b),
    [blocks]
  );
  const checkedPhases = useMemo(
    () => deriveCompletedPhaseIndices(blocks, completedBlockIds),
    [blocks, completedBlockIds]
  );
  const blocksByPhase = useMemo(() => {
    const groups: Array<{ phaseIndex: number; items: WorkoutBlock[]; totalMin: number }> = [];
    for (const p of scheduledPhases) {
      const items = blocks.filter((b) => b.phaseIndex === p);
      const totalMin = Math.max(
        1,
        Math.round(items.reduce((s, b) => s + b.targetSeconds, 0) / 60)
      );
      groups.push({ phaseIndex: p, items, totalMin });
    }
    return groups;
  }, [blocks, scheduledPhases]);
  const completionPct = useMemo(() => {
    if (scheduledPhases.length === 0) return 0;
    return Math.round((checkedPhases.length / scheduledPhases.length) * 100);
  }, [checkedPhases, scheduledPhases]);

  // Hydrate resilient localStorage state once per session mount (migrating legacy checkedPhases -> completedBlockIds)
  useEffect(() => {
    if (hydratedStorageKeyRef.current === storageKey) return;
    hydratedStorageKeyRef.current = storageKey;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        activeIndex?: number;
        completedBlockIds?: unknown;
        checkedPhases?: unknown;
        totalElapsedSec?: number;
        mode?: 'MODE_A' | 'MODE_B';
      };
      if (typeof saved.activeIndex === 'number' && saved.activeIndex < blocks.length) {
        const nextSec = blocks[saved.activeIndex]?.targetSeconds ?? 180;
        setActiveIndex(saved.activeIndex);
        setSecondsLeft(nextSec);
        prevSecondsLeftRef.current = nextSec;
      }
      const migratedBlocks = migrateSavedWorkoutCompletionState(blocks, saved);
      if (migratedBlocks.length > 0) {
        setCompletedBlockIds(migratedBlocks);
      }
      if (typeof saved.totalElapsedSec === 'number') setTotalElapsedSec(saved.totalElapsedSec);
      if (saved.mode) setMode(saved.mode);
    } catch {
      // Ignore corrupt local state
    }
  }, [storageKey, blocks]);

  // Persist local state on interaction/ticks
  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          activeIndex,
          completedBlockIds,
          checkedPhases,
          totalElapsedSec,
          mode,
        })
      );
    } catch {
      // Non-fatal
    }
  }, [storageKey, activeIndex, completedBlockIds, checkedPhases, totalElapsedSec, mode]);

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

  // Play gentle completion chime once when Mode A timer hits 00:00
  useEffect(() => {
    if (
      prevSecondsLeftRef.current > 0 &&
      secondsLeft === 0 &&
      running &&
      mode === 'MODE_A' &&
      timerChimeOn
    ) {
      playGentleCompletionChime();
    }
    prevSecondsLeftRef.current = secondsLeft;
  }, [secondsLeft, running, mode, timerChimeOn]);

  function toggleBlockCheck(blockId: string) {
    setCompletedBlockIds((prev) => toggleBlockCompletion(prev, blockId));
  }

  function togglePhaseCheck(phaseIndex: number) {
    setCompletedBlockIds((prev) => togglePhaseCompletion(blocks, prev, phaseIndex));
  }

  function advanceBlock(markCurrentDone: boolean) {
    if (markCurrentDone && currentBlock) {
      setCompletedBlockIds((prev) =>
        prev.includes(currentBlock.blockId) ? prev : [...prev, currentBlock.blockId]
      );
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
      const data = (await res.json()) as {
        replacement?: WorkoutBlock;
        workout?: GeneratedWorkout;
        error?: string;
      };
      if (!res.ok || !data.workout) {
        setErrorMsg(data.error || 'No eligible safe swap found');
        return;
      }
      setWorkout(data.workout);
      setCompletedBlockIds((prev) => prev.filter((id) => id !== blockId));
      if (currentBlock?.blockId === blockId) {
        const nextSec =
          data.replacement?.targetSeconds ??
          data.workout.blocks[activeIndex]?.targetSeconds ??
          currentBlock.targetSeconds;
        setSecondsLeft(nextSec);
      }
    } catch {
      setErrorMsg('Failed to swap drill');
    } finally {
      setSwappingBlockId(null);
    }
  }

  async function handleFinishWorkout(markAll = false) {
    setErrorMsg(null);
    setSubmitting(true);
    const blockIdsToSubmit = markAll ? blocks.map((b) => b.blockId) : completedBlockIds;
    const phasesToSubmit = markAll ? scheduledPhases : checkedPhases;
    try {
      const res = await fetch(`/api/workouts/${encodeURIComponent(sessionId)}/complete`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          completedBlockIds: blockIdsToSubmit,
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
        <p className="mt-3 text-xs italic text-sumi-muted">
          Pause 15s to lock in 1 clean rep you felt today before closing.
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
          <div className="flex items-center gap-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              Full {scheduledPhases.length}-Phase Workout ({totalScheduledMinutes || workout.effectiveDurationMinutes}m •{' '}
              {blocks.length} Drills) • {checkedPhases.length}/{scheduledPhases.length} Phases ({completionPct}%)
            </p>
            <HelpBubble
              title="Session Progress"
              text={HELP_BUBBLES.workoutSession.sessionHeaderProgress}
            />
          </div>
          <h1 className="font-serif text-xl font-bold">Hung Gar Training Session</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/book"
            className="inline-flex items-center gap-1.5 rounded-lg border border-inkborder bg-xuan-card px-3 py-1.5 text-xs font-semibold text-sumi hover:bg-xuan"
          >
            <BookOpen className="h-3.5 w-3.5 text-cinnabar" />
            <span>Vol 1 Book</span>
          </Link>
          <div className="flex items-center gap-1">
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
            <HelpBubble
              title="Mode A / Mode B Toggle"
              text={HELP_BUBBLES.workoutSession.modeToggle}
              align="right"
            />
          </div>
        </div>
      </div>

      {/* 7-Phase Overview Pills */}
      <div className="flex flex-wrap gap-1.5">
        {blocksByPhase.map((grp) => {
          const done = checkedPhases.includes(grp.phaseIndex);
          const isCurrent = currentBlock?.phaseIndex === grp.phaseIndex;
          return (
            <button
              key={grp.phaseIndex}
              type="button"
              onClick={() => {
                const idx = blocks.findIndex((b) => b.phaseIndex === grp.phaseIndex);
                if (idx >= 0) {
                  setActiveIndex(idx);
                  setSecondsLeft(blocks[idx].targetSeconds);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                done
                  ? 'border-jade/50 bg-jade/15 text-jade'
                  : isCurrent && mode === 'MODE_A'
                  ? 'border-cinnabar bg-cinnabar text-xuan-card'
                  : 'border-inkborder bg-xuan-card text-sumi-muted hover:border-sumi-muted'
              }`}
            >
              <span>P{grp.phaseIndex}: {PHASE_SHORT[grp.phaseIndex] || `Phase ${grp.phaseIndex}`}</span>
              <span className="font-mono opacity-80">{grp.totalMin}m</span>
            </button>
          );
        })}
      </div>

      {workout.safetyBanners.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-brass/50 bg-brass/10 p-3 text-xs text-sumi">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold uppercase tracking-wide text-cinnabar">
              Active Safety Adjustments
            </span>
            <HelpBubble
              title="Safety Adjustments"
              text={HELP_BUBBLES.workoutSession.safetyBanners}
              align="right"
            />
          </div>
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

      {/* MODE A: Dark Sumi Ebony Guided Player + Full Workout Roadmap */}
      {mode === 'MODE_A' && currentBlock && (
        <div className="grid gap-5 lg:grid-cols-[1.35fr,0.95fr]">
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
                <p
                  className={`font-mono text-4xl font-bold tracking-tight ${
                    secondsLeft === 0 ? 'text-jade' : 'text-xuan-card'
                  }`}
                >
                  {formatClock(secondsLeft)}
                </p>
                <div aria-live="polite" aria-atomic="true" className="min-h-[1rem]">
                  {secondsLeft === 0 && (
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-jade">
                      Block timer complete{currentBlock ? ` — ${currentBlock.title}` : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Day-1 AUDIO_CUE_CARD Fallback (Zero Broken <video> Placeholders) */}
            <div className="rounded-xl border border-white/15 bg-sumi p-4">
              <div className="mb-2 flex items-center gap-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-brass">
                  Form &amp; Execution Cues
                </p>
                <HelpBubble
                  title="Form & Execution Cues"
                  text={HELP_BUBBLES.workoutSession.formExecutionCues}
                  variant="dark"
                />
              </div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-xuan-card/90">
                {currentBlock.cueSummary.map((cue, i) => (
                  <li key={i}>{cue}</li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    playAudioCue(
                      currentBlock.fallbackAudioRef.overviewId,
                      currentBlock.fallbackAudioRef.startSec
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-brass/40 px-3 py-1.5 text-xs font-semibold text-brass hover:bg-white/5"
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span>Play {currentBlock.fallbackAudioRef.label}</span>
                </button>
                <TechniqueBiomechButton
                  code={currentBlock.techniqueId}
                  title={currentBlock.title}
                  compact={false}
                />
              </div>
            </div>

            {/* Inline Lam Sai Wing Visual Aids for Active Phase + Active Drill */}
            {(currentTechVisual || currentPhaseVisual) && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {currentTechVisual && (
                  <VisualAidFigure
                    src={currentTechVisual.imageSrc}
                    alt={`${currentBlock.techniqueId} ${currentBlock.title} sketch`}
                    caption={`${currentBlock.techniqueId}: ${currentTechVisual.caption}`}
                    badge="Drill Visual Aid"
                    bookTabId={currentTechVisual.bookTabId}
                    compact
                    darkSurface
                  />
                )}
                {currentPhaseVisual && (
                  <VisualAidFigure
                    src={currentPhaseVisual.imageSrc}
                    alt={currentPhaseVisual.title}
                    caption={currentPhaseVisual.subtitle}
                    badge={`Phase ${currentBlock.phaseIndex} Ink Plate`}
                    bookTabId={currentPhaseVisual.bookTabId}
                    compact
                    darkSurface
                  />
                )}
              </div>
            )}

            {/* 1:2 Breathing Pacer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-4 py-3">
              <div className="flex items-center gap-2">
                <Wind className={`h-5 w-5 ${breathTick < 4 ? 'text-jade' : 'text-brass'}`} />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  1:2 Breathing Pacer:{' '}
                  {breathPacerOn
                    ? breathTick < 4
                      ? `INHALE (${4 - breathTick}s)`
                      : `EXHALE (${12 - breathTick}s)`
                    : 'OFF'}
                </span>
                <HelpBubble
                  title="1:2 Breathing Pacer"
                  text={HELP_BUBBLES.workoutSession.breathingPacer}
                  variant="dark"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTimerChimeOn((prev) => !prev)}
                  aria-pressed={timerChimeOn}
                  aria-label={timerChimeOn ? 'Mute timer completion chime' : 'Enable timer completion chime'}
                  className="inline-flex items-center gap-1 text-xs underline text-xuan-card/70 hover:text-xuan-card"
                >
                  {timerChimeOn ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{timerChimeOn ? 'Chime On' : 'Chime Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBreathPacerOn(!breathPacerOn)}
                  className="text-xs underline text-xuan-card/70 hover:text-xuan-card"
                >
                  {breathPacerOn ? 'Pause Pacer' : 'Show Pacer'}
                </button>
              </div>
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
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={swappingBlockId === currentBlock.blockId}
                      onClick={() => void handleSwapDrill(currentBlock.blockId)}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-xuan-card hover:bg-white/10"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{swappingBlockId === currentBlock.blockId ? 'Swapping...' : 'Swap Drill'}</span>
                    </button>
                    <HelpBubble
                      title="Swap Drill"
                      text={HELP_BUBBLES.workoutSession.swapDrill}
                      variant="dark"
                    />
                  </div>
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

          {/* Full 7-Phase Workout Roadmap Sidecar in Mode A */}
          <div className="qmma-card flex max-h-[620px] flex-col p-4">
            <div className="mb-3 flex items-center justify-between border-b border-inkborder pb-2.5">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-cinnabar" />
                <h2 className="font-serif text-base font-bold text-sumi">
                  Full Workout Plan ({blocks.length} Drills)
                </h2>
              </div>
              <span className="font-mono text-xs text-sumi-muted">
                {totalScheduledMinutes} min
              </span>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {blocks.map((blk, idx) => {
                const isActive = idx === activeIndex;
                const blockDone = completedBlockIds.includes(blk.blockId);
                const mins = Math.max(1, Math.round(blk.targetSeconds / 60));
                return (
                  <div
                    key={blk.blockId}
                    className={`rounded-lg border p-2.5 text-xs transition ${
                      isActive
                        ? 'border-cinnabar bg-cinnabar/5 shadow-sm'
                        : blockDone
                        ? 'border-jade/30 bg-jade/5'
                        : 'border-inkborder bg-white hover:bg-xuan'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIndex(idx);
                          setSecondsLeft(blk.targetSeconds);
                        }}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-cinnabar">
                          <span>P{blk.phaseIndex} · {blk.techniqueId}</span>
                          <span className="text-sumi-muted">• {mins}m</span>
                          {blockDone && <span className="text-jade">✓ Done</span>}
                        </div>
                        <p className="mt-0.5 font-serif text-sm font-bold text-sumi leading-snug">
                          {blk.title}
                        </p>
                      </button>
                      <input
                        type="checkbox"
                        aria-label={`Mark ${blk.techniqueId} ${blk.title} complete`}
                        checked={blockDone}
                        onChange={() => toggleBlockCheck(blk.blockId)}
                        className="mt-1 h-4 w-4 shrink-0 accent-jade"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODE B: Clean Scrollable Workout Card (Grouped by 7 Phases) */}
      {mode === 'MODE_B' && (
        <div className="space-y-4">
          {blocksByPhase.map((grp) => {
            const done = checkedPhases.includes(grp.phaseIndex);
            const phaseVisual = getPhaseVisual(grp.phaseIndex);
            return (
              <section key={grp.phaseIndex} className="qmma-card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-inkborder pb-2.5">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => togglePhaseCheck(grp.phaseIndex)}
                      className="h-5 w-5 accent-cinnabar"
                    />
                    <span className="font-serif text-base font-bold text-sumi">
                      {PHASE_NAMES[grp.phaseIndex] || `Phase ${grp.phaseIndex}`}
                    </span>
                  </label>
                  <span className="rounded bg-xuan px-2.5 py-0.5 font-mono text-xs font-semibold text-sumi-muted">
                    {grp.items.length} {grp.items.length === 1 ? 'drill' : 'drills'} • ~{grp.totalMin}m
                  </span>
                </div>

                {phaseVisual && (
                  <div className="mb-3">
                    <VisualAidFigure
                      src={phaseVisual.imageSrc}
                      alt={phaseVisual.title}
                      caption={phaseVisual.subtitle}
                      badge={`Phase ${grp.phaseIndex} Lam Sai Wing Visual Guide`}
                      bookTabId={phaseVisual.bookTabId}
                    />
                  </div>
                )}

                <div className="space-y-3">
                  {grp.items.map((block) => {
                    const techVisual = getTechniqueVisual(block.techniqueId);
                    const blockDone = completedBlockIds.includes(block.blockId);
                    return (
                    <div
                      key={block.blockId}
                      className={`rounded-lg border p-3.5 transition ${
                        blockDone ? 'border-jade/40 bg-jade/5' : 'border-inkborder bg-white'
                      }`}
                    >
                      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px] md:items-start">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <label className="mb-1 inline-flex cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={blockDone}
                                onChange={() => toggleBlockCheck(block.blockId)}
                                aria-label={`Mark ${block.techniqueId} ${block.title} complete`}
                                className="h-4 w-4 accent-jade"
                              />
                              <span className="font-mono text-xs font-semibold text-cinnabar">
                                {block.techniqueId} • {Math.max(1, Math.round(block.targetSeconds / 60))}m
                              </span>
                              {blockDone && (
                                <span className="text-[11px] font-semibold text-jade">✓ Done</span>
                              )}
                            </label>
                            <h3 className="font-serif text-lg font-bold text-sumi">
                              {block.title}
                            </h3>
                            <p className="text-xs text-sumi-muted">{block.prescription.cadenceNote}</p>
                            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-sumi-muted">
                              {block.cueSummary.map((cue, idx) => (
                                <li key={idx}>{cue}</li>
                              ))}
                            </ul>
                          </div>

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

                            <TechniqueBiomechButton code={block.techniqueId} title={block.title} />

                            {block.swapEligible && (
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={swappingBlockId === block.blockId}
                                  onClick={() => void handleSwapDrill(block.blockId)}
                                  className="inline-flex items-center gap-1 rounded border border-inkborder px-2.5 py-1 text-xs font-medium text-sumi-muted hover:bg-xuan"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Swap</span>
                                </button>
                                <HelpBubble
                                  title="Swap Drill"
                                  text={HELP_BUBBLES.workoutSession.swapDrill}
                                  align="right"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {techVisual && (
                          <VisualAidFigure
                            src={techVisual.imageSrc}
                            alt={`${block.techniqueId} ${block.title}`}
                            caption={techVisual.caption}
                            bookTabId={techVisual.bookTabId}
                            compact
                          />
                        )}
                      </div>
                    </div>
                  );})}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Session Completion Footer */}
      <div className="qmma-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-1">
          <p className="text-xs text-sumi-muted">
            Complete <strong>&gt;= 75%</strong> of scheduled phases ({completionPct}% checked) to earn
            weekly streak credit.
          </p>
          <HelpBubble
            title="Session Completion & Streak"
            text={HELP_BUBBLES.workoutSession.sessionCompletionFooter}
          />
        </div>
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
