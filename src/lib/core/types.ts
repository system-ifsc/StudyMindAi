import type { LearningTables } from "./learning-data";
export type Priority = 1 | 2 | 3;

export interface Profile {
  id: string;
  education?: import("./education").Education | null | undefined;
  academic?: import("./academic").AcademicProfile | null | undefined;
  avatar_url?: string | null | undefined;
  display_name: string;
  course: string;
  objective: string;
  weekly_hours: number;
  /** Minutos disponíveis por dia da semana, índice 0 = segunda … 6 = domingo. */
  availability: number[];
  onboarded: boolean;
  tutorial_completed?: boolean;
}

export interface Subject {
  academic_key?: string | null | undefined;
  academic_phase?: number | null | undefined;
  academic_hours?: number | null | undefined;
  id: string;
  name: string;
  color: string;
  created_at?: string;
}
export interface Task {
  id: string;
  subject_id: string | null;
  title: string;
  notes: string;
  due_date: string;
  duration_min: number;
  priority: Priority;
  done: boolean;
  completed_at: string | null;
  created_at?: string;
}
export interface StudySession {
  id: string;
  client_id: string;
  subject_id: string | null;
  task_id: string | null;
  title: string;
  started_at: string;
  ended_at: string;
  minutes: number;
}
export interface Flashcard {
  image_url?: string | null | undefined;
  audio_url?: string | null | undefined;
  collection?: string | undefined;
  folder?: string | undefined;
  favorite?: boolean | undefined;
  position?: number | undefined;
  reviews?:
    | {
        grade: 0 | 1 | 2 | 3;
        on: string;
        practice_id?: string | undefined;
        mode?: string | undefined;
        assessment?: "self" | "objective" | "ai" | undefined;
        correct?: boolean | undefined;
      }[]
    | undefined;
  id: string;
  subject_id: string | null;
  front: string;
  back: string;
  due_date: string;
  interval_days: number;
  ease: number;
  reps: number;
}
export interface Goal {
  id: string;
  title: string;
  target_date: string | null;
  done: boolean;
}
export interface Material {
  folder?: string | undefined;
  favorite?: boolean | undefined;
  source_url?: string | null | undefined;
  source_type?: "transcript" | null | undefined;
  academic_key?: string | null | undefined;
  id: string;
  name: string;
  kind: "txt" | "md" | "pdf";
  content: string;
  updated_at?: string;
  subject_id?: string | null | undefined;
}
export interface QuizAnswer {
  id: string;
  question_id: string;
  topic: string;
  correct: boolean;
  answered_at: string;
}

export interface Tables extends LearningTables {
  subjects: Subject;
  tasks: Task;
  study_sessions: StudySession;
  flashcards: Flashcard;
  goals: Goal;
  materials: Material;
  quiz_answers: QuizAnswer;
}
export type TableName = keyof Tables;
export const TABLES: TableName[] = [
  "subjects",
  "tasks",
  "study_sessions",
  "flashcards",
  "goals",
  "materials",
  "quiz_answers",
  "study_conversations",
  "study_messages",
  "study_message_sources",
  "study_message_feedback",
  "generated_question_sets",
  "generated_questions",
  "generated_question_options",
  "generated_question_sources",
  "question_attempts",
  "question_attempt_answers",
  "material_files",
];
