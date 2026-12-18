export interface WeeklyTargetEnrollmentState {
  current_gate_number: number;
  current_lesson_number: number;
}

export interface GateBoundaryInfo {
  id: string;
  gate_number: number;
  unlock_after_lesson_number: number;
}

/**
 * BR-3.2: Weekly commitment Xx/wk is locked during active Gates and
 * editable ONLY at Gate 1 Lesson 1 or right after passing Gate N-1
 * before starting Gate N (`current_lesson_number === currentGate.unlock_after_lesson_number + 1`).
 */
export function isAtGateBoundaryForWeeklyTarget(params: {
  enrollment: WeeklyTargetEnrollmentState | null | undefined;
  currentGate: GateBoundaryInfo | null | undefined;
  prevGate: GateBoundaryInfo | null | undefined;
  hasPrevGatePass: boolean;
}): boolean {
  const { enrollment, currentGate, prevGate, hasPrevGatePass } = params;
  if (!enrollment) {
    return false;
  }

  if (enrollment.current_gate_number === 1) {
    const startLesson = currentGate ? currentGate.unlock_after_lesson_number + 1 : 1;
    return enrollment.current_lesson_number === startLesson;
  }

  if (!currentGate || !prevGate || !hasPrevGatePass) {
    return false;
  }

  return enrollment.current_lesson_number === currentGate.unlock_after_lesson_number + 1;
}
