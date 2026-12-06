'use client';

import { BookOpen, Headphones, Play, Sparkles } from 'lucide-react';
import Link from 'next/link';
import VisualAidFigure from '@/components/VisualAidFigure';
import { PHASE_VISUALS } from '@/lib/techniqueVisuals';
import audioOverviewsSeed from '../../seed/vol-1-no-sash/audio_overviews.json';

export default function CurriculumMediaBar() {
  function playEpisode(overviewId: string) {
    window.dispatchEvent(
      new CustomEvent('qmma:play-audio', { detail: { trackKey: overviewId, startSec: 0 } })
    );
  }

  return (
    <section className="space-y-4">
      {/* Quick Launch Strip: Illustrated Book & 3 Biomech Atlases */}
      <div className="qmma-card border-cinnabar/30 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-cinnabar">
              Vol 1 Complete Companion Suite
            </p>
            <h2 className="font-serif text-xl font-bold text-sumi">
              Full Scientific Hung Gar Book &amp; Biomechanics Atlases
            </h2>
            <p className="mt-0.5 text-xs text-sumi-muted">
              Read all 9 Chapters + Appendix A inside the portal, or open any interactive NS-01–NS-36 motion atlas.
            </p>
          </div>
          <Link href="/app/book" className="qmma-btn-primary !min-h-[42px] gap-2 !px-4 !py-2 text-xs">
            <BookOpen className="h-4 w-4" />
            <span>Open Full Vol 1 Book</span>
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href="/diagrams/vol-1/ns01-ns06.html"
            target="_blank"
            rel="noopener noreferrer"
            className="qmma-btn-secondary !min-h-[34px] !px-3 !py-1 text-xs"
          >
            Atlas 1: NS-01–06 (Stances &amp; Guard)
          </a>
          <a
            href="/diagrams/vol-1/ns07-ns16.html"
            target="_blank"
            rel="noopener noreferrer"
            className="qmma-btn-secondary !min-h-[34px] !px-3 !py-1 text-xs"
          >
            Atlas 2: NS-07–16 (Footwork, Strikes &amp; Bridges)
          </a>
          <a
            href="/diagrams/vol-1/ns17-ns36.html"
            target="_blank"
            rel="noopener noreferrer"
            className="qmma-btn-secondary !min-h-[34px] !px-3 !py-1 text-xs"
          >
            Atlas 3: NS-17–36 (Bridges, Kicks, Haptics &amp; Taolu)
          </a>
        </div>
      </div>

      {/* 9 Audio Deep-Dive Episode Cards */}
      <div className="qmma-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-brass" />
            <h2 className="font-serif text-lg font-bold text-sumi">
              Vol 1 NotebookLM Audio Overviews ({audioOverviewsSeed.overviews.length} Episodes •{' '}
              {audioOverviewsSeed.total_duration_formatted})
            </h2>
          </div>
          <span className="font-mono text-[11px] text-sumi-muted">
            Plays in persistent lock-screen player below
          </span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {audioOverviewsSeed.overviews.map((ep) => (
            <button
              key={ep.overview_id}
              type="button"
              onClick={() => playEpisode(ep.overview_id)}
              className="group flex items-start justify-between gap-2 rounded-lg border border-inkborder bg-white p-3 text-left transition hover:border-cinnabar/50 hover:bg-xuan"
            >
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold uppercase text-cinnabar">
                  {ep.overview_id} • {ep.duration_formatted}
                </p>
                <p className="mt-0.5 line-clamp-2 font-serif text-xs font-bold text-sumi">
                  {ep.title}
                </p>
              </div>
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cinnabar/10 text-cinnabar transition group-hover:bg-cinnabar group-hover:text-xuan-card">
                <Play className="h-3.5 w-3.5 pl-0.5" />
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 7-Phase Lam Sai Wing Visual Atlas */}
      <div className="qmma-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cinnabar" />
            <h2 className="font-serif text-lg font-bold text-sumi">
              7-Phase Lam Sai Wing Training Plates (Click Any Plate to Zoom)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-sumi-muted">
            Embedded inside every daily workout
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([1, 2, 3, 4, 5, 6, 7] as const).map((idx) => {
            const p = PHASE_VISUALS[idx];
            return (
              <VisualAidFigure
                key={idx}
                src={p.imageSrc}
                alt={p.title}
                caption={p.title}
                badge={`Phase ${idx}`}
                bookTabId={p.bookTabId}
                compact
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
