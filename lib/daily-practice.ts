import { isObject } from "./study-records";
import type { StudyRecords } from "./study-records";
import type { Question } from "./study-data";
import { selectDailyQuestions } from "./study-priorities";

export const DAILY_PRACTICE_KEY = "settings:dailyPractice";
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const questionIdPattern = /^[a-zA-Z0-9_-]{1,100}$/;

export type PracticeAnswer = {
  selected: number[];
  revealed: boolean;
  answered: boolean;
  correct: boolean | null;
};

export type DailyPractice = {
  version: 1;
  startedOn: string;
  round: number;
  questionIds: string[];
  index: number;
  answers: Record<string, PracticeAnswer>;
  completed: boolean;
  seenOn: string;
  seenIds: string[];
};

const validIds = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 5000
  && value.every(id => typeof id === "string" && questionIdPattern.test(id)) && new Set(value).size === value.length;

export function readDailyPractice(value: unknown): DailyPractice | null {
  if (!isObject(value) || value.version !== 1 || typeof value.startedOn !== "string" || !dayPattern.test(value.startedOn)
    || typeof value.seenOn !== "string" || !dayPattern.test(value.seenOn)
    || !Number.isSafeInteger(value.round) || (value.round as number) < 1
    || !validIds(value.questionIds) || !value.questionIds.length || value.questionIds.length > 8
    || !validIds(value.seenIds) || !Number.isSafeInteger(value.index) || (value.index as number) < 0
    || (value.index as number) >= value.questionIds.length || typeof value.completed !== "boolean"
    || (value.completed && value.index !== value.questionIds.length - 1) || !isObject(value.answers)) return null;
  for (const [id, answer] of Object.entries(value.answers)) {
    if (!value.questionIds.includes(id) || !isObject(answer) || !Array.isArray(answer.selected)
      || answer.selected.length > 4 || answer.selected.some(n => !Number.isInteger(n) || n < 0 || n > 3)
      || new Set(answer.selected).size !== answer.selected.length || typeof answer.revealed !== "boolean"
      || typeof answer.answered !== "boolean" || (answer.answered && (!answer.revealed || !answer.selected.length))
      || (answer.answered ? typeof answer.correct !== "boolean" : answer.correct !== null)) return null;
  }
  return value as DailyPractice;
}

export function startDailyPractice(questionIds: string[], today: string, previous: DailyPractice | null): DailyPractice {
  const sameDay = previous?.seenOn === today;
  const seenIds = Array.from(new Set([...(sameDay ? previous.seenIds : []), ...questionIds]));
  return { version: 1, startedOn: today, round: previous?.startedOn === today ? previous.round + 1 : 1, questionIds,
    index: 0, answers: {}, completed: false, seenOn: today, seenIds };
}

export function chooseDailyQuestions(questions: Question[], records: StudyRecords, topics: { topic: { id: string }; score: number }[], today: string, previous: DailyPractice | null) {
  const seen = new Set(previous?.seenOn === today ? previous.seenIds : []);
  const day = records[`day:${today}`]?.value;
  if (isObject(day) && Array.isArray(day.questions)) for (const id of day.questions) if (typeof id === "string") seen.add(id);
  const fresh = selectDailyQuestions(questions.filter(q => !seen.has(q.id)), records, topics, today);
  const repeat = fresh.length < 8 ? selectDailyQuestions(questions.filter(q => seen.has(q.id)), records, topics, today).slice(0, 8 - fresh.length) : [];
  return { questions: [...fresh, ...repeat], repeated: repeat.length };
}

export function savePracticeAnswer(session: DailyPractice, questionId: string, answer: PracticeAnswer): DailyPractice {
  if (session.completed || session.questionIds[session.index] !== questionId) return session;
  return { ...session, answers: { ...session.answers, [questionId]: answer } };
}

export function advanceDailyPractice(session: DailyPractice, today: string): DailyPractice {
  if (session.completed || !session.answers[session.questionIds[session.index]]?.revealed) return session;
  if (session.index + 1 < session.questionIds.length) return { ...session, index: session.index + 1 };
  return { ...session, completed: true, seenOn: today,
    seenIds: Array.from(new Set([...(session.seenOn === today ? session.seenIds : []), ...session.questionIds])) };
}

export function practiceResults(session: DailyPractice): Record<string, boolean> {
  return Object.fromEntries(Object.entries(session.answers)
    .filter(([, answer]) => answer.answered && answer.correct !== null)
    .map(([id, answer]) => [id, answer.correct as boolean]));
}
