'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';

interface HelpBubbleProps {
  text: string;
  title?: string;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top';
  variant?: 'light' | 'dark';
}

export default function HelpBubble({
  text,
  title,
  align = 'left',
  placement = 'bottom',
  variant = 'light',
}: HelpBubbleProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handlePointerDown(e: MouseEvent | TouchEvent) {
      const target = e.target as Node | null;
      if (
        target &&
        !containerRef.current?.contains(target) &&
        !dialogRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open]);

  const alignClass = align === 'right' ? 'sm:right-0' : 'sm:left-0';
  const placementClass =
    placement === 'top' ? 'sm:bottom-full sm:mb-1.5' : 'sm:top-full sm:mt-1.5';

  const popoverNode = open ? (
    <div
      ref={dialogRef}
      id={popoverId}
      role="dialog"
      aria-label={title ? `Help: ${title}` : 'Help explanation'}
      onClick={(e) => e.stopPropagation()}
      className={`fixed inset-x-4 bottom-24 z-50 rounded-xl border border-inkborder bg-xuan-card p-3.5 text-left text-xs leading-relaxed text-sumi shadow-xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:w-72 ${alignClass} ${placementClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-serif text-xs font-bold text-sumi">
          {title || 'How This Works'}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            triggerRef.current?.focus();
          }}
          aria-label="Close help"
          className="-mr-1 -mt-1 rounded p-1 text-sumi-muted hover:bg-xuan hover:text-sumi"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-sumi-muted">{text}</p>
    </div>
  ) : null;

  return (
    <span ref={containerRef} className="relative inline-flex items-center align-middle">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={title ? `Help: ${title}` : 'Section help'}
        className={`-my-2 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cinnabar ${
          variant === 'dark'
            ? 'text-xuan-card/80 hover:text-brass'
            : 'text-sumi-muted hover:text-cinnabar'
        }`}
      >
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold transition ${
            open
              ? 'border-cinnabar bg-cinnabar text-xuan-card'
              : variant === 'dark'
                ? 'border-white/25 bg-sumi text-xuan-card'
                : 'border-inkborder bg-xuan text-sumi-muted'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </button>

      {popoverNode &&
        (isMobile && typeof document !== 'undefined'
          ? createPortal(popoverNode, document.body)
          : popoverNode)}
    </span>
  );
}
