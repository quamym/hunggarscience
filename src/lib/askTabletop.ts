import { z } from 'zod';
import {
  ANSWER_MAX_LENGTH,
  ASK_TABLETOP_TOPICS,
  QUESTION_MAX_LENGTH,
  QUESTION_MIN_LENGTH,
} from './askTabletopCore.ts';

export * from './askTabletopCore.ts';

export const askTabletopCreateSchema = z.object({
  topic: z.enum(ASK_TABLETOP_TOPICS),
  questionText: z
    .string()
    .trim()
    .min(
      QUESTION_MIN_LENGTH,
      `Question must be at least ${QUESTION_MIN_LENGTH} characters.`
    )
    .max(
      QUESTION_MAX_LENGTH,
      `Question must be ${QUESTION_MAX_LENGTH} characters or fewer.`
    ),
});

export const askTabletopAnswerSchema = z.object({
  questionId: z.string().uuid('Valid questionId UUID is required.'),
  shifuAnswer: z
    .string()
    .trim()
    .min(1, 'Shifu answer cannot be empty.')
    .max(
      ANSWER_MAX_LENGTH,
      `Shifu answer must be ${ANSWER_MAX_LENGTH} characters or fewer.`
    ),
});

export type AskTabletopCreateInput = z.infer<typeof askTabletopCreateSchema>;
export type AskTabletopAnswerInput = z.infer<typeof askTabletopAnswerSchema>;
