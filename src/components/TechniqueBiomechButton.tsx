'use client';

import { useState } from 'react';
import { Activity, ExternalLink, X } from 'lucide-react';
import { useModalA11y } from '@/components/useModalA11y';
import { getBiomechDiagramUrl } from '@/lib/biomechDiagrams';

interface TechniqueBiomechButtonProps {
  code: string;
  title: string;
  compact?: boolean;
}

export default function TechniqueBiomechButton({
  code,
  title,
  compact = true,
}: TechniqueBiomechButtonProps) {
  const [open, setOpen] = useState(false);
  const { closeButtonRef } = useModalA11y(open, () => setOpen(false));
  const url = getBiomechDiagramUrl(code);
  if (!url) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? 'ml-1.5 inline-flex items-center gap-1 rounded border border-inkborder bg-xuan px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cinnabar transition hover:border-cinnabar/50 hover:bg-white'
            : 'qmma-btn-secondary !min-h-[36px] gap-1.5 !px-3 !py-1.5 text-xs'
        }
      >
        <Activity className="h-3 w-3" />
        <span>Biomechanics</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sumi-ebony/75 p-3 sm:p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${code} ${title} Biomechanical Vector Card`}
          onClick={() => setOpen(false)}
        >
          <div
            className="qmma-card flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden border border-inkborder bg-xuan-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-inkborder px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-bold uppercase text-cinnabar">{code}</p>
                <h3 className="truncate font-serif text-base font-bold text-sumi">{title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-inkborder bg-xuan px-2.5 py-1.5 text-xs font-medium text-sumi hover:bg-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Open Fullscreen</span>
                </a>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-inkborder p-1.5 text-sumi-muted hover:bg-xuan hover:text-sumi"
                  aria-label="Close biomechanics diagram"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <iframe
              src={url}
              title={`${code} ${title} Interactive Biomechanics`}
              sandbox="allow-scripts allow-same-origin"
              className="h-full w-full flex-1 border-0 bg-xuan"
            />
          </div>
        </div>
      )}
    </>
  );
}
