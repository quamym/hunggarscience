'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Play } from 'lucide-react';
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
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleLaunch() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/workouts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationMinutes: duration,
          workoutType: 'LESSON',
          lessonNumber,
          chosenMode: preferredMode,
          spaceTier: 'STANDARD',
          availableGear: ['NONE', 'WALL', 'TIMER_ONLY'],
          sleepHours: 7.5,
          activeInjuries: [],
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

  return (
    <div className="mt-3 border-t border-inkborder pt-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-inkborder bg-xuan p-0.5 text-[11px] font-semibold">
          {([30, 60, 90] as DurationMinutes[]).map((min) => (
            <button
              key={min}
              type="button"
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
