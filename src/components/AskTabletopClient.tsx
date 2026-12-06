'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import HelpBubble from '@/components/HelpBubble';
import { HELP_BUBBLES } from '@/lib/tutorialCopy';
import {
  ASK_TABLETOP_TOPICS,
  ASK_TABLETOP_TOPIC_LABELS,
  QUESTION_MAX_LENGTH,
  QUESTION_MIN_LENGTH,
  validateAskTabletopCreateInput,
  type AskTabletopTopic,
  type StudentQuestionRecord,
} from '@/lib/askTabletopCore';

interface AskTabletopClientProps {
  displayName: string;
  role: 'ADMIN_SHIFU' | 'STUDENT';
  accountStatus: string;
  sashLabel: string;
  isMinor: boolean;
  initialQuestions: StudentQuestionRecord[];
}

export default function AskTabletopClient({
  displayName,
  role,
  accountStatus,
  sashLabel,
  isMinor,
  initialQuestions,
}: AskTabletopClientProps) {
  const [questions, setQuestions] = useState<StudentQuestionRecord[]>(initialQuestions);
  const [topic, setTopic] = useState<AskTabletopTopic>('TECHNIQUE_FORM');
  const [questionText, setQuestionText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [savingAnswerId, setSavingAnswerId] = useState<string | null>(null);

  const trimmedLength = questionText.trim().length;
  const isAccountInactive = accountStatus !== 'ACTIVE';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const check = validateAskTabletopCreateInput({ topic, questionText });
    if (!check.ok) {
      setErrorMsg(check.error);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/ask-tabletop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: check.data.topic,
          questionText: check.data.questionText,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        question?: StudentQuestionRecord;
        emailDispatched?: boolean;
        error?: string;
      };

      if (!res.ok || !data.question) {
        setErrorMsg(data.error || 'Could not submit your question.');
        return;
      }

      setQuestions((prev) => [data.question!, ...prev]);
      setQuestionText('');
      setSuccessMsg(
        data.emailDispatched
          ? 'Your question has been logged and sent directly to Shifu.'
          : 'Your question has been saved to your QMMA log for Shifu review.'
      );
    } catch {
      setErrorMsg('Network error submitting your question. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveAnswer(questionId: string) {
    const draft = (answerDrafts[questionId] ?? '').trim();
    if (!draft) return;

    setSavingAnswerId(questionId);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ask-tabletop', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, shifuAnswer: draft }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        question?: StudentQuestionRecord;
        error?: string;
      };

      if (!res.ok || !data.question) {
        setErrorMsg(data.error || 'Could not save Shifu reply.');
        return;
      }

      setQuestions((prev) =>
        prev.map((q) => (q.id === questionId ? { ...q, ...data.question! } : q))
      );
      setAnswerDrafts((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
    } catch {
      setErrorMsg('Network error saving reply.');
    } finally {
      setSavingAnswerId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="qmma-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-cinnabar">
              QMMA Direct Coaching • {sashLabel}
            </p>
            <div className="mt-1 flex items-center gap-1">
              <h1 className="font-serif text-2xl font-bold text-sumi">
                Ask Shifu (Ask the Tabletop)
              </h1>
              <HelpBubble
                title="Ask Shifu 1:1"
                text={HELP_BUBBLES.askShifu.pageHeader({ isMinor, role })}
              />
            </div>
            <p className="mt-1 text-sm text-sumi-muted">
              Send a direct question to Shifu Michael Quam on stance mechanics, workout soreness
              adjustments, exercise science, Gate readiness, or school training.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-inkborder bg-xuan px-3 py-1 text-xs font-medium text-sumi-muted">
            <MessageSquare className="h-3.5 w-3.5 text-cinnabar" />
            <span>{displayName}</span>
          </span>
        </div>

        {isMinor && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-brass/60 bg-brass/10 p-3.5 text-xs text-sumi">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-cinnabar" />
            <div>
              <strong>Minor Safety Notice (&lt;18):</strong> Questions submitted here are strictly{' '}
              <strong>Private 1:1</strong> between you and Shifu, and remain{' '}
              <strong>guardian-visible</strong> per QMMA youth safety policy.
            </div>
          </div>
        )}

        {isAccountInactive && (
          <div className="mt-4 rounded-lg border border-brass bg-brass/10 p-3.5 text-xs text-sumi">
            Your account status is currently <strong>{accountStatus}</strong>. Submitting new
            questions is paused while membership is inactive, though your past Q&amp;A history
            remains visible below.
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <div className="mb-1.5 flex items-center gap-1">
              <label
                htmlFor="ask-topic"
                className="block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
              >
                1. Question Topic
              </label>
              {role !== 'ADMIN_SHIFU' && (
                <HelpBubble
                  title="Question Topic"
                  text={HELP_BUBBLES.askShifu.questionTopic}
                />
              )}
            </div>
            <select
              id="ask-topic"
              value={topic}
              disabled={submitting || isAccountInactive}
              onChange={(e) => setTopic(e.target.value as AskTabletopTopic)}
              className="w-full rounded-lg border border-inkborder bg-white px-3 py-2.5 text-sm text-sumi focus:border-cinnabar focus:outline-none"
            >
              {ASK_TABLETOP_TOPICS.map((key) => (
                <option key={key} value={key}>
                  {ASK_TABLETOP_TOPIC_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <div className="flex items-center gap-1">
                <label
                  htmlFor="ask-question-text"
                  className="text-xs font-semibold uppercase tracking-wide text-sumi-muted"
                >
                  2. Your Question ({QUESTION_MIN_LENGTH}–{QUESTION_MAX_LENGTH} characters)
                </label>
                {role !== 'ADMIN_SHIFU' && (
                  <HelpBubble
                    title="Your Question"
                    text={HELP_BUBBLES.askShifu.yourQuestion}
                  />
                )}
              </div>
              <span
                className={`text-xs font-mono ${
                  trimmedLength > QUESTION_MAX_LENGTH ? 'text-cinnabar' : 'text-sumi-muted'
                }`}
              >
                {trimmedLength} / {QUESTION_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="ask-question-text"
              rows={4}
              maxLength={QUESTION_MAX_LENGTH}
              disabled={submitting || isAccountInactive}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Example: During Sei Ping Ma in Lesson 4, my knees feel pressure after 60 seconds—should I widen my stance or adjust knee tracking?"
              className="w-full rounded-lg border border-inkborder bg-white p-3 text-sm text-sumi placeholder:text-sumi-muted/60 focus:border-cinnabar focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-cinnabar/40 bg-cinnabar/10 p-3 text-xs text-cinnabar">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-jade/40 bg-jade/10 p-3 text-xs text-jade">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting || isAccountInactive || trimmedLength < QUESTION_MIN_LENGTH}
              className="qmma-btn-primary gap-2"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Sending to Shifu...' : 'Send Question to Shifu'}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <h2 className="font-serif text-xl font-bold text-sumi">
              {role === 'ADMIN_SHIFU' ? 'Student Questions Inbox' : 'Your Question History'}
            </h2>
            <HelpBubble
              title={role === 'ADMIN_SHIFU' ? 'Student Questions Inbox' : 'Question History'}
              text={HELP_BUBBLES.askShifu.questionHistory(role)}
            />
          </div>
          <span className="text-xs text-sumi-muted">
            {questions.length} {questions.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {questions.length === 0 ? (
          <div className="qmma-card p-6 text-center text-sm text-sumi-muted">
            No questions submitted yet. Use the form above whenever you want direct guidance from
            Shifu.
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map((q) => {
              const isAnswered = q.status === 'ANSWERED' && Boolean(q.shifu_answer);
              const topicLabel = ASK_TABLETOP_TOPIC_LABELS[q.topic] ?? q.topic;
              return (
                <article key={q.id} className="qmma-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-inkborder pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-inkborder bg-xuan px-2.5 py-0.5 text-xs font-semibold text-sumi">
                        {topicLabel}
                      </span>
                      <span className="text-xs text-sumi-muted">{q.sash_label}</span>
                      {role === 'ADMIN_SHIFU' && q.student_name && (
                        <span className="text-xs font-medium text-sumi">
                          • {q.student_name}
                          {q.is_minor ? ' (Minor <18)' : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {isAnswered ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-jade/10 px-2.5 py-0.5 text-xs font-semibold text-jade">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Answered
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brass/15 px-2.5 py-0.5 text-xs font-semibold text-sumi">
                          <Clock className="h-3.5 w-3.5 text-brass" />
                          {q.status === 'DRAFTED' ? 'Drafted' : 'Open'}
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-sumi-muted">
                        #{q.id.slice(0, 8)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-sumi">
                    {q.question_text}
                  </p>
                  <p className="mt-2 text-[11px] text-sumi-muted">
                    Asked {new Date(q.created_at).toLocaleString()}
                  </p>

                  {q.shifu_answer && (
                    <div className="mt-4 rounded-lg border-l-4 border-jade bg-xuan p-3.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-jade">
                        Shifu Response
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-sumi">
                        {q.shifu_answer}
                      </p>
                      {q.answered_at && (
                        <p className="mt-1.5 text-[11px] text-sumi-muted">
                          Answered {new Date(q.answered_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}

                  {role === 'ADMIN_SHIFU' && (
                    <div className="mt-4 border-t border-inkborder pt-3">
                      <label className="mb-1 block text-xs font-semibold text-sumi-muted">
                        {q.shifu_answer ? 'Update Shifu Reply' : 'Write Shifu Reply'}
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <textarea
                          rows={2}
                          value={answerDrafts[q.id] ?? ''}
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Enter coaching response for student..."
                          className="flex-1 rounded-lg border border-inkborder bg-white p-2 text-sm text-sumi focus:border-cinnabar focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            savingAnswerId === q.id || !(answerDrafts[q.id] ?? '').trim()
                          }
                          onClick={() => void handleSaveAnswer(q.id)}
                          className="qmma-btn-secondary shrink-0 self-end"
                        >
                          {savingAnswerId === q.id ? 'Saving...' : 'Save Reply'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
