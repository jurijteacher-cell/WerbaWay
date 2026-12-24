export type SavedSubmission = {
  exerciseId: string;
  lessonSlug: string;
  answer: unknown;
  isCorrect: boolean | null;
  autoGraded: boolean;
  teacherFeedback: string | null;
  submittedAt: string;
  gradedAt: string | null;
};

export function submissionKey(lessonSlug: string, exerciseId: string) {
  return `${lessonSlug}:${exerciseId}`;
}
