'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Compass, Headphones, ShieldCheck } from 'lucide-react';
import WebsiteTourOverlay from '@/components/WebsiteTourOverlay';
import { WELCOME_COPY } from '@/lib/tutorialCopy';
import type { WelcomeMediaPayload } from '@/lib/welcomeMedia';

interface WelcomeClientProps {
  displayName: string;
  initialMedia: WelcomeMediaPayload;
  isReplay?: boolean;
}

export default function WelcomeClient({
  displayName,
  initialMedia,
  isReplay = false,
}: WelcomeClientProps) {
  const router = useRouter();
  const [media, setMedia] = useState<WelcomeMediaPayload>(initialMedia);
  const [entering, setEntering] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  // Refresh presigned R2 URL on mount if media exists so replays never hit an expired link
  useEffect(() => {
    let active = true;
    fetch('/api/media/welcome-video')
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as WelcomeMediaPayload;
        if (active && data && 'mediaType' in data) {
          setMedia(data);
        }
      })
      .catch(() => {
        // Keep initialMedia fallback quietly without surfacing console errors
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleEnterToday() {
    setEntering(true);
    try {
      await fetch('/api/onboarding/welcome-seen', { method: 'POST' });
    } catch {
      // Non-blocking fallback so student always enters Today dashboard
    }
    router.push('/app/today');
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="qmma-card overflow-hidden border-cinnabar/30 p-6 sm:p-8">
        <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-cinnabar">
          <ShieldCheck className="h-3.5 w-3.5" />
          {WELCOME_COPY.eyebrow}
          {isReplay ? ' • Replay' : ''}
        </p>

        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-sumi sm:text-4xl">
          {WELCOME_COPY.getHeading(displayName)}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-sumi-muted sm:text-base">
          {WELCOME_COPY.subhead}
        </p>

        {/* Option 2C: Video -> Audio Greeting -> Clean Orientation Card */}
        {media.mediaType === 'video' && media.signedUrl && (
          <div className="mt-6 overflow-hidden rounded-xl border border-inkborder bg-sumi-ebony">
            <div className="relative aspect-video w-full">
              <video
                src={media.signedUrl}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        )}

        {media.mediaType === 'audio' && media.signedUrl && (
          <div className="mt-6 rounded-xl border border-brass/50 bg-xuan p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cinnabar/10 text-cinnabar">
                <Headphones className="h-4 w-4" />
              </div>
              <div>
                <p className="font-serif text-sm font-bold text-sumi">
                  Shifu Welcome Audio Greeting
                </p>
                <p className="text-xs text-sumi-muted">
                  Listen to Shifu&apos;s quick portal greeting before launching your first workout.
                </p>
              </div>
            </div>
            <audio
              src={media.signedUrl}
              controls
              preload="metadata"
              className="mt-3 w-full"
            />
          </div>
        )}

        {media.mediaType === 'none' && (
          <div className="mt-6 rounded-xl border border-inkborder bg-xuan px-4 py-3 text-xs text-sumi-muted">
            {WELCOME_COPY.audioStatusPendingNote}
          </div>
        )}

        {/* 3-Bullet Orientation Card */}
        <div className="mt-6 space-y-3 rounded-xl border border-inkborder bg-white p-5">
          {WELCOME_COPY.bullets.map((bullet, idx) => (
            <div key={bullet.title} className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-jade" />
              <div>
                <p className="font-serif text-sm font-bold text-sumi">
                  {idx + 1}. {bullet.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-sumi-muted">{bullet.body}</p>
              </div>
            </div>
          ))}
        </div>

        {/* CTAs */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={entering}
            onClick={() => void handleEnterToday()}
            className="qmma-btn-primary gap-2"
          >
            <span>{entering ? 'Opening Today...' : WELCOME_COPY.primaryCta}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="qmma-btn-secondary gap-2"
          >
            <Compass className="h-4 w-4 text-cinnabar" />
            <span>{WELCOME_COPY.secondaryCta}</span>
          </button>
        </div>
      </section>

      <WebsiteTourOverlay
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        initialTrackId="quick-start"
      />
    </div>
  );
}
