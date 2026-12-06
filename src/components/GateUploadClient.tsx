'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Lock, ShieldAlert, Upload } from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import {
  ALLOWED_GATE_MIME_TYPES,
  MAX_GATE_VIDEO_BYTES,
  MAX_GATE_VIDEO_SECONDS,
} from '@/lib/r2';

interface GateUploadClientProps {
  gateId: string;
  gateNumber: number;
  gateTitle: string;
  trackTitle: string;
  isMinor: boolean;
  cohortFeedAllowed: boolean;
  priorGatePassed: boolean;
  lessons: Array<{
    id: string;
    lesson_number: number;
    title: string;
    techniques: Array<{ code: string; title: string }>;
  }>;
  submissions: Array<{
    id: string;
    attempt_number: number;
    status: string;
    visibility: string;
    student_note: string | null;
    shifu_feedback_note: string | null;
    submitted_at: string;
    reviewed_at: string | null;
    purged_90d_at: string | null;
  }>;
}

function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Math.ceil(video.duration || 0));
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read video metadata. Use MP4, MOV, or WebM.'));
    };
    video.src = url;
  });
}

export default function GateUploadClient(props: GateUploadClientProps) {
  const router = useRouter();
  const canShareCohort = !props.isMinor || props.cohortFeedAllowed;

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [visibility, setVisibility] = useState<'PRIVATE_1_TO_1' | 'SHARED_COHORT'>(
    'PRIVATE_1_TO_1'
  );
  const [studentNote, setStudentNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_GATE_MIME_TYPES.includes(file.type as (typeof ALLOWED_GATE_MIME_TYPES)[number])) {
      setErrorMsg('Unsupported format. Please select an MP4, MOV (iPhone), or WebM clip.');
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_GATE_VIDEO_BYTES) {
      setErrorMsg('Video exceeds the 250 MB maximum upload cap. Please trim or record shorter.');
      setSelectedFile(null);
      return;
    }

    try {
      const dur = await readVideoDuration(file);
      if (dur <= 0 || dur > MAX_GATE_VIDEO_SECONDS) {
        setErrorMsg(
          `Video duration (${dur}s) exceeds the 3-minute (180s) Gate submission cap.`
        );
        setSelectedFile(null);
        return;
      }
      setDurationSec(dur);
      setSelectedFile(file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify video duration');
      setSelectedFile(null);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile || !durationSec) return;
    setErrorMsg(null);
    setUploading(true);

    try {
      setProgressMsg('Requesting secure direct upload URL...');
      const presignRes = await fetch(`/api/gates/${encodeURIComponent(props.gateId)}/presign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationSec,
          sizeBytes: selectedFile.size,
          mimeType: selectedFile.type,
          visibility: canShareCohort ? visibility : 'PRIVATE_1_TO_1',
        }),
      });

      const presignData = (await presignRes.json()) as {
        presignedPutUrl?: string;
        storageKey?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignData.presignedPutUrl || !presignData.storageKey) {
        throw new Error(presignData.error || 'Failed to prepare upload');
      }

      setProgressMsg('Uploading directly to QMMA private storage...');
      const putRes = await fetch(presignData.presignedPutUrl, {
        method: 'PUT',
        headers: { 'Content-Type': selectedFile.type },
        body: selectedFile,
      });
      if (!putRes.ok) {
        throw new Error('Direct video upload to storage failed');
      }

      setProgressMsg('Recording submission & notifying Shifu...');
      const confirmRes = await fetch(`/api/gates/${encodeURIComponent(props.gateId)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageKey: presignData.storageKey,
          durationSec,
          sizeBytes: selectedFile.size,
          mimeType: selectedFile.type,
          visibility: canShareCohort ? visibility : 'PRIVATE_1_TO_1',
          studentNote: studentNote.trim() || undefined,
        }),
      });
      const confirmData = (await confirmRes.json()) as { ok?: boolean; error?: string };
      if (!confirmRes.ok || !confirmData.ok) {
        throw new Error(confirmData.error || 'Failed to confirm Gate submission');
      }

      setSelectedFile(null);
      setStudentNote('');
      setProgressMsg('Submitted! Shifu has been notified.');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
      setProgressMsg(null);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/app/today" className="qmma-btn-secondary !min-h-[38px] !px-3 !py-1.5 text-xs">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" />
          Back
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase text-cinnabar">
            {props.trackTitle} • Gate {props.gateNumber}
          </p>
          <h1 className="font-serif text-2xl font-bold text-sumi">{props.gateTitle}</h1>
        </div>
      </div>

      {/* Checklist */}
      <section className="qmma-card p-5">
        <div className="flex items-center gap-1">
          <h2 className="font-serif text-lg font-bold">Required Techniques in This Gate Video</h2>
          <HelpBubble
            title="Required Gate Techniques"
            text={HELP_BUBBLES.gateUpload.requiredTechniques}
          />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {props.lessons.map((lesson) => (
            <div key={lesson.id} className="rounded-lg border border-inkborder bg-white p-3 text-xs">
              <p className="font-semibold text-sumi">
                Lesson {lesson.lesson_number}: {lesson.title}
              </p>
              <ul className="mt-1 space-y-0.5 text-sumi-muted">
                {lesson.techniques.map((t) => (
                  <li key={t.code}>
                    <span className="font-mono font-semibold text-sumi">{t.code}</span> — {t.title}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Upload Form */}
      <section className="qmma-card p-6">
        <div className="flex items-center gap-1">
          <h2 className="font-serif text-lg font-bold">Upload Gate Practice Video</h2>
          <HelpBubble
            title="Gate Practice Video Upload"
            text={HELP_BUBBLES.gateUpload.uploadGateVideo}
          />
        </div>
        <p className="mt-1 text-xs text-sumi-muted">
          Max 3 minutes (180s) • Max 250 MB • MP4, MOV (iPhone), or WebM. Tip: On iPhone, Camera
          &rarr; Formats &rarr; Most Compatible gives fastest playback. Auto-purged 90 days after upload.
        </p>

        {!props.priorGatePassed ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-brass bg-brass/10 p-4 text-sm">
            <Lock className="h-5 w-5 text-cinnabar" />
            <span>
              You may preview and practice these lessons now, but Gate {props.gateNumber} submission
              unlocks once Gate {props.gateNumber - 1} is marked PASS by Shifu.
            </span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleUpload(e)} className="mt-4 space-y-4">
            <div>
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => void handleFileSelect(e)}
                className="block w-full text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-sumi file:px-4 file:py-2 file:text-xs file:font-semibold file:text-xuan-card hover:file:bg-sumi-ebony"
              />
              {selectedFile && durationSec !== null && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-jade">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Ready: {selectedFile.name} ({durationSec}s,{' '}
                    {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB)
                  </span>
                </p>
              )}
            </div>

            <div className="rounded-lg border border-inkborder bg-xuan p-3.5 text-xs">
              <div className="mb-2 flex items-center gap-1">
                <p className="font-semibold text-sumi">Upload Privacy</p>
                <HelpBubble
                  title="Upload Privacy"
                  text={HELP_BUBBLES.gateUpload.uploadPrivacy(props.isMinor, props.cohortFeedAllowed)}
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="visibility"
                  checked={visibility === 'PRIVATE_1_TO_1'}
                  onChange={() => setVisibility('PRIVATE_1_TO_1')}
                  className="accent-cinnabar"
                />
                <span>Private 1:1 (Student + Shifu only)</span>
              </label>
              {canShareCohort ? (
                <label className="mt-1.5 flex items-center gap-2">
                  <input
                    type="radio"
                    name="visibility"
                    checked={visibility === 'SHARED_COHORT'}
                    onChange={() => setVisibility('SHARED_COHORT')}
                    className="accent-cinnabar"
                  />
                  <span>Shared Cohort Feed (10-user invite-only group)</span>
                </label>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-sumi-muted">
                  <ShieldAlert className="h-3.5 w-3.5 text-cinnabar" />
                  <span>Under-18 accounts default strictly to Private 1:1 unless guardian opts in.</span>
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1">
                <label className="block text-xs font-semibold uppercase text-sumi-muted">
                  Optional Note to Shifu
                </label>
                <HelpBubble
                  title="Optional Note to Shifu"
                  text={HELP_BUBBLES.gateUpload.optionalNoteToShifu}
                />
              </div>
              <textarea
                rows={2}
                maxLength={1000}
                value={studentNote}
                onChange={(e) => setStudentNote(e.target.value)}
                placeholder="Share any stance or breathing cues you want Shifu to inspect..."
                className="w-full rounded-lg border border-inkborder bg-white p-3 text-sm"
              />
            </div>

            {errorMsg && <p className="text-xs text-cinnabar">{errorMsg}</p>}
            {progressMsg && <p className="text-xs text-jade">{progressMsg}</p>}

            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="qmma-btn-primary gap-2"
            >
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Uploading...' : `Submit Gate ${props.gateNumber} Video`}</span>
            </button>
          </form>
        )}
      </section>

      {/* Submission & Shifu Inline Feedback History */}
      {props.submissions.length > 0 && (
        <section className="qmma-card p-5">
          <div className="flex items-center gap-1">
            <h2 className="font-serif text-lg font-bold">Submission &amp; Shifu Feedback History</h2>
            <HelpBubble
              title="Submission History"
              text={HELP_BUBBLES.gateUpload.submissionHistory}
            />
          </div>
          <div className="mt-3 space-y-3">
            {props.submissions.map((sub) => (
              <div key={sub.id} className="rounded-lg border border-inkborder bg-white p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Attempt #{sub.attempt_number} •{' '}
                    <span
                      className={
                        sub.status === 'PASS'
                          ? 'text-jade'
                          : sub.status === 'RETRY'
                          ? 'text-cinnabar'
                          : 'text-brass'
                      }
                    >
                      {sub.status}
                    </span>
                  </span>
                  <span className="text-xs text-sumi-muted">
                    {new Date(sub.submitted_at).toLocaleDateString()} ({sub.visibility})
                  </span>
                </div>
                {sub.student_note && (
                  <p className="mt-1 text-xs text-sumi-muted">Your note: {sub.student_note}</p>
                )}
                {sub.shifu_feedback_note && (
                  <p className="mt-2 rounded bg-xuan p-2.5 text-xs text-sumi">
                    <strong>Shifu Feedback:</strong> {sub.shifu_feedback_note}
                  </p>
                )}
                {sub.purged_90d_at && (
                  <p className="mt-1 text-[11px] text-sumi-muted">
                    Raw video purged per 90-day hygiene policy; audit record preserved.
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
