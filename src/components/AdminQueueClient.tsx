'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, RotateCcw, ShieldAlert, Video } from 'lucide-react';

interface QueueItem {
  id: string;
  attemptNumber: number;
  visibility: string;
  durationSec: number;
  studentNote: string | null;
  submittedAt: string;
  studentName: string;
  studentEmail: string;
  isMinor: boolean;
  gateNumber: number;
  gateTitle: string;
  trackTitle: string;
}

export default function AdminQueueClient({ initialItems }: { initialItems: QueueItem[] }) {
  const [items, setItems] = useState<QueueItem[]>(initialItems);
  const [selectedId, setSelectedId] = useState<string | null>(initialItems[0]?.id ?? null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [codecFallbackUrl, setCodecFallbackUrl] = useState<string | null>(null);
  const [codecWarning, setCodecWarning] = useState(false);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  useEffect(() => {
    async function fetchSignedVideo() {
      setVideoUrl(null);
      setCodecFallbackUrl(null);
      setCodecWarning(false);
      if (!selectedId) return;

      const [playRes, dlRes] = await Promise.all([
        fetch(`/api/admin/gates/${encodeURIComponent(selectedId)}/video-url`),
        fetch(`/api/admin/gates/${encodeURIComponent(selectedId)}/video-url?download=1`),
      ]);
      const playData = (await playRes.json()) as { signedUrl?: string };
      const dlData = (await dlRes.json()) as { signedUrl?: string };
      if (playData.signedUrl) setVideoUrl(playData.signedUrl);
      if (dlData.signedUrl) setCodecFallbackUrl(dlData.signedUrl);
    }

    void fetchSignedVideo();
  }, [selectedId]);

  async function submitReview(outcome: 'PASS' | 'RETRY') {
    if (!selected) return;
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/gates/${encodeURIComponent(selected.id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome,
          feedbackNote: feedbackNote.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStatusMsg(data.error || 'Review failed');
        return;
      }

      const remaining = items.filter((i) => i.id !== selected.id);
      setItems(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setFeedbackNote('');
      setStatusMsg(`Marked ${selected.studentName} Gate ${selected.gateNumber} as ${outcome}.`);
    } catch {
      setStatusMsg('Network error submitting review');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-3xl font-bold text-sumi">Shifu Batched Gate Queue</h1>
        <p className="text-sm text-sumi-muted">
          FIFO review queue protecting your 60–120 min/wk administrative cap.
        </p>
      </div>

      {statusMsg && (
        <div className="qmma-card border-jade/40 bg-jade/10 p-3 text-xs font-medium text-jade">
          {statusMsg}
        </div>
      )}

      {items.length === 0 ? (
        <div className="qmma-card p-10 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-jade" />
          <p className="font-serif text-xl font-bold">Queue Clear</p>
          <p className="mt-1 text-sm text-sumi-muted">
            Zero pending Gate submissions waiting on Shifu review.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Left FIFO List */}
          <div className="space-y-2">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  item.id === selectedId
                    ? 'border-cinnabar bg-xuan-card shadow-sm'
                    : 'border-inkborder bg-white hover:bg-xuan'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sumi">{item.studentName}</span>
                  {item.isMinor && (
                    <span className="inline-flex items-center gap-1 rounded bg-brass/20 px-1.5 py-0.5 text-[10px] font-semibold">
                      <ShieldAlert className="h-3 w-3 text-cinnabar" />
                      &lt;18
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-sumi-muted">
                  {item.trackTitle} • Gate {item.gateNumber} (Attempt #{item.attemptNumber})
                </p>
                <p className="mt-1 text-[11px] text-sumi-muted">
                  {new Date(item.submittedAt).toLocaleString()} • {item.durationSec}s
                </p>
              </button>
            ))}
          </div>

          {/* Right Video Player & Sign-off Panel */}
          {selected && (
            <div className="qmma-card space-y-4 p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-inkborder pb-3">
                <div>
                  <h2 className="font-serif text-xl font-bold">
                    {selected.studentName} — Gate {selected.gateNumber}: {selected.gateTitle}
                  </h2>
                  <p className="text-xs text-sumi-muted">
                    Visibility: {selected.visibility} • Duration: {selected.durationSec}s
                  </p>
                </div>
                <Video className="h-5 w-5 text-cinnabar" />
              </div>

              {videoUrl ? (
                <div className="space-y-2">
                  <video
                    key={videoUrl}
                    src={videoUrl}
                    controls
                    playsInline
                    onError={() => setCodecWarning(true)}
                    className="max-h-[420px] w-full rounded-lg bg-black"
                  />
                  {codecWarning && codecFallbackUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brass bg-brass/10 p-3 text-xs">
                      <span>
                        Browser could not decode this clip (likely iOS HEVC .mov). Open in Safari or
                        download locally:
                      </span>
                      <a
                        href={codecFallbackUrl}
                        className="inline-flex items-center gap-1 font-semibold text-cinnabar underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Clip
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-56 items-center justify-center rounded-lg bg-xuan text-xs text-sumi-muted">
                  Loading short-lived signed R2 video stream...
                </div>
              )}

              {selected.studentNote && (
                <div className="rounded-lg bg-xuan p-3 text-xs">
                  <strong>Student Note:</strong> {selected.studentNote}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-sumi-muted">
                  Inline Shifu Coaching Note (Required for Retry)
                </label>
                <textarea
                  rows={3}
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  placeholder="Concrete stance/kua/breathing feedback saved directly on student Gate page..."
                  className="w-full rounded-lg border border-inkborder bg-white p-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitReview('PASS')}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-jade px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>PASS GATE &amp; UNLOCK NEXT</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitReview('RETRY')}
                  className="qmma-btn-primary flex-1 gap-2"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>REQUEST RETRY</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
