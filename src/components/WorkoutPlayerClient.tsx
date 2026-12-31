'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  ListChecks,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import TechniqueBiomechButton from '@/components/TechniqueBiomechButton';
import VisualAidFigure from '@/components/VisualAidFigure';
import WorkoutCoachingCard from '@/components/WorkoutCoachingCard';
import { getPhaseVisual, getTechniqueVisual } from '@/lib/techniqueVisuals';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import {
  WORKOUT_SECTIONS,
  enrichWorkoutForDisplay,
  getSectionForPhase,
} from '@/lib/workouts/workoutEnricher';
import {
  deriveCompletedPhaseIndices,
  migrateSavedWorkoutCompletionState,
  toggleBlockCompletion,
  togglePhaseCompletion,
} from '@/lib/workouts/technique-progress';
import {
  loadReviewFlags,
  saveReviewFlags,
  toggleReviewFlagInList,
} from '@/lib/workouts/reviewFlags';
import type { GeneratedWorkout, WorkoutBlock } from '@/engine/types';

interface WorkoutPlayerProps {
  sessionId: string;
  initialMode: 'MODE_A' | 'MODE_B';
  initialCreditStatus: string;
  initialWorkout: GeneratedWorkout;
  isMinor?: boolean;
}

const PHASE_NAMES: Record<number, string> = {
  1: 'Phase 1: Salute, Joint CARs & Breakfall Warm-Up',
  2: 'Phase 2: Rooted Stances & Spatial Footwork',
  3: 'Phase 3: Strikes, Bridges & Southern Kicks',
  4: 'Phase 4: Haptics, Pad Engines & Intercept Combos',
  5: 'Phase 5: Classical Tou Lou (Lau Gar Kuen)',
  6: 'Phase 6: Osteogenic Bone, Bag & Core Armor',
  7: 'Phase 7: Warm PNF CRAC & 1:2 Vagal Recovery',
};

const PHASE_SHORT: Record<number, string> = {
  1: 'Warm-Up',
  2: 'Stances',
  3: 'Strikes & Bridges',
  4: 'Combos',
  5: 'Tou Lou',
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
  isMinor = false,
}: WorkoutPlayerProps) {
  const storageKey = `qmma_workout_state_${sessionId}`;

  const [workout, setWorkout] = useState<GeneratedWorkout>(() =>
    enrichWorkoutForDisplay(initialWorkout, { isMinor })
  );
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
  const [briefingOpen, setBriefingOpen] = useState(true);
  const [reviewFlags, setReviewFlags] = useState<string[]>([]);
  const [winLockSec, setWinLockSec] = useState<number | null>(null);
  const [winLockDone, setWinLockDone] = useState(false);
  const hydratedStorageKeyRef = useRef<string | null>(null);
  const [breathTick, setBreathTick] = useState(0); // 12s cycle: 0..3 Inhale (4s), 4..11 Exhale (8s)
  const [swappingBlockId, setSwappingBlockId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loggedOutcome, setLoggedOutcome] = useState<{
    creditStatus: string;
    completionPct: number;
    nextLessonNumber?: number | null;
    reachedGateBoundary?: boolean;
    activeGateId?: string | null;
  } | null>(
    initialCreditStatus !== 'IN_PROGRESS'
      ? { creditStatus: initialCreditStatus, completionPct: 100 }
      : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const blocks = workout.blocks ?? [];
  const briefing = workout.briefing;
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

  const sectionsSummary = useMemo(() => {
    return WORKOUT_SECTIONS.map((sec) => {
      const sectionBlocks = blocks
        .map((blk, idx) => ({ blk, idx }))
        .filter(({ blk }) => sec.phases.includes(blk.phaseIndex));
      const totalMin =
        sectionBlocks.length > 0
          ? Math.max(1, Math.round(sectionBlocks.reduce((s, x) => s + x.blk.targetSeconds, 0) / 60))
          : 0;
      const doneCount = sectionBlocks.filter(({ blk }) =>
        completedBlockIds.includes(blk.blockId)
      ).length;
      return {
        ...sec,
        items: sectionBlocks,
        totalMin,
        doneCount,
      };
    }).filter((s) => s.items.length > 0);
  }, [blocks, completedBlockIds]);

  const completionPct = useMemo(() => {
    if (scheduledPhases.length === 0) return 0;
    return Math.round((checkedPhases.length / scheduledPhases.length) * 100);
  }, [checkedPhases, scheduledPhases]);

  // Hydrate resilient localStorage state once per session mount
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
        if (saved.activeIndex > 0) setBriefingOpen(false);
      }
      const migratedBlocks = migrateSavedWorkoutCompletionState(blocks, saved);
      if (migratedBlocks.length > 0) {
        setCompletedBlockIds(migratedBlocks);
        setBriefingOpen(false);
      }
      if (typeof saved.totalElapsedSec === 'number') {
        setTotalElapsedSec(saved.totalElapsedSec);
        if (saved.totalElapsedSec > 0) setBriefingOpen(false);
      }
      if (saved.mode) setMode(saved.mode);
    } catch {
      // Ignore corrupt local state
    }
  }, [storageKey, blocks]);

  useEffect(() => {
    setReviewFlags(loadReviewFlags());
  }, []);

  function handleToggleReviewFlag(code: string) {
    setReviewFlags((prev) => {
      const next = toggleReviewFlagInList(prev, code);
      saveReviewFlags(next);
      return next;
    });
  }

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

  // 15s Hanson Somatic Win Lock timer
  useEffect(() => {
    if (winLockSec === null) return;
    if (winLockSec <= 0) {
      setWinLockSec(null);
      setWinLockDone(true);
      if (timerChimeOn) playGentleCompletionChime();
      return;
    }
    const id = window.setTimeout(() => {
      setWinLockSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [winLockSec, timerChimeOn]);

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
      setWorkout(enrichWorkoutForDisplay(data.workout, { isMinor }));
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
        nextLessonNumber?: number | null;
        reachedGateBoundary?: boolean;
        activeGateId?: string | null;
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
        nextLessonNumber: data.nextLessonNumber,
        reachedGateBoundary: data.reachedGateBoundary,
        activeGateId: data.activeGateId,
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

  function startFromStepOne() {
    setBriefingOpen(false);
    setActiveIndex(0);
    if (blocks[0]) {
      setSecondsLeft(blocks[0].targetSeconds);
    }
    if (mode === 'MODE_A') {
      setRunning(true);
    }
  }

  function renderClosingRitualBox(darkSurface: boolean) {
    if (!briefing?.closingRitual) return null;
    return (
      <div
        className={`rounded-xl border p-4 text-xs ${
          darkSurface
            ? 'border-jade/40 bg-jade/10 text-xuan-card'
            : 'border-jade/30 bg-jade/[0.06] text-sumi'
        }`}
      >
        <p className="font-bold uppercase tracking-wide text-jade">
          Closing Ritual &amp; 15s Somatic Win Lock
        </p>
        <p className="mt-1 leading-relaxed">{briefing.closingRitual.hansonWinPrompt}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={winLockSec !== null}
            onClick={() => {
              setWinLockDone(false);
              setWinLockSec(15);
            }}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              winLockDone
                ? 'bg-jade text-white'
                : 'border border-jade bg-white text-jade hover:bg-jade/10'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {winLockSec !== null
                ? `Hold & Feel It... ${winLockSec}s`
                : winLockDone
                  ? '✓ Win Locked In'
                  : 'Start 15s Somatic Win Lock'}
            </span>
          </button>
          <span className={darkSurface ? 'text-xuan-card/80' : 'text-sumi-muted'}>
            {briefing.closingRitual.vagalBreathCue}
          </span>
        </div>

        {briefing.closingRitual.matChatNote && (
          <p className={`mt-2 rounded border px-2.5 py-1.5 ${darkSurface ? 'border-white/15 bg-black/20' : 'border-inkborder bg-white'}`}>
            <strong>Mat-Chat Note:</strong> {briefing.closingRitual.matChatNote}
          </p>
        )}
        <p className={`mt-2 font-medium ${darkSurface ? 'text-brass' : 'text-sumi'}`}>
          Closing Salute: {briefing.closingRitual.closingSaluteCue}
        </p>
      </div>
    );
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
          Completion: <strong>{loggedOutcome.completionPct}%</strong> (
          {earned ? '>= 75% threshold met' : '< 75% partial credit only'}).
        </p>

        {earned && loggedOutcome.nextLessonNumber && (
          <div className="mt-4 rounded-lg border border-jade/30 bg-jade/10 p-3 text-xs text-sumi">
            {loggedOutcome.reachedGateBoundary ? (
              <p>
                <strong>Gate Boundary Reached!</strong> You&apos;re ready to film and submit your Gate checkpoint video for Shifu review.
              </p>
            ) : (
              <p>
                <strong>Up Next in Your Tracker:</strong> Workout #{loggedOutcome.nextLessonNumber} is unlocked and ready on Today.
              </p>
            )}
          </div>
        )}

        {briefing?.closingRitual.homeMicroSession && (
          <div className="mt-4 rounded-lg border border-inkborder bg-xuan p-3 text-left text-xs text-sumi-muted">
            <strong className="text-sumi">Optional 15-Min Home Practice Before Next Class:</strong>{' '}
            {briefing.closingRitual.homeMicroSession}
          </div>
        )}

        <p className="mt-3 text-xs italic text-sumi-muted">
          Pause 15s to physically feel 1 clean rep you nailed today before closing.
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/app/today" className="qmma-btn-primary gap-1.5">
            <span>Return to Today</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/app/curriculum" className="qmma-btn-secondary">
            View Progress Tracker
          </Link>
          {loggedOutcome.reachedGateBoundary && loggedOutcome.activeGateId && (
            <Link
              href={`/app/gate/${loggedOutcome.activeGateId}`}
              className="qmma-btn-secondary gap-1.5 border-cinnabar/40 text-cinnabar"
            >
              <Video className="h-4 w-4" />
              <span>Open Gate Video Upload</span>
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Mode Toggle & Session Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              {briefing?.workoutType === 'LESSON' && briefing.lessonNumber
                ? `Workout #${briefing.lessonNumber} of 30 • Gate ${briefing.gateNumber}`
                : 'Dynamic 21-Day Spiral'}{' '}
              • {totalScheduledMinutes || workout.effectiveDurationMinutes}m ({blocks.length} Steps) •{' '}
              {checkedPhases.length}/{scheduledPhases.length} Phases ({completionPct}%)
            </p>
            <HelpBubble
              title="Session Progress"
              text={HELP_BUBBLES.workoutSession.sessionHeaderProgress}
            />
          </div>
          <h1 className="font-serif text-xl font-bold text-sumi">
            {briefing?.workoutTitle ?? 'Hung Gar Training Session'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={briefing?.bookTabId ? `/app/book?tab=${encodeURIComponent(briefing.bookTabId)}` : '/app/book'}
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

      {/* Start Here — Workout Briefing & New Knowledge Card */}
      {briefing && (
        <section className="qmma-card overflow-hidden border-brass/40">
          <button
            type="button"
            onClick={() => setBriefingOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 bg-brass/10 px-5 py-3 text-left transition hover:bg-brass/15"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-cinnabar px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-xuan-card">
                Start Here
              </span>
              <span className="font-serif text-sm font-bold text-sumi">
                Workout Briefing &amp; New Knowledge: {briefing.knowledgeHeading}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-sumi-muted">
                {briefing.trainingWithPartner ? 'With Partner' : 'Solo Living Room'}
              </span>
              {isMinor && (
                <span className="rounded-full bg-jade/15 px-2 py-0.5 text-[10px] font-semibold text-jade">
                  &lt;18 Youth-Safe
                </span>
              )}
            </div>
            {briefingOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-sumi-muted" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-sumi-muted" />
            )}
          </button>

          {briefingOpen && (
            <div className="space-y-4 p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold uppercase tracking-wide text-cinnabar">
                      Important Knowledge Today
                    </span>
                    {briefing.newConceptCodes.map((code) => (
                      <span
                        key={code}
                        className="rounded bg-cinnabar/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinnabar"
                      >
                        NEW: {code}
                      </span>
                    ))}
                  </div>
                  <p className="text-sm font-medium text-sumi leading-relaxed">
                    {briefing.knowledgeSummary}
                  </p>
                  <p className="text-sumi-muted leading-relaxed">
                    <strong className="text-sumi">Why it matters:</strong> {briefing.whyItMatters}
                  </p>
                  <p className="italic text-jade font-semibold">
                    Mindset Cue: &ldquo;{briefing.positiveIdentityCue}&rdquo;
                  </p>
                </div>

                <div className="space-y-2.5 text-xs">
                  {briefing.scientistSpotlight && (
                    <div className="rounded-lg border border-inkborder bg-xuan/70 p-3">
                      <p className="font-bold text-sumi">
                        Science Spotlight: {briefing.scientistSpotlight.name}
                      </p>
                      <p className="mt-0.5 text-sumi-muted leading-snug">
                        {briefing.scientistSpotlight.takeaway}
                      </p>
                    </div>
                  )}

                  {briefing.cantoneseTerms.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {briefing.cantoneseTerms.map((t) => (
                        <span
                          key={t.term}
                          className="rounded-md border border-inkborder bg-white px-2.5 py-1 text-[11px] text-sumi-muted"
                        >
                          <strong className="text-sumi">{t.term}</strong> {t.hanzi} ({t.phonetic}) —{' '}
                          {t.meaning}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {briefing.gateAuditCheck && (
                <div className="rounded-lg border border-cinnabar/30 bg-cinnabar/[0.05] px-3.5 py-2.5 text-xs text-sumi">
                  <strong className="text-cinnabar">Gate Checkpoint Standard:</strong>{' '}
                  {briefing.gateAuditCheck}
                </div>
              )}

              {/* 4-Stage Roadmap Overview */}
              <div className="grid gap-2 sm:grid-cols-4">
                {sectionsSummary.map((sec) => (
                  <div
                    key={sec.id}
                    className="rounded-lg border border-inkborder bg-xuan/50 px-3 py-2 text-xs"
                  >
                    <p className="font-bold text-sumi">{sec.title}</p>
                    <p className="font-mono text-[11px] text-sumi-muted">
                      {sec.items.length} {sec.items.length === 1 ? 'step' : 'steps'} • ~{sec.totalMin}m
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-inkborder pt-3">
                <div className="flex flex-wrap gap-2">
                  {briefing.audioRef && (
                    <button
                      type="button"
                      onClick={() =>
                        playAudioCue(briefing.audioRef!.overviewId, briefing.audioRef!.startSec)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-brass/50 bg-white px-3 py-2 text-xs font-semibold text-sumi hover:bg-xuan"
                    >
                      <Headphones className="h-3.5 w-3.5 text-brass" />
                      <span>Play {briefing.audioRef.label}</span>
                    </button>
                  )}
                  {briefing.bookTabId && (
                    <Link
                      href={`/app/book?tab=${encodeURIComponent(briefing.bookTabId)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-inkborder bg-white px-3 py-2 text-xs font-semibold text-sumi hover:bg-xuan"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-cinnabar" />
                      <span>Read Matching Chapter</span>
                    </Link>
                  )}
                </div>

                {blocks[0] && (
                  <button
                    type="button"
                    onClick={startFromStepOne}
                    className="qmma-btn-primary !min-h-[40px] gap-1.5 !px-4 !py-2 text-xs"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Start Step 1: {blocks[0].techniqueId}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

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
              <span>
                P{grp.phaseIndex}: {PHASE_SHORT[grp.phaseIndex] || `Phase ${grp.phaseIndex}`}
              </span>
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

      {/* MODE A: Dark Sumi Ebony Guided Player + 4-Section Workout Roadmap */}
      {mode === 'MODE_A' && currentBlock && (
        <div className="grid gap-5 lg:grid-cols-[1.4fr,0.9fr]">
          <div className="rounded-2xl bg-sumi-ebony p-6 text-xuan-card shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-brass">
                {PHASE_NAMES[currentBlock.phaseIndex] || `Phase ${currentBlock.phaseIndex}`}
              </span>
              <span className="font-mono text-xs text-xuan-card/70">
                Step {activeIndex + 1} / {blocks.length}
              </span>
            </div>

            <div className="my-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-brass">{currentBlock.techniqueId}</p>
                <h2 className="font-serif text-2xl font-bold">{currentBlock.title}</h2>
                <p className="mt-1 text-xs text-xuan-card/75">
                  {currentBlock.prescription.cadenceNote}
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

            {/* Structured Coaching Card */}
            {currentBlock.coaching && (
              <WorkoutCoachingCard
                block={currentBlock}
                stepNumber={activeIndex + 1}
                totalSteps={blocks.length}
                sectionShortTitle={getSectionForPhase(currentBlock.phaseIndex).shortTitle}
                coaching={currentBlock.coaching}
                darkSurface
                isMinor={isMinor}
                isFlowTimerRunning={running}
                needsReview={reviewFlags.includes(currentBlock.techniqueId.toUpperCase())}
                onToggleReview={() => handleToggleReviewFlag(currentBlock.techniqueId)}
                showWarmupCheckIn={activeIndex === 0}
                warmupDefaultOpen={briefingOpen || (completedBlockIds.length === 0 && totalElapsedSec === 0)}
              />
            )}

            {/* Phase 7 Interactive 15s Hanson Win Lock & Closing Ritual */}
            {currentBlock.phaseIndex === 7 && (
              <div className="mt-4">{renderClosingRitualBox(true)}</div>
            )}

            {/* Audio & Biomechanics Action Row */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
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

            {/* Inline Lam Sai Wing Visual Aids */}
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
                      <span>
                        {swappingBlockId === currentBlock.blockId ? 'Swapping...' : 'Swap Drill'}
                      </span>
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
                <span>{activeIndex + 1 < blocks.length ? 'Done & Next Step' : 'Check Final Step'}</span>
              </button>
            </div>
          </div>

          {/* 4-Section Full Workout Roadmap Sidecar in Mode A */}
          <div className="qmma-card flex max-h-[760px] flex-col p-4">
            <div className="mb-3 flex items-center justify-between border-b border-inkborder pb-2.5">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-cinnabar" />
                <h2 className="font-serif text-base font-bold text-sumi">
                  Full Workout Plan ({blocks.length} Steps)
                </h2>
              </div>
              <span className="font-mono text-xs text-sumi-muted">
                {totalScheduledMinutes} min
              </span>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto pr-1">
              {sectionsSummary.map((sec) => (
                <div key={sec.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-sumi-muted">
                    <span>{sec.title}</span>
                    <span className="font-mono">
                      {sec.doneCount}/{sec.items.length} • ~{sec.totalMin}m
                    </span>
                  </div>
                  {sec.items.map(({ blk, idx }) => {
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
                            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px] font-bold uppercase text-cinnabar">
                              <span>
                                #{idx + 1} · {blk.techniqueId}
                              </span>
                              <span className="text-sumi-muted">• {mins}m</span>
                              {blk.coaching?.isNewConcept && (
                                <span className="rounded bg-cinnabar px-1 text-[9px] text-xuan-card">
                                  NEW
                                </span>
                              )}
                              {blockDone && <span className="text-jade">✓</span>}
                            </div>
                            <p className="mt-0.5 font-serif text-sm font-bold leading-snug text-sumi">
                              {blk.title}
                            </p>
                            {blk.coaching && (
                              <p className="mt-0.5 text-[11px] text-sumi-muted">
                                {blk.coaching.setsLabel} • {blk.coaching.repsOrHoldLabel}
                              </p>
                            )}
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
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODE B: Guided Scrollable Workout Sheet (Grouped into 4 Clear Sections) */}
      {mode === 'MODE_B' && (
        <div className="space-y-6">
          {sectionsSummary.map((sec) => (
            <section key={sec.id} className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-cinnabar/30 pb-2">
                <div>
                  <h2 className="font-serif text-xl font-bold text-sumi">{sec.title}</h2>
                  <p className="text-xs text-sumi-muted">{sec.subtitle}</p>
                </div>
                <span className="rounded bg-xuan px-2.5 py-1 font-mono text-xs font-semibold text-sumi-muted">
                  {sec.doneCount}/{sec.items.length} done • ~{sec.totalMin}m
                </span>
              </div>

              {sec.items.map(({ blk: block, idx }) => {
                const techVisual = getTechniqueVisual(block.techniqueId);
                const blockDone = completedBlockIds.includes(block.blockId);
                return (
                  <div
                    key={block.blockId}
                    className={`qmma-card p-4 transition ${
                      blockDone ? 'border-jade/50 bg-jade/[0.03]' : ''
                    }`}
                  >
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3 border-b border-inkborder pb-2.5">
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={blockDone}
                          onChange={() => toggleBlockCheck(block.blockId)}
                          aria-label={`Mark ${block.techniqueId} ${block.title} complete`}
                          className="mt-1 h-5 w-5 accent-jade"
                        />
                        <div>
                          <span className="font-mono text-xs font-semibold text-cinnabar">
                            {block.techniqueId} • ~{Math.max(1, Math.round(block.targetSeconds / 60))}m
                            {blockDone ? ' • ✓ Done' : ''}
                          </span>
                          <h3 className="font-serif text-lg font-bold text-sumi">
                            {block.title}
                          </h3>
                        </div>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            playAudioCue(
                              block.fallbackAudioRef.overviewId,
                              block.fallbackAudioRef.startSec
                            )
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

                    <div className={techVisual ? 'grid gap-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-start' : ''}>
                      <div>
                        {block.coaching && (
                          <WorkoutCoachingCard
                            block={block}
                            stepNumber={idx + 1}
                            totalSteps={blocks.length}
                            sectionShortTitle={sec.shortTitle}
                            coaching={block.coaching}
                            isMinor={isMinor}
                            needsReview={reviewFlags.includes(block.techniqueId.toUpperCase())}
                            onToggleReview={() => handleToggleReviewFlag(block.techniqueId)}
                            showWarmupCheckIn={idx === 0}
                            warmupDefaultOpen={briefingOpen || (completedBlockIds.length === 0 && totalElapsedSec === 0)}
                          />
                        )}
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
                );
              })}

              {/* Interactive Phase 7 Closing Ritual & 15s Somatic Win Lock in Mode B */}
              {sec.id === 'CLOSING' && renderClosingRitualBox(false)}
            </section>
          ))}
        </div>
      )}

      {/* Session Completion Footer & Quick Phase Toggles */}
      <div className="qmma-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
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
          {blocksByPhase.map((grp) => {
            const done = checkedPhases.includes(grp.phaseIndex);
            return (
              <button
                key={`ph-chk-${grp.phaseIndex}`}
                type="button"
                onClick={() => togglePhaseCheck(grp.phaseIndex)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                  done
                    ? 'border-jade bg-jade/15 text-jade'
                    : 'border-inkborder bg-xuan text-sumi-muted hover:border-sumi-muted'
                }`}
              >
                {done ? '✓' : '○'} P{grp.phaseIndex}
              </button>
            );
          })}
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
