'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play } from 'lucide-react';
import {
  DEFAULT_CHECK_IN_STATE,
  loadSavedCheckIn,
  toAvailableGear,
  type WorkoutCheckInState,
} from '@/lib/workouts/checkInStorage';
import type { DurationMinutes } from '@/engine/types';

interface LessonWorkoutLaunchButtonProps {
  lessonNumber: number;
  isUpNext: boolean;
  preferredMode: 'MODE_A' | 'MODE_B';
  disabled?: boolean;
}

export default function LessonWorkoutLaunchButton({
  lessonNumber,
  isUpNext,
  preferredMode,
  disabled = false,
}: LessonWorkoutLaunchButtonProps) {
  const router = useRouter();
  const [duration, setDuration] = useState<DurationMinutes>(60);
  const [checkIn, setCheckIn] = useState<WorkoutCheckInState>(DEFAULT_CHECK_IN_STATE);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCheckIn(loadSavedCheckIn());
  }, []);

  async function handleLaunch() {
    setErrorMsg(null);
    setLoading(true);
    const liveCheckIn = loadSavedCheckIn();
    setCheckIn(liveCheckIn);
    try {
      const res = await fetch('/api/workouts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationMinutes: duration,
          workoutType: 'LESSON',
          lessonNumber,
          chosenMode: preferredMode,
          spaceTier: liveCheckIn.spaceTier,
          availableGear: toAvailableGear(liveCheckIn),
          sleepHours: liveCheckIn.sleepHours,
          activeInjuries: liveCheckIn.activeInjuries,
          readinessTier: liveCheckIn.readinessTier,
        }),
      });
      const data = (await res.json()) as { sessionId?: string; error?: string };
      if (!res.ok || !data.sessionId) {
        setErrorMsg(data.error || 'Could not start workout');
        setLoading(false);
        return;
      }
      router.push(`/app/workout/${data.sessionId}`);
    } catch {
      setErrorMsg('Network error starting workout');
      setLoading(false);
    }
  }

  const peekTone =
    checkIn.readinessTier === 'RED' || checkIn.sleepHours < 6
      ? 'text-cinnabar'
      : checkIn.readinessTier === 'AMBER' || checkIn.activeInjuries.length > 0
        ? 'text-brass'
        : 'text-sumi-muted';

  return (
    <div className="mt-3 border-t border-inkborder pt-2.5">
      <p className={`mb-2 text-[10px] font-medium ${peekTone}`}>
        Check-in: <strong className="uppercase">{checkIn.readinessTier}</strong> •{' '}
        {checkIn.sleepHours}h sleep
        {checkIn.activeInjuries.length > 0
          ? ` • ${checkIn.activeInjuries.length} joint flag${checkIn.activeInjuries.length === 1 ? '' : 's'}`
          : ''}{' '}
        ·{' '}
        <Link href="/app/today" className="underline hover:text-sumi">
          Edit
        </Link>
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Workout duration"
          className="inline-flex rounded-md border border-inkborder bg-xuan p-0.5 text-[11px] font-semibold"
        >
          {([30, 60, 90] as DurationMinutes[]).map((min) => (
            <button
              key={min}
              type="button"
              aria-pressed={duration === min}
              onClick={() => setDuration(min)}
              className={`rounded px-2 py-0.5 transition ${
                duration === min
                  ? 'bg-sumi text-xuan-card'
                  : 'text-sumi-muted hover:text-sumi'
              }`}
            >
              {min}m
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={disabled || loading}
          onClick={() => void handleLaunch()}
          className={
            isUpNext
              ? 'qmma-btn-primary !min-h-[34px] gap-1.5 !px-3 !py-1.5 text-xs'
              : 'qmma-btn-secondary !min-h-[34px] gap-1.5 !px-3 !py-1.5 text-xs'
          }
        >
          <Play className="h-3 w-3" />
          <span>
            {loading
              ? 'Starting...'
              : isUpNext
                ? 'Start Up-Next Workout'
                : `Run Workout #${lessonNumber}`}
          </span>
        </button>
      </div>
      {errorMsg && <p className="mt-1.5 text-[11px] text-cinnabar">{errorMsg}</p>}
    </div>
  );
}
