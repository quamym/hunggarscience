import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASK_TABLETOP_TOPICS,
  ASK_TABLETOP_TOPIC_LABELS,
  buildAskTabletopEmailPayload,
  validateAskTabletopAnswerInput,
  validateAskTabletopCreateInput,
} from '../src/lib/askTabletopCore.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('ASK_TABLETOP_TOPICS and labels cover all 5 canonical topics', () => {
  assert.deepEqual(ASK_TABLETOP_TOPICS, [
    'TECHNIQUE_FORM',
    'WORKOUT_INJURY',
    'SCIENCE_PHYSIOLOGY',
    'CURRICULUM_GATE',
    'SCHOOL_TRAINING',
  ]);
  for (const topic of ASK_TABLETOP_TOPICS) {
    assert.ok(ASK_TABLETOP_TOPIC_LABELS[topic].length > 0);
  }
});

test('validateAskTabletopCreateInput enforces topic enum and 10..1000 trimmed length', () => {
  assert.equal(
    validateAskTabletopCreateInput({
      topic: 'UNKNOWN_TOPIC',
      questionText: 'How should I position my back foot in Sei Ping Ma?',
    }).ok,
    false
  );

  assert.equal(
    validateAskTabletopCreateInput({
      topic: 'TECHNIQUE_FORM',
      questionText: '   too short   ',
    }).ok,
    false
  );

  assert.equal(
    validateAskTabletopCreateInput({
      topic: 'TECHNIQUE_FORM',
      questionText: 'a'.repeat(1001),
    }).ok,
    false
  );

  const valid = validateAskTabletopCreateInput({
    topic: 'WORKOUT_INJURY',
    questionText: '  My left knee clicks during low horse stance; should I raise stance height?  ',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.topic, 'WORKOUT_INJURY');
    assert.equal(
      valid.data.questionText,
      'My left knee clicks during low horse stance; should I raise stance height?'
    );
  }
});

test('validateAskTabletopAnswerInput enforces UUID and non-empty answer', () => {
  assert.equal(
    validateAskTabletopAnswerInput({
      questionId: 'not-a-uuid',
      shifuAnswer: 'Keep your knees tracking over your toes.',
    }).ok,
    false
  );

  assert.equal(
    validateAskTabletopAnswerInput({
      questionId: '123e4567-e89b-12d3-a456-426614174000',
      shifuAnswer: '   ',
    }).ok,
    false
  );

  const valid = validateAskTabletopAnswerInput({
    questionId: '123e4567-e89b-12d3-a456-426614174000',
    shifuAnswer: '  Raise your stance 2 inches for 2 weeks while building tendon tolerance.  ',
  });
  assert.equal(valid.ok, true);
});

test('buildAskTabletopEmailPayload formats exact subject, route header, metadata, and strict delimiters', () => {
  const questionId = '9a7b3c12-4d5e-4f6a-8b9c-0d1e2f3a4b5c';
  const payload = buildAskTabletopEmailPayload({
    questionId,
    topic: 'SCIENCE_PHYSIOLOGY',
    questionText: 'Why do we cap isometric horse stance work at 10 minutes per session?',
    studentName: 'Alex Chen',
    studentEmail: 'alex.chen@example.com',
    sashLabel: 'No Sash',
    isMinor: true,
    createdAtIso: '2026-11-30T23:30:00.000Z',
  });

  assert.equal(
    payload.subject,
    '[QMMA-ASK-TABLETOP] [Science & Physiology] Alex Chen (No Sash) — #9a7b3c12'
  );

  assert.ok(payload.text.includes('Minor (<18): YES (<18'));
  assert.ok(payload.html.includes('Minor (&lt;18):'));
  assert.ok(payload.html.includes('YES (&lt;18'));

  for (const body of [payload.text, payload.html]) {
    assert.ok(body.includes('[Cassia Route -> Solace -> Sifu Ting-Jin]'));
    assert.ok(body.includes('Alex Chen'));
    assert.ok(body.includes('alex.chen@example.com'));
    assert.ok(body.includes('No Sash'));
    assert.ok(body.includes(questionId));
    assert.ok(body.includes('--- BEGIN STUDENT QUESTION ---'));
    assert.ok(
      body.includes('Why do we cap isometric horse stance work at 10 minutes per session?')
    );
    assert.ok(body.includes('--- END STUDENT QUESTION ---'));
  }
});

test('buildAskTabletopEmailPayload escapes HTML and strips CR/LF from subject headers', () => {
  const payload = buildAskTabletopEmailPayload({
    questionId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    topic: 'CURRICULUM_GATE',
    questionText: '<script>alert("xss")</script> Is Gate 1 ready for video upload?',
    studentName: 'Sam\r\nBcc: attacker@evil.test',
    studentEmail: 'sam@example.com',
    sashLabel: 'White Sash',
    isMinor: false,
  });

  assert.equal(payload.subject.includes('\r'), false);
  assert.equal(payload.subject.includes('\n'), false);
  assert.equal(payload.html.includes('<script>'), false);
  assert.ok(payload.html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(payload.text.includes('No (18+)'));
});

test('migration, email helper, and UI follow QMMA Ask the Tabletop & personal-only invariants', () => {
  const migrationSql = readFileSync(
    resolve(repoRoot, 'supabase/migrations/003_ask_tabletop.sql'),
    'utf8'
  );
  assert.ok(migrationSql.includes('CREATE TABLE public.student_questions'));
  assert.ok(migrationSql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(migrationSql.includes('user_id = auth.uid() OR public.is_shifu()'));

  const emailTs = readFileSync(resolve(repoRoot, 'src/lib/email.ts'), 'utf8');
  assert.ok(emailTs.includes('sendAskTabletopEmail'));
  assert.ok(
    emailTs.includes(
      "process.env.RESEND_ASK_TABLETOP_FROM ||\n    'QMMA Ask the Tabletop <tabletop@hunggarscience.com>'"
    ) ||
      emailTs.includes(
        "process.env.RESEND_ASK_TABLETOP_FROM || 'QMMA Ask the Tabletop <tabletop@hunggarscience.com>'"
      )
  );
  assert.ok(emailTs.includes('process.env.SHIFU_ALERT_EMAIL'));
  assert.ok(emailTs.includes("throw new Error('Missing SHIFU_ALERT_EMAIL')"));
  assert.equal(/google\.com/i.test(emailTs), false);
  assert.ok(emailTs.includes('replyTo: params.studentEmail'));

  const envExample = readFileSync(resolve(repoRoot, '.env.example'), 'utf8');
  assert.ok(envExample.includes('SHIFU_ALERT_EMAIL='));
  assert.ok(envExample.includes('RESEND_ASK_TABLETOP_FROM='));
  assert.equal(/google\.com/i.test(envExample), false);

  const navShell = readFileSync(resolve(repoRoot, 'src/components/NavShell.tsx'), 'utf8');
  assert.ok(navShell.includes("href: '/app/ask'"));

  const todayClient = readFileSync(
    resolve(repoRoot, 'src/components/TodayDashboardClient.tsx'),
    'utf8'
  );
  assert.ok(todayClient.includes('href="/app/ask"'));

  const askClient = readFileSync(
    resolve(repoRoot, 'src/components/AskTabletopClient.tsx'),
    'utf8'
  );
  assert.ok(askClient.includes('Minor Safety Notice'));
  assert.equal(/google/i.test(askClient), false);
  assert.equal(/cassia/i.test(askClient), false);
  assert.equal(/solace/i.test(askClient), false);
});

test('Zod schema module validates identically when zod is available', async (t) => {
  let mod: typeof import('../src/lib/askTabletop.ts');
  try {
    mod = await import('../src/lib/askTabletop.ts');
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ERR_MODULE_NOT_FOUND') {
      t.skip('zod package not installed in node_modules');
      return;
    }
    throw err;
  }

  const parsed = mod.askTabletopCreateSchema.safeParse({
    topic: 'SCHOOL_TRAINING',
    questionText: 'How many times per week should I practice Da Sam Sing?',
  });
  assert.equal(parsed.success, true);

  const bad = mod.askTabletopCreateSchema.safeParse({
    topic: 'SCHOOL_TRAINING',
    questionText: 'short',
  });
  assert.equal(bad.success, false);
});
