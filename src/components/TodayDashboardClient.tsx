'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, Play, ClipboardList, Video, Lock, CheckCircle2, AlertTriangle, MessageSquare, BookOpen } from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import type { DurationMinutes, InjuryZone, SpaceTier, TrackMode } from '@/engine/types';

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
  currentLessonNumber: number;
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
  const [duration, setDuration] = useState<DurationMinutes>(60);
  const [trackMode, setTrackMode] = useState<TrackMode>(
    props.hasWhiteSash ? 'CONCURRENT_30_70' : 'SINGLE_NO_SASH'
  );
  const [spaceTier, setSpaceTier] = useState<SpaceTier>('STANDARD');
  const [hasPartner, setHasPartner] = useState(false);
  const [hasHeavyBag, setHasHeavyBag] = useState(false);
  const [sleepHours, setSleepHours] = useState<number>(7.5);
  const [activeInjuries, setActiveInjuries] = useState<InjuryZone[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [launching, setLaunching] = useState<'MODE_A' | 'MODE_B' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [goalDraft, setGoalDraft] = useState(props.pendingWeeklyTarget ?? props.weeklyTarget);
  const [goalStatus, setGoalStatus] = useState<string | null>(null);

  const pct = Math.min(100, Math.round((props.weeklyCompleted / Math.max(1, props.weeklyTarget)) * 100));
  const gateReadyToFilm =
    props.activeGate && props.currentLessonNumber >= props.activeGate.unlockAfterLesson;

  function toggleInjury(zone: InjuryZone) {
    setActiveInjuries((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone]
    );
  }

  async function launchWorkout(chosenMode: 'MODE_A' | 'MODE_B') {
    setErrorMsg(null);
    setLaunching(chosenMode);
    try {
      const availableGear: Array<'NONE' | 'WALL' | 'TIMER_ONLY' | 'PARTNER' | 'HEAVY_BAG'> = [
        'NONE',
        'WALL',
        'TIMER_ONLY',
      ];
      if (hasPartner) availableGear.push('PARTNER');
      if (hasHeavyBag) availableGear.push('HEAVY_BAG');

      const res = await fetch('/api/workouts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationMinutes: duration,
          trackMode,
          chosenMode,
          spaceTier,
          availableGear,
          sleepHours,
          activeInjuries,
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

  return (
    <div className="space-y-6">
      {props.accountStatus === 'PAUSED' && (
        <div className="qmma-card border-brass bg-brass/10 p-4 text-sm">
          <strong>Membership Paused:</strong> Your weekly streak ({props.weeklyStreak} weeks) is
          safely frozen. Contact Shifu to resume active training.
        </div>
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

      {/* Primary Hero: <=3 Clicks to Train */}
      <section className="qmma-card border-cinnabar/30 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1">
              <h1 className="font-serif text-2xl font-bold text-sumi">
                Today&apos;s Dynamic Workout
              </h1>
              <HelpBubble
                title="Today's Dynamic Workout"
                text={HELP_BUBBLES.today.todaysDynamicWorkout}
              />
            </div>
            <p className="text-sm text-sumi-muted">
              7-Phase CNS Fatigue Gradient • 3-Engine Pairing • Merzenich 21-Day Spiral
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="text-xs font-semibold text-cinnabar underline"
            >
              {showFilters ? 'Hide Space & Readiness' : 'Space / Sleep / Injury Check'}
            </button>
            <HelpBubble
              title="Space, Sleep & Injury Check"
              text={HELP_BUBBLES.today.spaceSleepInjuryCheck}
              align="right"
            />
          </div>
        </div>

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

        {/* Concurrent Track Mode (only if White Sash unlocked) */}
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
                  Last Night&apos;s Sleep (hrs — &lt;6h triggers safe swap)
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
                Optional Training Gear (Solo Shadow Runs Automatically Without Partner)
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setHasPartner(!hasPartner)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    hasPartner
                      ? 'border-jade bg-jade text-xuan-card'
                      : 'border-inkborder bg-white text-sumi-muted'
                  }`}
                >
                  {hasPartner ? '✓ Training Partner Ready' : '+ Training Partner'}
                </button>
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
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-sumi-muted">
                Active Soreness / Injury Filter (Auto-excludes contraindicated drills)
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
              2. Launch Session Mode
            </p>
            <HelpBubble
              title="Mode A vs Mode B"
              text={HELP_BUBBLES.today.modeLaunchButtons}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={launching !== null || props.accountStatus === 'PAUSED'}
              onClick={() => void launchWorkout('MODE_A')}
              className="qmma-btn-primary gap-2"
            >
              <Play className="h-4 w-4" />
              <span>
                {launching === 'MODE_A'
                  ? 'Building Workout...'
                  : `Start Mode A: Guided Timer${props.preferredMode === 'MODE_A' ? ' (Default)' : ''}`}
              </span>
            </button>

            <button
              type="button"
              disabled={launching !== null || props.accountStatus === 'PAUSED'}
              onClick={() => void launchWorkout('MODE_B')}
              className="qmma-btn-secondary gap-2"
            >
              <ClipboardList className="h-4 w-4" />
              <span>
                {launching === 'MODE_B'
                  ? 'Building Workout...'
                  : `Open Mode B: Scrollable Card${props.preferredMode === 'MODE_B' ? ' (Default)' : ''}`}
              </span>
            </button>
          </div>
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
