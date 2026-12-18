'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BookOpen, Image as ImageIcon, X } from 'lucide-react';
import { useModalA11y } from '@/components/useModalA11y';
import { getTechniqueVisual } from '@/lib/techniqueVisuals';

interface TechniqueVisualAidButtonProps {
  code: string;
  title: string;
}

export default function TechniqueVisualAidButton({
  code,
  title,
}: TechniqueVisualAidButtonProps) {
  const [open, setOpen] = useState(false);
  const { closeButtonRef } = useModalA11y(open, () => setOpen(false));
  const visual = getTechniqueVisual(code);
  if (!visual) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded border border-inkborder bg-xuan px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sumi transition hover:border-brass hover:bg-white"
      >
        <ImageIcon className="h-3 w-3 text-brass" />
        <span>Ink Sketch</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sumi-ebony/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${code} ${title} Lam Sai Wing Visual Aid`}
          onClick={() => setOpen(false)}
        >
          <div
            className="qmma-card flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden bg-xuan-card p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-bold uppercase text-cinnabar">
                  {code} • Lam Sai Wing Visual Aid
                </p>
                <h3 className="truncate font-serif text-base font-bold text-sumi">{title}</h3>
                <p className="truncate text-xs text-sumi-muted">{visual.caption}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={`/app/book?tab=${encodeURIComponent(visual.bookTabId)}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-inkborder bg-white px-2.5 py-1.5 text-xs font-semibold text-cinnabar hover:bg-xuan"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Open Chapter</span>
                </Link>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-inkborder bg-white p-1.5 text-sumi hover:bg-xuan"
                  aria-label="Close sketch"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto rounded-lg bg-xuan p-2">
              <img
                src={visual.imageSrc}
                alt={`${code} ${title}`}
                className="mx-auto max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
