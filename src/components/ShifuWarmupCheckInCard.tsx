'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, MessageCircleQuestion } from 'lucide-react';
import {
  loadSavedCheckIn,
  saveCheckIn,
  type ActiveReadinessTier,
} from '@/lib/workouts/checkInStorage';

export const SHIFU_WARMUP_QUESTIONS = [
  {
    title: '1. Sleep & Energy',
    prompt:
      'How did you sleep last night, and how sharp do you feel right now (Fresh / Slightly Off / Wiped)?',
    hint: 'Maps to GREEN (full plan) / AMBER (-30% Phase 6, no DSS) / RED (suppress Phases 5–6, keep Phase 7).',
  },
  {
    title: '2. Joints & Pain Check',
    prompt:
      'Any stiff, twinging, or recovering joints during your first CARs circles (knee, wrist, shoulder, lower back, ankle, elbow)?',
    hint: 'Flags active soreness for safe drill swaps.',
  },
  {
    title: '3. Breath & Heart Rate Ease',
    prompt:
      'Can you breathe calmly through your nose while moving—or are you congested/winded early?',
    hint: 'Signals pursed-lip / non-Valsalva pacing or reduced round intensity.',
  },
  {
    title: '4. Bandwidth & Focus',
    prompt:
      'How much mental energy do you have today (Ready to learn new moves / Keep it to familiar reps)?',
    hint: 'Guides full new-concept reps vs. crisp review tempo.',
  },
] as const;

interface ShifuWarmupCheckInCardProps {
  darkSurface?: boolean;
  defaultOpen?: boolean;
}

const READINESS_HINT: Record<ActiveReadinessTier, string> = {
  GREEN: 'Full Plan (GREEN): Run scheduled phases and new-concept reps normally.',
  AMBER: 'Scale Down (AMBER): Reduce Phase 6 conditioning by ~30% and skip Da Sam Sing today.',
  RED: 'Recovery Only (RED): Suppress Phases 5–6 high-CNS work; keep gentle movement and Phase 7 recovery.',
};

export default function ShifuWarmupCheckInCard({
  darkSurface = false,
  defaultOpen = true,
}: ShifuWarmupCheckInCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [selectedTier, setSelectedTier] = useState<ActiveReadinessTier>('GREEN');

  useEffect(() => {
    setSelectedTier(loadSavedCheckIn().readinessTier);
  }, []);

  function pickTier(tier: ActiveReadinessTier) {
    setSelectedTier(tier);
    const current = loadSavedCheckIn();
    saveCheckIn({ ...current, readinessTier: tier });
  }

  return (
    <div
      className={`rounded-xl border text-xs ${
        darkSurface
          ? 'border-brass/40 bg-black/30 text-xuan-card'
          : 'border-brass/40 bg-brass/[0.06] text-sumi'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
      >
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-brass">
          <MessageCircleQuestion className="h-4 w-4 shrink-0" />
          <span>Shifu Warm-Up Check-In (4 Questions)</span>
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 opacity-75" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 opacity-75" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-white/10 px-3.5 pb-3.5 pt-3">
          <ol className="space-y-2">
            {SHIFU_WARMUP_QUESTIONS.map((q) => (
              <li key={q.title} className="leading-snug">
                <p className="font-semibold">
                  {q.title}:{' '}
                  <span className={darkSurface ? 'font-normal text-xuan-card/90' : 'font-normal text-sumi'}>
                    &ldquo;{q.prompt}&rdquo;
                  </span>
                </p>
                <p className={`text-[11px] ${darkSurface ? 'text-xuan-card/70' : 'text-sumi-muted'}`}>
                  → {q.hint}
                </p>
              </li>
            ))}
          </ol>

          <div
            role="group"
            aria-label="Warm-up readiness scaling"
            className="flex flex-wrap gap-1.5"
          >
            {(
              [
                { tier: 'GREEN', label: 'Full Plan (GREEN)' },
                { tier: 'AMBER', label: 'Scale Down (AMBER)' },
                { tier: 'RED', label: 'Recovery Only (RED)' },
              ] as const
            ).map(({ tier, label }) => {
              const active = selectedTier === tier;
              const activeClass =
                tier === 'GREEN'
                  ? 'border-jade bg-jade text-white'
                  : tier === 'AMBER'
                    ? 'border-brass bg-brass text-sumi-ebony'
                    : 'border-cinnabar bg-cinnabar text-white';
              const idleClass = darkSurface
                ? 'border-white/20 bg-black/25 text-xuan-card/85 hover:bg-white/10'
                : 'border-inkborder bg-white text-sumi hover:border-sumi-muted';
              return (
                <button
                  key={tier}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickTier(tier)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active ? activeClass : idleClass
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <p className={`text-[11px] ${darkSurface ? 'text-xuan-card/80' : 'text-sumi-muted'}`}>
            {READINESS_HINT[selectedTier]} Saved for your next launch.
          </p>
        </div>
      )}
    </div>
  );
}
