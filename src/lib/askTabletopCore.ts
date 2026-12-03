export const ASK_TABLETOP_TOPICS = [
  'TECHNIQUE_FORM',
  'WORKOUT_INJURY',
  'SCIENCE_PHYSIOLOGY',
  'CURRICULUM_GATE',
  'SCHOOL_TRAINING',
] as const;

export type AskTabletopTopic = (typeof ASK_TABLETOP_TOPICS)[number];

export const ASK_TABLETOP_STATUSES = ['OPEN', 'DRAFTED', 'ANSWERED'] as const;

export type AskTabletopStatus = (typeof ASK_TABLETOP_STATUSES)[number];

export const QUESTION_MIN_LENGTH = 10;
export const QUESTION_MAX_LENGTH = 1000;
export const ANSWER_MAX_LENGTH = 4000;

export const ASK_TABLETOP_TOPIC_LABELS: Record<AskTabletopTopic, string> = {
  TECHNIQUE_FORM: 'Technique & Form',
  WORKOUT_INJURY: 'Workout & Injury Modification',
  SCIENCE_PHYSIOLOGY: 'Science & Physiology',
  CURRICULUM_GATE: 'Curriculum & Gate Readiness',
  SCHOOL_TRAINING: 'School & Training Logistics',
};

export interface StudentQuestionRecord {
  id: string;
  user_id: string;
  topic: AskTabletopTopic;
  question_text: string;
  sash_label: string;
  is_minor: boolean;
  status: AskTabletopStatus;
  shifu_answer: string | null;
  answered_by: string | null;
  answered_at: string | null;
  email_dispatched: boolean;
  created_at: string;
  student_name?: string;
  student_email?: string;
}

export interface BuildAskTabletopEmailInput {
  questionId: string;
  topic: AskTabletopTopic;
  questionText: string;
  studentName: string;
  studentEmail: string;
  sashLabel: string;
  isMinor: boolean;
  createdAtIso?: string;
}

export interface AskTabletopEmailPayload {
  subject: string;
  text: string;
  html: string;
  shortId: string;
  topicLabel: string;
}

export function isValidAskTabletopTopic(value: unknown): value is AskTabletopTopic {
  return typeof value === 'string' && (ASK_TABLETOP_TOPICS as readonly string[]).includes(value);
}

export function validateAskTabletopCreateInput(input: {
  topic?: unknown;
  questionText?: unknown;
}):
  | { ok: true; data: { topic: AskTabletopTopic; questionText: string } }
  | { ok: false; error: string } {
  if (!isValidAskTabletopTopic(input.topic)) {
    return { ok: false, error: 'Please select a valid question topic.' };
  }
  if (typeof input.questionText !== 'string') {
    return { ok: false, error: 'Question text must be a string.' };
  }
  const trimmed = input.questionText.trim();
  if (trimmed.length < QUESTION_MIN_LENGTH) {
    return {
      ok: false,
      error: `Question must be at least ${QUESTION_MIN_LENGTH} characters.`,
    };
  }
  if (trimmed.length > QUESTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `Question must be ${QUESTION_MAX_LENGTH} characters or fewer.`,
    };
  }
  return {
    ok: true,
    data: {
      topic: input.topic,
      questionText: trimmed,
    },
  };
}

export function validateAskTabletopAnswerInput(input: {
  questionId?: unknown;
  shifuAnswer?: unknown;
}):
  | { ok: true; data: { questionId: string; shifuAnswer: string } }
  | { ok: false; error: string } {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (typeof input.questionId !== 'string' || !uuidRegex.test(input.questionId.trim())) {
    return { ok: false, error: 'Valid questionId UUID is required.' };
  }
  if (typeof input.shifuAnswer !== 'string') {
    return { ok: false, error: 'Shifu answer must be a string.' };
  }
  const trimmed = input.shifuAnswer.trim();
  if (trimmed.length < 1) {
    return { ok: false, error: 'Shifu answer cannot be empty.' };
  }
  if (trimmed.length > ANSWER_MAX_LENGTH) {
    return {
      ok: false,
      error: `Shifu answer must be ${ANSWER_MAX_LENGTH} characters or fewer.`,
    };
  }
  return {
    ok: true,
    data: {
      questionId: input.questionId.trim(),
      shifuAnswer: trimmed,
    },
  };
}

function sanitizeHeaderSegment(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildAskTabletopEmailPayload(
  input: BuildAskTabletopEmailInput
): AskTabletopEmailPayload {
  const topicLabel = ASK_TABLETOP_TOPIC_LABELS[input.topic];
  const cleanId = sanitizeHeaderSegment(input.questionId);
  const shortId = cleanId.slice(0, 8) || 'question';
  const studentName = sanitizeHeaderSegment(input.studentName) || 'QMMA Student';
  const studentEmail = sanitizeHeaderSegment(input.studentEmail);
  const sashLabel = sanitizeHeaderSegment(input.sashLabel) || 'No Sash';
  const minorFlag = input.isMinor ? 'YES (<18 — Private 1:1 / Guardian-Visible)' : 'No (18+)';
  const cleanQuestion = input.questionText.trim();
  const timestampLine = input.createdAtIso ? `Submitted At: ${sanitizeHeaderSegment(input.createdAtIso)}\n` : '';

  const subject = `[QMMA-ASK-TABLETOP] [${topicLabel}] ${studentName} (${sashLabel}) — #${shortId}`;

  const text = [
    '[Cassia Route -> Solace -> Sifu Ting-Jin]',
    `Topic: ${topicLabel} (${input.topic})`,
    `Student Name: ${studentName}`,
    `Reply-To Email: ${studentEmail}`,
    `Sash: ${sashLabel}`,
    `Minor (<18): ${minorFlag}`,
    `Question ID: ${cleanId}`,
    ...(timestampLine ? [timestampLine.trimEnd()] : []),
    '',
    '--- BEGIN STUDENT QUESTION ---',
    cleanQuestion,
    '--- END STUDENT QUESTION ---',
  ].join('\n');

  const html = `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 600px; line-height: 1.6; background: #FFFDF8; border: 1px solid #E2DDD2; border-radius: 10px; padding: 20px;">
        <p style="font-family: monospace; font-size: 12px; color: #5C5852; margin: 0 0 12px 0;">[Cassia Route -> Solace -> Sifu Ting-Jin]</p>
        <h2 style="color: #B22222; margin: 0 0 12px 0;">QMMA Ask the Tabletop — ${escapeHtml(topicLabel)}</h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px;">
          <tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Student Name:</strong></td><td style="padding: 4px 0;">${escapeHtml(studentName)}</td></tr>
          <tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Reply-To Email:</strong></td><td style="padding: 4px 0;">${escapeHtml(studentEmail)}</td></tr>
          <tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Sash:</strong></td><td style="padding: 4px 0;">${escapeHtml(sashLabel)}</td></tr>
          <tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Minor (&lt;18):</strong></td><td style="padding: 4px 0;">${escapeHtml(minorFlag)}</td></tr>
          <tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Question ID:</strong></td><td style="padding: 4px 0; font-family: monospace;">${escapeHtml(cleanId)}</td></tr>
          ${input.createdAtIso ? `<tr><td style="padding: 4px 8px 4px 0; color: #5C5852;"><strong>Submitted At:</strong></td><td style="padding: 4px 0;">${escapeHtml(input.createdAtIso)}</td></tr>` : ''}
        </table>
        <pre style="white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 13px; background: #F7F4EC; border: 1px solid #E2DDD2; border-radius: 8px; padding: 14px; color: #1A1918;">--- BEGIN STUDENT QUESTION ---
${escapeHtml(cleanQuestion)}
--- END STUDENT QUESTION ---</pre>
      </div>
    `.trim();

  return {
    subject,
    text,
    html,
    shortId,
    topicLabel,
  };
}
