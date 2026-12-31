'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Flag,
  ShieldAlert,
  Sparkles,
  User,
} from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import ShifuWarmupCheckInCard from '@/components/ShifuWarmupCheckInCard';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import type { BlockCoachingDetail, WorkoutBlock } from '@/engine/types';

interface WorkoutCoachingCardProps {
  block: WorkoutBlock;
  stepNumber: number;
  totalSteps: number;
  sectionShortTitle: string;
  coaching: BlockCoachingDetail;
  darkSurface?: boolean;
  isMinor?: boolean;
  isFlowTimerRunning?: boolean;
  needsReview?: boolean;
  onToggleReview?: () => void;
  showWarmupCheckIn?: boolean;
  warmupDefaultOpen?: boolean;
}

export default function WorkoutCoachingCard({
  block,
  stepNumber,
  totalSteps,
  sectionShortTitle,
  coaching,
  darkSurface = false,
  isMinor = false,
  isFlowTimerRunning = false,
  needsReview = false,
  onToggleReview,
  showWarmupCheckIn = false,
  warmupDefaultOpen = true,
}: WorkoutCoachingCardProps) {
  const hideFaultsForFlow = Boolean(coaching.isFlowRound && isFlowTimerRunning);

  const labelTone = darkSurface ? 'text-brass' : 'text-cinnabar';
  const bodyTone = darkSurface ? 'text-xuan-card/90' : 'text-sumi';
  const mutedTone = darkSurface ? 'text-xuan-card/70' : 'text-sumi-muted';
  const tileBg = darkSurface
    ? 'border-white/15 bg-black/30'
    : 'border-inkborder bg-xuan/70';

  return (
    <div className="space-y-3">
      {/* Context Badges */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span
          className={`rounded px-2 py-0.5 font-mono font-bold ${
            darkSurface ? 'bg-white/10 text-xuan-card' : 'bg-sumi text-xuan-card'
          }`}
        >
          STEP {stepNumber} / {totalSteps}
        </span>
        <span
          className={`rounded border px-2 py-0.5 font-semibold ${
            darkSurface
              ? 'border-white/15 text-xuan-card/80'
              : 'border-inkborder bg-xuan text-sumi-muted'
          }`}
        >
          {sectionShortTitle}
        </span>
        {coaching.isNewConcept ? (
          <span className="rounded bg-cinnabar px-2 py-0.5 font-bold uppercase tracking-wide text-xuan-card">
            New Today
          </span>
        ) : (
          <span
            className={`rounded px-2 py-0.5 font-semibold ${
              darkSurface ? 'bg-white/10 text-xuan-card/75' : 'bg-xuan text-sumi-muted'
            }`}
          >
            Review
          </span>
        )}
        {coaching.partnerDrillMode === 'SOLO_ADAPTED' && (
          <span className="inline-flex items-center gap-1 rounded bg-jade/20 px-2 py-0.5 font-semibold text-jade">
            <User className="h-3 w-3" />
            Solo Adapted
          </span>
        )}
        {coaching.cantoneseLabel && (
          <span className={`font-medium ${mutedTone}`}>{coaching.cantoneseLabel}</span>
        )}
        {onToggleReview && (
          <button
            type="button"
            aria-pressed={needsReview}
            onClick={onToggleReview}
            className={`ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
              needsReview
                ? 'border-brass bg-brass text-sumi-ebony'
                : darkSurface
                  ? 'border-white/20 bg-white/5 text-xuan-card/85 hover:bg-white/10'
                  : 'border-inkborder bg-white text-sumi-muted hover:text-sumi'
            }`}
          >
            <Flag className="h-3 w-3" />
            <span>
              {needsReview
                ? 'Needs Review ✓ (Clear)'
                : 'Mark: Needs Review (Not Proficient Yet)'}
            </span>
          </button>
        )}
      </div>

      {/* Collapsible Shifu 4-Question Warm-Up Check-In (Exercise 1 only) */}
      {showWarmupCheckIn && (
        <ShifuWarmupCheckInCard
          darkSurface={darkSurface}
          defaultOpen={warmupDefaultOpen}
        />
      )}

      {/* 4-Tile Sets / Reps / Rest / Breath Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={`rounded-lg border p-2.5 ${tileBg}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedTone}`}>Sets</p>
          <p className={`mt-0.5 text-xs font-bold ${bodyTone}`}>{coaching.setsLabel}</p>
        </div>
        <div className={`rounded-lg border p-2.5 ${tileBg}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedTone}`}>
            Reps / Hold
          </p>
          <p className={`mt-0.5 text-xs font-bold ${bodyTone}`}>{coaching.repsOrHoldLabel}</p>
        </div>
        <div className={`rounded-lg border p-2.5 ${tileBg}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedTone}`}>Rest</p>
          <p className={`mt-0.5 text-xs font-bold ${bodyTone}`}>{coaching.restLabel}</p>
        </div>
        <div className={`rounded-lg border p-2.5 ${tileBg}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedTone}`}>
            Tempo / Breath
          </p>
          <p className={`mt-0.5 text-xs font-bold ${bodyTone}`}>{coaching.tempoOrBreathLabel}</p>
        </div>
      </div>

      {/* Active Safety Cap Pills */}
      {(block.prescription.isometricHoldSec || block.prescription.daSamSingCycles) && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {block.prescription.isometricHoldSec ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono font-semibold ${
                darkSurface
                  ? 'border-brass/40 bg-brass/10 text-brass'
                  : 'border-brass/50 bg-brass/10 text-sumi'
              }`}
            >
              Hold Cap &lt;= {block.prescription.isometricHoldSec}s (Baar &lt;= 600s/session — 10 min hold cap)
            </span>
          ) : null}
          {block.prescription.daSamSingCycles ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono font-semibold ${
                darkSurface
                  ? 'border-brass/40 bg-brass/10 text-brass'
                  : 'border-brass/50 bg-brass/10 text-sumi'
              }`}
            >
              {block.prescription.daSamSingCycles} cycles MAX (Rubin &lt;= 48, &gt;= 48h bone rest)
            </span>
          ) : null}
        </div>
      )}

      {/* One-Cue Wulf External Focus Callout */}
      <div
        className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 ${
          darkSurface
            ? 'border-brass/40 bg-brass/10 text-xuan-card'
            : 'border-brass/50 bg-brass/10 text-sumi'
        }`}
      >
        <Compass className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
        <div className="text-xs">
          <span className={`font-bold uppercase tracking-wide ${labelTone}`}>
            Focus Cue:{' '}
          </span>
          <span className="font-semibold">&ldquo;{coaching.wulfCue}&rdquo;</span>
        </div>
      </div>

      {/* Solo Living-Room Setup (shown prominently when adapted for solo) */}
      {coaching.partnerDrillMode === 'SOLO_ADAPTED' && coaching.soloAdaptation && (
        <div
          className={`rounded-lg border px-3 py-2.5 text-xs ${
            darkSurface
              ? 'border-jade/50 bg-jade/15 text-xuan-card'
              : 'border-jade/40 bg-jade/10 text-sumi'
          }`}
        >
          <p className="mb-0.5 font-bold uppercase tracking-wide text-jade">
            Solo Living-Room Setup
          </p>
          <p>{coaching.soloAdaptation}</p>
        </div>
      )}

      {/* Numbered How-To Steps */}
      <div
        className={`rounded-xl border p-3.5 ${
          darkSurface ? 'border-white/15 bg-sumi' : 'border-inkborder bg-white'
        }`}
      >
        <div className="mb-2 flex items-center gap-1">
          <p className={`text-xs font-bold uppercase tracking-wider ${labelTone}`}>
            How to Run This Drill
          </p>
          <HelpBubble
            title="Form & Execution Cues"
            text={HELP_BUBBLES.workoutSession.formExecutionCues}
            variant={darkSurface ? 'dark' : 'light'}
          />
        </div>
        <ol className={`list-decimal space-y-1.5 pl-5 text-xs leading-relaxed ${bodyTone}`}>
          {coaching.howToSteps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>

      {/* Things to Look Out For (Auto-hidden during active Flow timer — Limb Transient Hypofrontality) */}
      {hideFaultsForFlow ? (
        <div className="flex items-center gap-2 rounded-lg border border-jade/40 bg-jade/15 px-3 py-2.5 text-xs text-xuan-card">
          <Sparkles className="h-4 w-4 shrink-0 text-jade" />
          <span>
            <strong>Flow Round Active:</strong> Zero mid-rep critique—mistakes are free telemetry.
            Coaching checks unlock when you pause or finish the round.
          </span>
        </div>
      ) : (
        coaching.watchOutFor.length > 0 && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              darkSurface
                ? 'border-cinnabar/40 bg-cinnabar/10 text-xuan-card'
                : 'border-cinnabar/25 bg-cinnabar/[0.04] text-sumi'
            }`}
          >
            <p className={`mb-1.5 flex items-center gap-1.5 font-bold uppercase tracking-wide ${darkSurface ? 'text-brass' : 'text-cinnabar'}`}>
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Things to Look Out For</span>
            </p>
            <ul className="space-y-1.5">
              {coaching.watchOutFor.map((item, idx) => (
                <li key={idx} className="leading-snug">
                  <span className="font-semibold">Watch out:</span> {item.fault}{' '}
                  <span className={darkSurface ? 'text-jade' : 'font-semibold text-jade'}>
                    Fix:
                  </span>{' '}
                  {item.fix}
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {/* Minor <18 Adjustment */}
      {isMinor && coaching.minorAdjustment && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            darkSurface
              ? 'border-jade/40 bg-jade/15 text-xuan-card'
              : 'border-jade/40 bg-jade/10 text-sumi'
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-jade" />
          <div>
            <strong className="text-jade">&lt;18 Youth-Safe Adjustment:</strong>{' '}
            {coaching.minorAdjustment}
          </div>
        </div>
      )}

      {/* Non-Negotiable Safety Lock */}
      {coaching.safetyNote && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${
            darkSurface
              ? 'border-brass/40 bg-black/25 text-xuan-card/85'
              : 'border-brass/50 bg-brass/10 text-sumi'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
          <span>
            <strong>Safety Rule:</strong> {coaching.safetyNote}
          </span>
        </div>
      )}

      {/* Collapsible Joint-Friendly / Exam-Legal Modification */}
      {coaching.orthopaedicRegression && (
        <details
          className={`rounded-lg border px-3 py-2 text-xs ${
            darkSurface
              ? 'border-white/15 bg-black/20 text-xuan-card/85'
              : 'border-inkborder bg-xuan/50 text-sumi-muted'
          }`}
        >
          <summary className="cursor-pointer font-semibold">
            Joint-Friendly Modification (Exam-Legal)
          </summary>
          <p className="mt-1.5 leading-relaxed">{coaching.orthopaedicRegression}</p>
        </details>
      )}
    </div>
  );
}
