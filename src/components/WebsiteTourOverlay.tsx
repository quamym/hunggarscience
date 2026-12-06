'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight, Compass, PlayCircle, X } from 'lucide-react';
import { TUTORIAL_TRACKS, type TutorialTrackId } from '@/lib/tutorialCopy';

interface WebsiteTourOverlayProps {
  open: boolean;
  onClose: () => void;
  initialTrackId?: TutorialTrackId;
}

export default function WebsiteTourOverlay({
  open,
  onClose,
  initialTrackId = 'quick-start',
}: WebsiteTourOverlayProps) {
  const pathname = usePathname();
  const [activeTrackId, setActiveTrackId] = useState<TutorialTrackId>(initialTrackId);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setActiveTrackId(initialTrackId);
    setStepIndex(0);
  }, [open, initialTrackId]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeTrack =
    TUTORIAL_TRACKS.find((t) => t.id === activeTrackId) ?? TUTORIAL_TRACKS[0];
  const currentStep = activeTrack.steps[stepIndex] ?? activeTrack.steps[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex >= activeTrack.steps.length - 1;
  const onWelcomePage = pathname?.startsWith('/app/welcome');

  function selectTrack(id: TutorialTrackId) {
    setActiveTrackId(id);
    setStepIndex(0);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-sumi-ebony/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qmma-tour-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qmma-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-b-none border border-inkborder bg-xuan-card shadow-2xl sm:rounded-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-inkborder px-5 py-4">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-cinnabar">
              <Compass className="h-3.5 w-3.5" />
              Portal Walkthrough
            </p>
            <h2 id="qmma-tour-drawer-title" className="mt-0.5 font-serif text-xl font-bold text-sumi">
              Choose a Guided Track
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close walkthrough drawer"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-inkborder text-sumi-muted transition hover:bg-xuan hover:text-sumi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selectable 3-Track Tabs */}
        <div className="grid gap-2 border-b border-inkborder bg-xuan px-5 py-3 sm:grid-cols-3">
          {TUTORIAL_TRACKS.map((track) => {
            const active = track.id === activeTrack.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => selectTrack(track.id)}
                className={`rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? 'border-cinnabar bg-cinnabar text-xuan-card shadow-sm'
                    : 'border-inkborder bg-xuan-card text-sumi hover:border-sumi-muted'
                }`}
              >
                <p className="text-xs font-bold leading-snug">{track.title}</p>
                <p
                  className={`mt-0.5 font-mono text-[11px] ${
                    active ? 'text-xuan-card/85' : 'text-sumi-muted'
                  }`}
                >
                  {track.durationLabel} • {track.steps.length} steps
                </p>
              </button>
            );
          })}
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-cinnabar">
              Step {stepIndex + 1} of {activeTrack.steps.length}
            </span>
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Track steps">
              {activeTrack.steps.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Go to step ${idx + 1}: ${s.title}`}
                  className={`h-2.5 rounded-full transition-all ${
                    idx === stepIndex ? 'w-6 bg-cinnabar' : 'w-2.5 bg-inkborder hover:bg-sumi-muted'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-inkborder bg-white p-5">
            <h3 className="font-serif text-lg font-bold text-sumi">{currentStep.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-sumi-muted">{currentStep.body}</p>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-inkborder bg-xuan px-5 py-3.5">
          {!onWelcomePage ? (
            <Link
              href="/app/welcome?replay=1"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-cinnabar underline hover:text-cinnabar-dark"
            >
              <PlayCircle className="h-4 w-4" />
              <span>Replay Shifu Welcome Page</span>
            </Link>
          ) : (
            <span className="text-xs text-sumi-muted">
              Switch tracks anytime above or press Esc to close.
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirstStep}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="qmma-btn-secondary !min-h-[40px] gap-1 !px-3.5 !py-2 text-xs"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Previous</span>
            </button>

            {!isLastStep ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(activeTrack.steps.length - 1, i + 1))}
                className="qmma-btn-primary !min-h-[40px] gap-1 !px-4 !py-2 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="qmma-btn-primary !min-h-[40px] !px-4 !py-2 text-xs"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
