'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Maximize2, X } from 'lucide-react';
import { useModalA11y } from '@/components/useModalA11y';

interface VisualAidFigureProps {
  src: string;
  alt: string;
  caption: string;
  badge?: string;
  bookTabId?: string;
  compact?: boolean;
  darkSurface?: boolean;
}

export default function VisualAidFigure({
  src,
  alt,
  caption,
  badge,
  bookTabId,
  compact = false,
  darkSurface = false,
}: VisualAidFigureProps) {
  const [open, setOpen] = useState(false);
  const [retryCount, setRetryCount] = useState<0 | 1>(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const retryTimerRef = useRef<number | null>(null);
  const { closeButtonRef } = useModalA11y(open, () => setOpen(false));

  useEffect(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setRetryCount(0);
    setLoadFailed(false);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [src]);

  const imgSrc = retryCount > 0 ? `${src}${src.includes('?') ? '&' : '?'}retry=${retryCount}` : src;

  function handleImgError() {
    if (retryCount < 1) {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        setRetryCount(1);
      }, 650);
    } else {
      setLoadFailed(true);
    }
  }

  return (
    <>
      <div
        className={`overflow-hidden rounded-xl border ${
          darkSurface
            ? 'border-white/15 bg-xuan-card text-sumi'
            : 'border-inkborder bg-xuan-card text-sumi'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group block w-full cursor-zoom-in text-left"
          aria-label={`Enlarge visual aid: ${alt}`}
        >
          {badge && (
            <span className="flex items-center justify-between border-b border-inkborder bg-xuan px-3 py-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-cinnabar">
                {badge}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sumi-muted group-hover:text-cinnabar">
                <Maximize2 className="h-3 w-3" />
                <span>Enlarge</span>
              </span>
            </span>
          )}

          <span className="relative block bg-xuan p-1.5">
            {loadFailed ? (
              <span
                className={`flex items-center justify-center rounded-lg border border-dashed border-inkborder bg-white/70 px-3 py-6 text-center text-[11px] font-medium text-sumi-muted ${
                  compact ? 'min-h-[6rem]' : 'min-h-[8rem]'
                }`}
              >
                Visual aid temporarily unavailable — tap Open Book Section or refresh
              </span>
            ) : (
              <img
                src={imgSrc}
                alt={alt}
                loading="lazy"
                onLoad={() => setLoadFailed(false)}
                onError={handleImgError}
                className={`mx-auto w-full rounded-lg object-contain transition group-hover:opacity-95 ${
                  compact ? 'max-h-40 sm:max-h-44' : 'max-h-60 sm:max-h-72'
                }`}
              />
            )}
            {!badge && !loadFailed && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-inkborder bg-xuan-card/90 px-2 py-0.5 text-[10px] font-semibold text-sumi shadow-sm">
                <Maximize2 className="h-2.5 w-2.5 text-cinnabar" />
                Zoom
              </span>
            )}
          </span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-inkborder/80 bg-white px-3 py-1.5 text-[11px]">
          <span className="line-clamp-1 font-medium text-sumi-muted">{caption}</span>
          {bookTabId && (
            <Link
              href={`/app/book?tab=${encodeURIComponent(bookTabId)}`}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-cinnabar hover:underline"
            >
              <BookOpen className="h-3 w-3" />
              <span>Read Chapter</span>
            </Link>
          )}
        </div>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sumi-ebony/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setOpen(false)}
        >
          <div
            className="qmma-card relative flex max-h-[92vh] max-w-5xl flex-col overflow-hidden bg-xuan-card p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <div className="min-w-0">
                {badge && (
                  <p className="font-mono text-[10px] font-bold uppercase text-cinnabar">{badge}</p>
                )}
                <p className="truncate font-serif text-sm font-bold text-sumi">{caption}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {bookTabId && (
                  <Link
                    href={`/app/book?tab=${encodeURIComponent(bookTabId)}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-inkborder bg-white px-2.5 py-1.5 text-xs font-semibold text-cinnabar hover:bg-xuan"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Open Book Section</span>
                  </Link>
                )}
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-inkborder bg-white p-1.5 text-sumi hover:bg-xuan"
                  aria-label="Close visual aid"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto rounded-lg bg-xuan p-2">
              <img
                src={imgSrc}
                alt={alt}
                onError={handleImgError}
                className="mx-auto max-h-[78vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
