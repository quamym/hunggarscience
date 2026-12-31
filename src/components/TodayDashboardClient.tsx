'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Flame,
  Lock,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
  User,
  Users,
  Video,
} from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import {
  GATE_LESSON_RANGES,
  getAllLessonWorkouts,
  getLessonWorkout,
  getLessonsForGate,
} from '@/data/lessonWorkouts';
import { getTechniqueCoaching } from '@/data/techniqueCoaching';
import { WORKOUT_SECTIONS } from '@/lib/workouts/workoutEnricher';
import {
  DEFAULT_CHECK_IN_STATE,
  loadSavedCheckIn,
  saveCheckIn,
  toAvailableGear,
  type ActiveReadinessTier,
} from '@/lib/workouts/checkInStorage';
import {
  loadReviewFlags,
  removeReviewFlagInList,
  saveReviewFlags,
} from '@/lib/workouts/reviewFlags';
import type {
  DurationMinutes,
  InjuryZone,
  SpaceTier,
  TrackMode,
  WorkoutType,
} from '@/engine/types';

interface TodayDashboardProps {
  displayName: string;
  accountStatus: string;
  preferredMode: 'MODE_A' | 'MODE_B';
  weeklyTarget: number;
  pendingWeeklyTarget: number | null;
  weeklyCompleted: number;
  weeklyStreak: number;
  timezoneIana: string;
  hasWhiteSash: boolean;
  currentGateNumber: number;
  currentLessonNumber: number;
  gateCapLesson: number;
  completedLessonNumbers: number[];
  isMinor: boolean;
  isAdminShifu: boolean;
  inProgressSession: {
    id: string;
    title: string;
    durationMinutes: number;
    chosenMode: string;
  } | null;
  activeGate: {
    gateId: string;
    gateNumber: number;
    gateTitle: string;
    unlockAfterLesson: number;
    latestSubmissionStatus: string | null;
    latestShifuNote: string | null;
    atGateBoundaryForGoalEdit: boolean;
  } | null;
}

const INJURY_OPTIONS: InjuryZone[] = [
  'KNEE',
  'SHOULDER',
  'WRIST',
  'LOWER_BACK',
  'ANKLE',
  'ELBOW',
];

export default function TodayDashboardClient(props: TodayDashboardProps) {
  const router = useRouter();
  const [workoutType, setWorkoutType] = useState<WorkoutType>('LESSON');
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewFlags, setReviewFlags] = useState<string[]>([]);
  const [selectedLessonNumber, setSelectedLessonNumber] = useState<number>(
    Math.min(30, Math.max(1, props.currentLessonNumber || 1))
  );
  const [duration, setDuration] = useState<DurationMinutes>(60);
  const [trackMode, setTrackMode] = useState<TrackMode>(
    props.hasWhiteSash ? 'CONCURRENT_30_70' : 'SINGLE_NO_SASH'
  );
  const [spaceTier, setSpaceTier] = useState<SpaceTier>(DEFAULT_CHECK_IN_STATE.spaceTier);
  const [hasPartner, setHasPartner] = useState(DEFAULT_CHECK_IN_STATE.hasPartner);
  const [hasHeavyBag, setHasHeavyBag] = useState(DEFAULT_CHECK_IN_STATE.hasHeavyBag);
  const [sleepHours, setSleepHours] = useState<number>(DEFAULT_CHECK_IN_STATE.sleepHours);
  const [activeInjuries, setActiveInjuries] = useState<InjuryZone[]>([]);
  const [readinessTier, setReadinessTier] = useState<ActiveReadinessTier>(
    DEFAULT_CHECK_IN_STATE.readinessTier
  );
  const [hydratedPrefs, setHydratedPrefs] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [launching, setLaunching] = useState<'MODE_A' | 'MODE_B' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const saved = loadSavedCheckIn();
    setSpaceTier(saved.spaceTier);
    setHasPartner(saved.hasPartner);
    setHasHeavyBag(saved.hasHeavyBag);
    setSleepHours(saved.sleepHours);
    setActiveInjuries(saved.activeInjuries);
    setReadinessTier(saved.readinessTier);
    setReviewFlags(loadReviewFlags());
    setHydratedPrefs(true);
  }, []);

  useEffect(() => {
    if (!hydratedPrefs) return;
    saveCheckIn({
      spaceTier,
      hasPartner,
      hasHeavyBag,
      sleepHours,
      activeInjuries,
      readinessTier,
    });
  }, [hydratedPrefs, spaceTier, hasPartner, hasHeavyBag, sleepHours, activeInjuries, readinessTier]);

  const [goalDraft, setGoalDraft] = useState(props.pendingWeeklyTarget ?? props.weeklyTarget);
  const [goalStatus, setGoalStatus] = useState<string | null>(null);

  const pct = Math.min(
    100,
    Math.round((props.weeklyCompleted / Math.max(1, props.weeklyTarget)) * 100)
  );
  const gateReadyToFilm =
    props.activeGate && props.currentLessonNumber >= props.activeGate.unlockAfterLesson;

  const completedSet = useMemo(
    () => new Set(props.completedLessonNumbers),
    [props.completedLessonNumbers]
  );

  const currentGateLessons = useMemo(
    () => getLessonsForGate(Math.min(5, Math.max(1, props.currentGateNumber))),
    [props.currentGateNumber]
  );

  const unlockedLessons = useMemo(
    () => getAllLessonWorkouts().filter((w) => props.isAdminShifu || w.lessonNumber <= props.gateCapLesson),
    [props.isAdminShifu, props.gateCapLesson]
  );

  const selectedPlan = useMemo(
    () => getLessonWorkout(selectedLessonNumber) ?? getLessonWorkout(1),
    [selectedLessonNumber]
  );

  const roadmapPreview = useMemo(() => {
    if (!selectedPlan) return [];
    return WORKOUT_SECTIONS.map((sec) => {
      const items = selectedPlan.drills.filter((dr) => sec.phases.includes(dr.phaseIndex));
      const names = items.slice(0, 2).map((dr) => {
        const tech = getTechniqueCoaching(dr.techniqueId);
        return dr.titleOverride ?? tech?.cantoneseTerm ?? dr.techniqueId;
      });
      return {
        id: sec.id,
        shortTitle: sec.shortTitle,
        count: items.length,
        preview: names.join(' · ') + (items.length > 2 ? ` +${items.length - 2}` : ''),
      };
    });
  }, [selectedPlan]);

  function toggleInjury(zone: InjuryZone) {
    setActiveInjuries((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone]
    );
  }

  function clearFlag(code: string) {
    setReviewFlags((prev) => {
      const next = removeReviewFlagInList(prev, code);
      saveReviewFlags(next);
      return next;
    });
  }

  async function launchWorkout(chosenMode: 'MODE_A' | 'MODE_B') {
    setErrorMsg(null);
    if (reviewMode && reviewFlags.length === 0) {
      setErrorMsg('Mark at least one technique "Needs Review" inside a workout first.');
      return;
    }
    setLaunching(chosenMode);
    try {
      const availableGear = toAvailableGear({ hasPartner, hasHeavyBag });
      const effectiveType: WorkoutType = reviewMode ? 'DYNAMIC_SPIRAL' : workoutType;

      const res = await fetch('/api/workouts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationMinutes: duration,
          workoutType: effectiveType,
          lessonNumber: effectiveType === 'LESSON' ? selectedLessonNumber : undefined,
          trackMode,
          chosenMode,
          spaceTier,
          availableGear,
          sleepHours,
          activeInjuries,
          readinessTier,
          reviewTechniqueCodes: reviewMode ? reviewFlags : undefined,
        }),
      });
      const data = (await res.json()) as { sessionId?: string; error?: string };
      if (!res.ok || !data.sessionId) {
        setErrorMsg(data.error || 'Could not generate workout');
        setLaunching(null);
        return;
      }
      router.push(`/app/workout/${data.sessionId}`);
    } catch {
      setErrorMsg('Network error generating workout');
      setLaunching(null);
    }
  }

  async function saveWeeklyGoal() {
    setGoalStatus(null);
    const res = await fetch('/api/settings/weekly-target', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weeklyTargetSessions: goalDraft }),
    });
    const data = (await res.json()) as { ok?: boolean; appliesAt?: string; error?: string };
    if (!res.ok) {
      setGoalStatus(data.error || 'Locked during active Gate');
      return;
    }
    setGoalStatus(`Queued ${goalDraft}x/wk (${data.appliesAt})`);
  }

  const safetyFlagActive =
    sleepHours < 6.0 || activeInjuries.length > 0 || readinessTier !== 'GREEN';
  const gateRangeInfo =
    GATE_LESSON_RANGES[
      Math.min(5, Math.max(1, props.currentGateNumber)) as 1 | 2 | 3 | 4 | 5
    ];

  return (
    <div className="space-y-6">
      {props.accountStatus === 'PAUSED' && (
        <div className="qmma-card border-brass bg-brass/10 p-4 text-sm">
          <strong>Membership Paused:</strong> Your weekly streak ({props.weeklyStreak} weeks) is
          safely frozen. Contact Shifu to resume active training.
        </div>
      )}

      {/* Resume In-Progress Workout Banner */}
      {props.inProgressSession && props.accountStatus !== 'PAUSED' && (
        <section className="qmma-card flex flex-wrap items-center justify-between gap-3 border-jade/40 bg-jade/10 p-4">
          <div className="flex items-center gap-3">
            <RotateCcw className="h-5 w-5 shrink-0 text-jade" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-jade">
                Session In Progress
              </p>
              <p className="font-serif text-base font-bold text-sumi">
                {props.inProgressSession.title} • {props.inProgressSession.durationMinutes} min
              </p>
            </div>
          </div>
          <Link
            href={`/app/workout/${props.inProgressSession.id}`}
            className="qmma-btn-primary !min-h-[42px] gap-2 !bg-jade !px-4 !py-2 text-xs hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Resume Workout</span>
          </Link>
        </section>
      )}

      {/* Streak & Quota Hero */}
      <section className="qmma-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cinnabar/10 text-cinnabar">
              <Flame className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
                  Weekly Commitment Streak
                </p>
                <HelpBubble
                  title="Weekly Commitment Streak"
                  text={HELP_BUBBLES.today.weeklyStreak}
                />
              </div>
              <p className="font-serif text-2xl font-bold text-sumi">
                {props.weeklyStreak} {props.weeklyStreak === 1 ? 'Week' : 'Weeks'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-sm font-semibold text-sumi">
              {props.weeklyCompleted} / {props.weeklyTarget} Sessions This Week ({pct}%)
            </p>
            <p className="text-xs text-sumi-muted">
              Rollover: Sun 23:59 ({props.timezoneIana})
            </p>
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-xuan">
          <div
            className="h-full rounded-full bg-jade transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      {/* Primary Hero: Start Here — Guided Lesson Workout or Dynamic Spiral */}
      <section className="qmma-card border-cinnabar/30 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1">
              <h1 className="font-serif text-2xl font-bold text-sumi">
                Start Today&apos;s Workout
              </h1>
              <HelpBubble
                title="Guided Lesson Workouts"
                text={HELP_BUBBLES.today.todaysDynamicWorkout}
              />
            </div>
            <p className="text-sm text-sumi-muted">
              Guided Warm-Up → Core Techniques &amp; Reps → Watch-Out-For Fixes → Closing Ritual
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-inkborder bg-xuan p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setReviewMode(false);
                setWorkoutType('LESSON');
              }}
              className={`rounded-md px-3 py-1.5 transition ${
                !reviewMode && workoutType === 'LESSON'
                  ? 'bg-cinnabar text-xuan-card'
                  : 'text-sumi-muted hover:text-sumi'
              }`}
            >
              Up-Next Lesson
            </button>
            <button
              type="button"
              onClick={() => {
                setReviewMode(false);
                setWorkoutType('DYNAMIC_SPIRAL');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 transition ${
                !reviewMode && workoutType === 'DYNAMIC_SPIRAL'
                  ? 'bg-sumi text-xuan-card'
                  : 'text-sumi-muted hover:text-sumi'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>21-Day Spiral Mix</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReviewMode(true);
                setWorkoutType('DYNAMIC_SPIRAL');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 transition ${
                reviewMode
                  ? 'bg-brass text-sumi-ebony'
                  : 'text-sumi-muted hover:text-sumi'
              }`}
            >
              <span>Review Session{reviewFlags.length > 0 ? ` (${reviewFlags.length})` : ''}</span>
            </button>
          </div>
        </div>

        {/* Guided Lesson Progress Stepper & "Start Here" Preview */}
        {!reviewMode && workoutType === 'LESSON' && selectedPlan && (
          <div className="mt-5 space-y-4">
            {/* Current Gate Progress Pills */}
            <div className="rounded-lg border border-inkborder bg-xuan/70 p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-sumi-muted">
                  Progress Tracker — {gateRangeInfo.title}
                </p>
                <div className="flex items-center gap-2">
                  <label htmlFor="lesson-picker" className="text-[11px] font-semibold text-sumi-muted">
                    Pick workout:
                  </label>
                  <select
                    id="lesson-picker"
                    value={selectedLessonNumber}
                    onChange={(e) => setSelectedLessonNumber(Number(e.target.value))}
                    className="rounded-md border border-inkborder bg-white px-2 py-1 text-xs font-medium text-sumi"
                  >
                    {unlockedLessons.map((w) => (
                      <option key={w.lessonNumber} value={w.lessonNumber}>
                        W{w.lessonNumber}: {w.title}
                        {w.lessonNumber === props.currentLessonNumber ? ' (Up Next)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {currentGateLessons.map((w) => {
                  const isUpNext = w.lessonNumber === props.currentLessonNumber;
                  const isSelected = w.lessonNumber === selectedLessonNumber;
                  const isDone = completedSet.has(w.lessonNumber);
                  return (
                    <button
                      key={w.lessonNumber}
                      type="button"
                      onClick={() => setSelectedLessonNumber(w.lessonNumber)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        isSelected
                          ? 'border-cinnabar bg-cinnabar text-xuan-card shadow-sm'
                          : isDone
                            ? 'border-jade/50 bg-jade/10 text-jade hover:border-jade'
                            : isUpNext
                              ? 'border-cinnabar/60 bg-white text-cinnabar'
                              : 'border-inkborder bg-white text-sumi-muted hover:border-sumi-muted'
                      }`}
                    >
                      <span>W{w.lessonNumber}</span>
                      {isDone && !isSelected && <span>✓</span>}
                      {isUpNext && <span>{isSelected ? '• Up Next' : '● Next'}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Start Here Card */}
            <div className="rounded-xl border border-brass/40 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    selectedLessonNumber === props.currentLessonNumber
                      ? 'bg-cinnabar text-xuan-card'
                      : 'bg-xuan text-sumi-muted'
                  }`}
                >
                  {selectedLessonNumber === props.currentLessonNumber
                    ? 'Start Here • Up Next'
                    : 'Review Workout'}
                </span>
                <span className="rounded-full bg-xuan px-2.5 py-0.5 text-[11px] font-semibold text-sumi">
                  Workout {selectedPlan.lessonNumber} of 30 • Gate {selectedPlan.gateNumber}
                </span>
                {props.isMinor && (
                  <span className="rounded-full bg-jade/15 px-2.5 py-0.5 text-[11px] font-semibold text-jade">
                    &lt;18 Youth-Safe Mode
                  </span>
                )}
              </div>

              <h2 className="mt-2 font-serif text-xl font-bold text-sumi">
                {selectedPlan.title}
              </h2>
              <p className="mt-0.5 text-sm text-sumi-muted">{selectedPlan.subtitle}</p>

              {/* New Knowledge Preview */}
              <div className="mt-3 rounded-lg border border-inkborder bg-xuan/60 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-cinnabar">
                    New Knowledge Today:
                  </span>
                  {selectedPlan.newConceptCodes.length > 0 ? (
                    selectedPlan.newConceptCodes.map((code) => (
                      <span
                        key={code}
                        className="rounded bg-cinnabar/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cinnabar"
                      >
                        NEW: {code}
                      </span>
                    ))
                  ) : (
                    <span className="rounded bg-jade/15 px-2 py-0.5 text-[11px] font-semibold text-jade">
                      0 New Moves • Consolidation &amp; Composure
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-sumi">
                  {selectedPlan.knowledgeToIntroduce.newConceptsSummary}
                </p>
                {selectedPlan.knowledgeToIntroduce.cantoneseTerms.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedPlan.knowledgeToIntroduce.cantoneseTerms.map((term) => (
                      <span
                        key={term.term}
                        className="rounded border border-inkborder bg-white px-2 py-0.5 text-[11px] text-sumi-muted"
                      >
                        <strong className="text-sumi">{term.term}</strong> {term.hanzi} ({term.phonetic})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 4-Stage Workout Roadmap Strip */}
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                {roadmapPreview.map((stage) => (
                  <div
                    key={stage.id}
                    className="rounded-lg border border-inkborder bg-xuan/40 px-2.5 py-2"
                  >
                    <p className="text-[11px] font-bold text-sumi">
                      {stage.shortTitle}{' '}
                      <span className="font-mono font-normal text-sumi-muted">
                        ({stage.count})
                      </span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-sumi-muted">
                      {stage.preview || 'Integrated'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Dynamic Spiral Info Note */}
        {!reviewMode && workoutType === 'DYNAMIC_SPIRAL' && (
          <div className="mt-4 rounded-xl border border-inkborder bg-xuan/60 p-4 text-xs text-sumi-muted">
            <strong className="text-sumi">21-Day Merzenich Spiral Mix (Freeform):</strong> Builds a
            full 7-phase workout prioritizing drills you haven&apos;t practiced recently—with explicit
            sets, reps/holds, rest, and tempo cues—without advancing your lesson number.
          </div>
        )}

        {/* Review Session (Flagged Techniques) Panel */}
        {reviewMode && (
          <div className="mt-4 space-y-2.5 rounded-xl border border-brass/50 bg-brass/[0.08] p-4 text-xs">
            <p className="font-bold text-sumi">
              Review Session (Flagged Techniques) — Does Not Advance Lesson Number
            </p>
            <p className="text-sumi-muted">
              Prioritizes techniques you marked &ldquo;Needs Review (Not Proficient Yet)&rdquo; in
              CNS order with full sets, reps/holds, rest, and tempo cues while keeping all sleep,
              injury, isometric, and youth safety caps active.
            </p>
            {reviewFlags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {reviewFlags.map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 rounded-full border border-brass/60 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-sumi"
                  >
                    <span>{code}</span>
                    <button
                      type="button"
                      aria-label={`Clear ${code} from review list`}
                      onClick={() => clearFlag(code)}
                      className="text-cinnabar hover:opacity-75"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sumi-muted">
                No techniques flagged yet. Open any workout and tap{' '}
                <strong className="text-sumi">Mark: Needs Review (Not Proficient Yet)</strong> on
                a drill you want to revisit.
              </p>
            )}
          </div>
        )}

        {/* Duration Chips: strictly 30 | 60 | 90 */}
        <div className="mt-5">
          <div className="mb-2 flex items-center gap-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              1. Select Session Duration
            </p>
            <HelpBubble
              title="Session Duration"
              text={HELP_BUBBLES.today.sessionDuration}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {([30, 60, 90] as DurationMinutes[]).map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => setDuration(min)}
                className={`min-h-[48px] rounded-lg border text-sm font-bold transition ${
                  duration === min
                    ? 'border-cinnabar bg-cinnabar text-xuan-card'
                    : 'border-inkborder bg-white text-sumi hover:border-sumi-muted'
                }`}
              >
                {min} min
              </button>
            ))}
          </div>
        </div>

        {/* Immediate Solo vs Partner Quick Toggle */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              2. Training Setup
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setHasPartner(false)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  !hasPartner
                    ? 'border-jade bg-jade text-xuan-card'
                    : 'border-inkborder bg-white text-sumi hover:border-sumi-muted'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                <span>Solo Living Room</span>
              </button>
              <button
                type="button"
                onClick={() => setHasPartner(true)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  hasPartner
                    ? 'border-jade bg-jade text-xuan-card'
                    : 'border-inkborder bg-white text-sumi hover:border-sumi-muted'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>With Partner</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-end gap-2">
            <div
              role="group"
              aria-label="Daily readiness tier"
              className="grid grid-cols-3 gap-1.5"
            >
              {(
                [
                  { tier: 'GREEN', label: 'GREEN', active: 'border-jade bg-jade text-white' },
                  { tier: 'AMBER', label: 'AMBER', active: 'border-brass bg-brass text-sumi-ebony' },
                  { tier: 'RED', label: 'RED', active: 'border-cinnabar bg-cinnabar text-white' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.tier}
                  type="button"
                  aria-pressed={readinessTier === opt.tier}
                  onClick={() => setReadinessTier(opt.tier)}
                  className={`min-h-[36px] rounded-lg border text-[11px] font-bold tracking-wide transition ${
                    readinessTier === opt.tier
                      ? opt.active
                      : 'border-inkborder bg-white text-sumi-muted hover:text-sumi'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-inkborder bg-xuan px-3 py-2.5">
              <div className="text-xs">
                <p className="font-semibold text-sumi">
                  {safetyFlagActive
                    ? `Readiness: ${readinessTier} • Sleep ${sleepHours}h${activeInjuries.length > 0 ? `, ${activeInjuries.length} joint flag` : ''}`
                    : `Readiness: ${readinessTier} • Space: ${spaceTier} • Sleep: ${sleepHours}h`}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowFilters(!showFilters)}
                  className="text-xs font-semibold text-cinnabar underline"
                >
                  {showFilters ? 'Hide Check' : 'Space / Sleep / Injury'}
                </button>
                <HelpBubble
                  title="Space, Sleep & Injury Check"
                  text={HELP_BUBBLES.today.spaceSleepInjuryCheck}
                  align="right"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Concurrent Track Mode (only if White Sash unlocked & Dynamic Spiral selected) */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center gap-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              Active Track Focus
            </p>
            <HelpBubble
              title="Active Track Focus"
              text={HELP_BUBBLES.today.activeTrackFocus(props.hasWhiteSash)}
            />
          </div>
          {props.hasWhiteSash ? (
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'CONCURRENT_30_70', label: '30% No Sash / 70% White Sash' },
                  { id: 'CONCURRENT_50_50', label: '50% / 50% Balanced' },
                  { id: 'SINGLE_NO_SASH', label: 'No Sash Loop Only' },
                  { id: 'SINGLE_WHITE_SASH', label: 'White Sash Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTrackMode(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    trackMode === opt.id
                      ? 'border-sumi bg-sumi text-xuan-card'
                      : 'border-inkborder bg-white text-sumi'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="inline-flex items-center gap-1.5 rounded-lg border border-inkborder bg-xuan px-3 py-1.5 text-xs text-sumi-muted">
              <CheckCircle2 className="h-3.5 w-3.5 text-jade" />
              <span>Vol 1: No Sash Active • Higher Sashes Locked</span>
            </p>
          )}
        </div>

        {showFilters && (
          <div className="mt-4 space-y-3 rounded-lg border border-inkborder bg-xuan p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sumi-muted">
                  Training Space
                </label>
                <select
                  value={spaceTier}
                  onChange={(e) => setSpaceTier(e.target.value as SpaceTier)}
                  className="w-full rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
                >
                  <option value="TIGHT">Tight (&lt;= 2x2m)</option>
                  <option value="STANDARD">Standard (3x3m)</option>
                  <option value="OPEN">Open (5x5m+)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sumi-muted">
                  Last Night&apos;s Sleep (hrs — &lt;6h triggers safe cap)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={16}
                  value={sleepHours}
                  onChange={(e) => setSleepHours(Number(e.target.value))}
                  className="w-full rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-sumi-muted">
                Optional Equipment (Solo Shadow Runs Automatically Without Bag)
              </p>
              <button
                type="button"
                onClick={() => setHasHeavyBag(!hasHeavyBag)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  hasHeavyBag
                    ? 'border-jade bg-jade text-xuan-card'
                    : 'border-inkborder bg-white text-sumi-muted'
                }`}
              >
                {hasHeavyBag ? '✓ Heavy Bag (>=45kg)' : '+ Heavy Bag'}
              </button>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-sumi-muted">
                Active Soreness / Injury Filter (Auto-swaps or removes flagged drills)
              </p>
              <div className="flex flex-wrap gap-2">
                {INJURY_OPTIONS.map((zone) => {
                  const active = activeInjuries.includes(zone);
                  return (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => toggleInjury(zone)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${
                        active
                          ? 'border-cinnabar bg-cinnabar text-xuan-card'
                          : 'border-inkborder bg-white text-sumi-muted'
                      }`}
                    >
                      {zone.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-cinnabar/40 bg-cinnabar/10 p-3 text-xs text-cinnabar">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Mode A / Mode B Launch */}
        <div className="mt-6 space-y-2">
          <div className="flex items-center gap-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
              3. Launch Session
            </p>
            <HelpBubble
              title="Mode A vs Mode B"
              text={HELP_BUBBLES.today.modeLaunchButtons}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={launching !== null || props.accountStatus === 'PAUSED' || (reviewMode && reviewFlags.length === 0)}
              onClick={() => void launchWorkout('MODE_A')}
              className="qmma-btn-primary gap-2"
            >
              <Play className="h-4 w-4" />
              <span>
                {launching === 'MODE_A'
                  ? 'Building Workout...'
                  : reviewMode
                    ? `Start Review Session (${reviewFlags.length})`
                    : workoutType === 'LESSON'
                      ? `Start Workout #${selectedLessonNumber} (Guided Timer)`
                      : `Start Mode A: Guided Timer${props.preferredMode === 'MODE_A' ? ' (Default)' : ''}`}
              </span>
            </button>

            <button
              type="button"
              disabled={launching !== null || props.accountStatus === 'PAUSED' || (reviewMode && reviewFlags.length === 0)}
              onClick={() => void launchWorkout('MODE_B')}
              className="qmma-btn-secondary gap-2"
            >
              <ClipboardList className="h-4 w-4" />
              <span>
                {launching === 'MODE_B'
                  ? 'Building Workout...'
                  : reviewMode
                    ? `Open Review Card (${reviewFlags.length})`
                    : workoutType === 'LESSON'
                      ? `Open Workout #${selectedLessonNumber} (Workout Card)`
                      : `Open Mode B: Scrollable Card${props.preferredMode === 'MODE_B' ? ' (Default)' : ''}`}
              </span>
            </button>
          </div>
          {workoutType === 'LESSON' && (
            <p className="text-right text-[11px] text-sumi-muted">
              Want to browse all 30 workouts?{' '}
              <Link href="/app/curriculum" className="inline-flex items-center gap-0.5 font-semibold text-cinnabar underline">
                Open Curriculum Progress Tracker
                <ArrowRight className="h-3 w-3" />
              </Link>
            </p>
          )}
        </div>
      </section>

      {/* Active Gate Checkpoint Card */}
      {props.activeGate && (
        <section className="qmma-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-sumi-muted">
                  Gate {props.activeGate.gateNumber} Checkpoint • Lesson {props.currentLessonNumber} of{' '}
                  {props.activeGate.unlockAfterLesson}
                </p>
                <HelpBubble
                  title="Active Gate Checkpoint"
                  text={HELP_BUBBLES.today.activeGateCheckpoint}
                />
              </div>
              <h2 className="font-serif text-xl font-bold text-sumi">
                {props.activeGate.gateTitle}
              </h2>
              {props.activeGate.latestSubmissionStatus && (
                <p className="mt-1 text-xs text-sumi-muted">
                  Latest Upload Status:{' '}
                  <strong className="text-sumi">{props.activeGate.latestSubmissionStatus}</strong>
                  {props.activeGate.latestShifuNote
                    ? ` — "${props.activeGate.latestShifuNote}"`
                    : ''}
                </p>
              )}
            </div>

            <Link
              href={`/app/gate/${props.activeGate.gateId}`}
              className={gateReadyToFilm ? 'qmma-btn-primary gap-2' : 'qmma-btn-secondary gap-2'}
            >
              <Video className="h-4 w-4" />
              <span>{gateReadyToFilm ? 'Submit Gate Video' : 'View Gate Checklist'}</span>
            </Link>
          </div>
        </section>
      )}

      {/* Gate-Locked Weekly Goal Control (BR-3.2) */}
      <section className="qmma-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1">
              <h3 className="font-serif text-base font-bold">Weekly Commitment Target (Xx/wk)</h3>
              <HelpBubble
                title="Weekly Commitment Target"
                text={HELP_BUBBLES.today.weeklyCommitmentTarget}
              />
            </div>
            <p className="text-xs text-sumi-muted">
              Locked during active Gates; editable only between Gate Pass and starting the next Gate.
            </p>
          </div>

          {props.activeGate?.atGateBoundaryForGoalEdit ? (
            <div className="flex items-center gap-2">
              <select
                value={goalDraft}
                onChange={(e) => setGoalDraft(Number(e.target.value))}
                className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n}x / wk
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => void saveWeeklyGoal()} className="qmma-btn-secondary">
                Save
              </button>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-inkborder bg-xuan px-3 py-1.5 text-xs font-medium text-sumi-muted">
              <Lock className="h-3.5 w-3.5" />
              <span>Locked at {props.weeklyTarget}x / wk</span>
            </span>
          )}
        </div>
        {goalStatus && <p className="mt-2 text-xs text-jade">{goalStatus}</p>}
      </section>

      {/* Companion Vol 1 Book + Ask Shifu */}
      <section className="qmma-card border-brass/30 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1">
              <p className="font-serif text-sm font-bold text-sumi">
                Read the Illustrated Vol 1 Manual or Ask Shifu
              </p>
              <HelpBubble
                title="Ask Shifu 1:1"
                text={HELP_BUBBLES.today.askShifuCard}
              />
            </div>
            <p className="text-xs text-sumi-muted">
              Browse all 9 illustrated chapters &amp; diagrams anytime, or send a private 1-on-1 question directly to Shifu.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/app/book" className="qmma-btn-secondary !min-h-[40px] gap-2 !px-4 !py-2 text-xs">
              <BookOpen className="h-3.5 w-3.5 text-brass" />
              <span>Open Vol 1 Book</span>
            </Link>
            <Link href="/app/ask" className="qmma-btn-secondary !min-h-[40px] gap-2 !px-4 !py-2 text-xs">
              <MessageSquare className="h-3.5 w-3.5 text-cinnabar" />
              <span>Ask Shifu</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
