'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Maximize2,
  Menu,
  Search,
  X,
} from 'lucide-react';
import TechniqueBiomechButton from '@/components/TechniqueBiomechButton';
import { useModalA11y } from '@/components/useModalA11y';
import vol1BookRaw from '@/data/vol1Book.json';
import audioOverviewsSeed from '../../seed/vol-1-no-sash/audio_overviews.json';

interface BookRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
  href?: string;
  tabRef?: string;
}

interface BookFigure {
  type: 'figure';
  src: string;
  alt: string;
  caption?: string;
  bespokePlate?: boolean;
}

interface BookTableCellParagraph {
  runs: BookRun[];
  figures?: BookFigure[];
}

type BookBlock =
  | {
      type: 'heading';
      level: number;
      isSubtitle?: boolean;
      id?: string;
      runs: BookRun[];
    }
  | {
      type: 'paragraph';
      runs: BookRun[];
    }
  | {
      type: 'list';
      ordered: boolean;
      items: Array<{ level: number; runs: BookRun[] }>;
    }
  | {
      type: 'table';
      rows: BookTableCellParagraph[][][];
    }
  | BookFigure;

interface BookChapter {
  tabId: string;
  parentId?: string | null;
  isSubtab?: boolean;
  title: string;
  audioOverviewId?: string | null;
  linkedTechniques?: string[];
  blocks: BookBlock[];
}

interface Vol1BookData {
  version: string;
  bookTitle: string;
  subtitle: string;
  author: string;
  chapters: BookChapter[];
}

const BOOK = vol1BookRaw as unknown as Vol1BookData;

type BookAudioOverview = (typeof audioOverviewsSeed.overviews)[number];

const AUDIO_META_BY_ID = new Map<string, BookAudioOverview>(
  audioOverviewsSeed.overviews.map((ep): [string, BookAudioOverview] => [
    ep.overview_id,
    ep,
  ])
);

const TECH_TITLES: Record<string, string> = Object.fromEntries(
  Array.from({ length: 36 }, (_, i) => {
    const code = `NS-${String(i + 1).padStart(2, '0')}`;
    return [code, code];
  })
);

function runsToText(runs?: BookRun[]): string {
  return (runs ?? []).map((r) => r.text).join('');
}

function chapterSearchText(ch: BookChapter): string {
  const parts: string[] = [ch.title, ...(ch.linkedTechniques ?? [])];
  for (const blk of ch.blocks ?? []) {
    if (blk.type === 'heading' || blk.type === 'paragraph') {
      parts.push(runsToText(blk.runs));
    } else if (blk.type === 'list') {
      for (const it of blk.items ?? []) parts.push(runsToText(it.runs));
    } else if (blk.type === 'figure') {
      parts.push(blk.alt, blk.caption ?? '');
    } else if (blk.type === 'table') {
      for (const row of blk.rows ?? []) {
        for (const cell of row) {
          for (const para of cell) parts.push(runsToText(para.runs));
        }
      }
    }
  }
  return parts.join(' ').toLowerCase();
}

export default function Vol1BookReaderClient({
  initialTabId,
}: {
  initialTabId?: string;
}) {
  const validTabIds = useMemo(
    () => new Set(BOOK.chapters.map((c) => c.tabId)),
    []
  );
  const defaultTabId =
    initialTabId && validTabIds.has(initialTabId)
      ? initialTabId
      : BOOK.chapters[0]?.tabId ?? 't.0';

  const [activeTabId, setActiveTabId] = useState<string>(defaultTabId);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [lightboxFig, setLightboxFig] = useState<BookFigure | null>(null);
  const { closeButtonRef } = useModalA11y(Boolean(lightboxFig), () => setLightboxFig(null));

  useEffect(() => {
    if (initialTabId && validTabIds.has(initialTabId)) {
      setActiveTabId(initialTabId);
    }
  }, [initialTabId, validTabIds]);

  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of BOOK.chapters) {
      map.set(ch.tabId, chapterSearchText(ch));
    }
    return map;
  }, []);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return BOOK.chapters;
    return BOOK.chapters.filter((ch) =>
      (searchIndex.get(ch.tabId) ?? '').includes(q)
    );
  }, [searchQuery, searchIndex]);

  const activeIdx = BOOK.chapters.findIndex((c) => c.tabId === activeTabId);
  const activeChapter = BOOK.chapters[activeIdx >= 0 ? activeIdx : 0];
  const prevChapter = activeIdx > 0 ? BOOK.chapters[activeIdx - 1] : null;
  const nextChapter =
    activeIdx >= 0 && activeIdx < BOOK.chapters.length - 1
      ? BOOK.chapters[activeIdx + 1]
      : null;

  const parentChapter = activeChapter?.parentId
    ? BOOK.chapters.find((c) => c.tabId === activeChapter.parentId) ?? null
    : null;

  const audioMeta = activeChapter?.audioOverviewId
    ? AUDIO_META_BY_ID.get(activeChapter.audioOverviewId) ?? null
    : null;
  const activeLinkedTechniques = activeChapter?.linkedTechniques ?? [];

  function openSection(tabId: string) {
    if (!validTabIds.has(tabId)) return;
    setActiveTabId(tabId);
    setMobileTocOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function playChapterAudio(overviewId: string) {
    window.dispatchEvent(
      new CustomEvent('qmma:play-audio', {
        detail: { trackKey: overviewId, startSec: 0 },
      })
    );
  }

  function renderRuns(runs?: BookRun[]) {
    return (runs ?? []).map((r, idx) => {
      const cls = [
        r.bold ? 'font-bold text-sumi' : '',
        r.italic ? 'italic' : '',
        r.underline ? 'underline decoration-cinnabar/40 underline-offset-2' : '',
        r.mono ? 'font-mono text-[0.9em] text-jade' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const tabRef = r.tabRef;
      if (tabRef && validTabIds.has(tabRef)) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => openSection(tabRef)}
            className={`${cls} font-medium text-cinnabar underline decoration-cinnabar/40 underline-offset-2 hover:text-sumi`}
          >
            {r.text}
          </button>
        );
      }

      if (r.href) {
        return (
          <a
            key={idx}
            href={r.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${cls} font-medium text-cinnabar underline decoration-cinnabar/40 underline-offset-2 hover:text-sumi`}
          >
            {r.text}
          </a>
        );
      }

      return cls ? (
        <span key={idx} className={cls}>
          {r.text}
        </span>
      ) : (
        <span key={idx}>{r.text}</span>
      );
    });
  }

  function renderFigure(fig: BookFigure, key: string | number) {
    return (
      <figure
        key={key}
        className={`my-5 overflow-hidden rounded-xl border ${
          fig.bespokePlate
            ? 'border-brass/60 bg-xuan shadow-md'
            : 'border-inkborder bg-white shadow-sm'
        }`}
      >
        <button
          type="button"
          onClick={() => setLightboxFig(fig)}
          aria-label={`Enlarge figure: ${fig.alt}`}
          className="group relative block w-full cursor-zoom-in text-left"
        >
          {fig.bespokePlate && (
            <span className="flex items-center justify-between border-b border-brass/30 bg-brass/10 px-4 py-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-cinnabar">
                QMMA Bespoke Scientific Plate
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sumi group-hover:text-cinnabar">
                <Maximize2 className="h-3 w-3" />
                Zoom
              </span>
            </span>
          )}
          <span className="block bg-xuan-card p-2">
            <img
              src={fig.src}
              alt={fig.alt}
              loading="lazy"
              className="mx-auto max-h-[540px] w-auto rounded-lg object-contain transition group-hover:opacity-95"
            />
          </span>
        </button>
        {(fig.caption || fig.alt) && (
          <figcaption className="border-t border-inkborder/70 bg-xuan/70 px-4 py-2 text-xs leading-relaxed text-sumi-muted">
            {fig.caption || fig.alt}
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <div className="space-y-4">
      {/* Book Banner */}
      <div className="qmma-card flex flex-wrap items-center justify-between gap-4 border-cinnabar/30 p-5">
        <div className="flex items-center gap-3.5">
          <img
            src="/brand/shifu-portrait.jpg"
            alt="Shifu Michael S. Quam"
            className="h-14 w-14 shrink-0 rounded-full border-2 border-brass/60 object-cover object-[center_18%] shadow-sm"
          />
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-cinnabar">
              Volume 1 Complete Digital Edition • {BOOK.chapters.length} Sections
            </p>
            <h1 className="font-serif text-xl font-bold text-sumi sm:text-2xl">
              {BOOK.bookTitle}
            </h1>
            <p className="text-xs text-sumi-muted">{BOOK.author}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileTocOpen((v) => !v)}
          className="qmma-btn-secondary !min-h-[38px] gap-1.5 !px-3 !py-1.5 text-xs lg:hidden"
        >
          <Menu className="h-4 w-4" />
          <span>{mobileTocOpen ? 'Hide Chapters' : 'Chapters & Search'}</span>
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start">
        {/* Sidebar TOC & Search */}
        <aside
          className={`qmma-card overflow-hidden p-4 lg:sticky lg:top-20 ${
            mobileTocOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-sumi-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topic, scientist, NS-XX..."
              className="w-full rounded-lg border border-inkborder bg-white py-2 pl-9 pr-3 text-xs text-sumi placeholder:text-sumi-muted focus:border-cinnabar focus:outline-none"
            />
          </div>

          <nav
            aria-label="Volume 1 Table of Contents"
            className="max-h-[68vh] space-y-1 overflow-y-auto pr-1"
          >
            {filteredChapters.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-sumi-muted">
                No matching sections for &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              filteredChapters.map((ch) => {
                const isActive = ch.tabId === activeChapter?.tabId;
                return (
                  <button
                    key={ch.tabId}
                    type="button"
                    onClick={() => openSection(ch.tabId)}
                    className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                      ch.isSubtab && !searchQuery ? 'pl-5 text-xs' : 'text-xs font-semibold'
                    } ${
                      isActive
                        ? 'bg-cinnabar text-xuan-card shadow-sm'
                        : 'text-sumi hover:bg-xuan'
                    }`}
                  >
                    <span className="line-clamp-2 block leading-snug">
                      {ch.title}
                    </span>
                  </button>
                );
              })
            )}
          </nav>
        </aside>

        {/* Reading Pane */}
        <article className="qmma-card min-w-0 p-5 sm:p-8">
          {/* Section Context Bar */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-inkborder pb-4">
            <div>
              {parentChapter && (
                <button
                  type="button"
                  onClick={() => openSection(parentChapter.tabId)}
                  className="mb-1 text-xs font-semibold text-cinnabar hover:underline"
                >
                  {parentChapter.title} →
                </button>
              )}
              <div className="flex items-center gap-2 text-xs text-sumi-muted">
                <BookOpen className="h-3.5 w-3.5 text-brass" />
                <span>
                  Section {activeIdx + 1} of {BOOK.chapters.length}
                </span>
              </div>
            </div>

            {audioMeta && activeChapter.audioOverviewId && (() => {
              const overviewId = activeChapter.audioOverviewId;
              return (
                <button
                  type="button"
                  onClick={() => playChapterAudio(overviewId)}
                  className="qmma-btn-secondary !min-h-[36px] gap-1.5 !px-3 !py-1.5 text-xs"
                >
                  <Headphones className="h-3.5 w-3.5 text-cinnabar" />
                  <span>
                    Listen: {overviewId} ({audioMeta.duration_formatted})
                  </span>
                </button>
              );
            })()}
          </div>

          {/* Linked Biomechanics Vector Cards */}
          {activeLinkedTechniques.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-inkborder bg-xuan/70 px-3.5 py-2.5">
              <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sumi-muted">
                Referenced Drills:
              </span>
              {activeLinkedTechniques.map((code) => (
                <div
                  key={code}
                  className="inline-flex items-center rounded-md border border-inkborder bg-white px-2 py-0.5 text-[11px] font-mono text-sumi"
                >
                  <span>{code}</span>
                  <TechniqueBiomechButton
                    code={code}
                    title={TECH_TITLES[code] ?? code}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Rendered Content Blocks */}
          <div className="space-y-4 text-[15px] leading-relaxed text-sumi">
            {(activeChapter?.blocks ?? []).map((blk, i) => {
              if (blk.type === 'heading') {
                if (blk.level === 1) {
                  return (
                    <h2
                      key={i}
                      className="pt-2 font-serif text-2xl font-bold tracking-tight text-cinnabar sm:text-3xl"
                    >
                      {renderRuns(blk.runs)}
                    </h2>
                  );
                }
                if (blk.level === 2) {
                  return (
                    <h3
                      key={i}
                      className={`pt-4 font-serif font-bold ${
                        blk.isSubtitle
                          ? 'text-base font-medium text-sumi-muted'
                          : 'border-b border-inkborder/70 pb-1.5 text-xl text-cinnabar'
                      }`}
                    >
                      {renderRuns(blk.runs)}
                    </h3>
                  );
                }
                if (blk.level === 3) {
                  return (
                    <h4
                      key={i}
                      className="pt-3 font-serif text-lg font-bold text-sumi"
                    >
                      {renderRuns(blk.runs)}
                    </h4>
                  );
                }
                return (
                  <h5 key={i} className="pt-2 text-sm font-bold text-sumi">
                    {renderRuns(blk.runs)}
                  </h5>
                );
              }

              if (blk.type === 'paragraph') {
                return (
                  <p key={i} className="leading-relaxed text-sumi">
                    {renderRuns(blk.runs)}
                  </p>
                );
              }

              if (blk.type === 'list') {
                const Tag = blk.ordered ? 'ol' : 'ul';
                return (
                  <Tag
                    key={i}
                    className={`space-y-1.5 pl-5 ${
                      blk.ordered ? 'list-decimal' : 'list-disc'
                    } marker:text-cinnabar`}
                  >
                    {blk.items.map((item, j) => (
                      <li
                        key={j}
                        style={
                          item.level > 0
                            ? { marginLeft: `${Math.min(item.level, 4) * 18}px` }
                            : undefined
                        }
                        className="leading-relaxed"
                      >
                        {renderRuns(item.runs)}
                      </li>
                    ))}
                  </Tag>
                );
              }

              if (blk.type === 'table') {
                return (
                  <div
                    key={i}
                    className="my-5 overflow-x-auto rounded-xl border border-inkborder bg-white shadow-sm"
                  >
                    <table className="w-full border-collapse text-left text-xs sm:text-sm">
                      <tbody>
                        {blk.rows.map((row, rIdx) => {
                          const isHeaderRow = rIdx === 0 && blk.rows.length > 1;
                          return (
                            <tr
                              key={rIdx}
                              className={
                                isHeaderRow
                                  ? 'border-b border-inkborder bg-sumi text-xuan-card'
                                  : rIdx % 2 === 1
                                    ? 'border-b border-inkborder/70 bg-xuan-card'
                                    : 'border-b border-inkborder/70 bg-xuan/50'
                              }
                            >
                              {row.map((cell, cIdx) => {
                                const CellTag = isHeaderRow ? 'th' : 'td';
                                return (
                                  <CellTag
                                    key={cIdx}
                                    className={`align-top px-3 py-2.5 ${
                                      isHeaderRow ? 'font-serif font-bold' : ''
                                    }`}
                                  >
                                    {cell.map((para, pIdx) => (
                                      <div key={pIdx} className={pIdx > 0 ? 'mt-1.5' : ''}>
                                        {para.runs.length > 0 && (
                                          <p className="leading-snug">
                                            {isHeaderRow ? runsToText(para.runs) : renderRuns(para.runs)}
                                          </p>
                                        )}
                                        {para.figures?.map((fig, fIdx) =>
                                          renderFigure(fig, `${rIdx}-${cIdx}-${pIdx}-${fIdx}`)
                                        )}
                                      </div>
                                    ))}
                                  </CellTag>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              }

              if (blk.type === 'figure') {
                return renderFigure(blk, i);
              }

              return null;
            })}
          </div>

          {/* Prev / Next Section Footer */}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-inkborder pt-5">
            {prevChapter ? (
              <button
                type="button"
                onClick={() => openSection(prevChapter.tabId)}
                className="qmma-btn-secondary !min-h-[40px] max-w-[46%] gap-1.5 !px-3.5 !py-2 text-left text-xs"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span className="truncate">{prevChapter.title}</span>
              </button>
            ) : (
              <span />
            )}

            {nextChapter && (
              <button
                type="button"
                onClick={() => openSection(nextChapter.tabId)}
                className="qmma-btn-primary !min-h-[40px] max-w-[46%] gap-1.5 !px-3.5 !py-2 text-right text-xs"
              >
                <span className="truncate">{nextChapter.title}</span>
                <ChevronRight className="h-4 w-4 shrink-0" />
              </button>
            )}
          </div>
        </article>
      </div>

      {/* Click-to-Zoom Lightbox */}
      {lightboxFig && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sumi-ebony/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxFig.alt}
          onClick={() => setLightboxFig(null)}
        >
          <div
            className="qmma-card relative flex max-h-[92vh] max-w-5xl flex-col overflow-hidden bg-xuan-card p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <p className="truncate text-xs font-semibold text-sumi">
                {lightboxFig.caption || lightboxFig.alt}
              </p>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setLightboxFig(null)}
                className="rounded-lg border border-inkborder bg-white p-1.5 text-sumi hover:bg-xuan"
                aria-label="Close figure"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-auto rounded-lg bg-white p-2">
              <img
                src={lightboxFig.src}
                alt={lightboxFig.alt}
                className="mx-auto max-h-[78vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
