import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(specifier, context, next) {
 try { return await next(specifier, context); }
 catch (error) { if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !/\\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context); throw error; }
}`)}`, import.meta.url);
const { advanceDailyPractice, chooseDailyQuestions, practiceResults, readDailyPractice, savePracticeAnswer, startDailyPractice } = await import('../lib/daily-practice.ts');

const ids = Array.from({ length: 8 }, (_, i) => `question-${i + 1}`);
const answered = correct => ({ selected: [1], revealed: true, answered: true, correct });
const revealed = { selected: [], revealed: true, answered: false, correct: null };
const today = '2026-12-31';
const tomorrow = '2027-01-01';

test('a partially completed round retains its fixed order, fourth question and unsubmitted choice', () => {
  let session = startDailyPractice(ids, today, null);
  for (let i = 0; i < 3; i++) {
    session = savePracticeAnswer(session, ids[i], answered(i !== 1));
    session = advanceDailyPractice(session, today);
  }
  session = savePracticeAnswer(session, ids[3], { selected: [2], revealed: false, answered: false, correct: null });
  const restored = readDailyPractice(JSON.parse(JSON.stringify(session)));
  assert.equal(restored.index, 3);
  assert.deepEqual(restored.questionIds, ids);
  assert.deepEqual(restored.answers[ids[3]].selected, [2]);
  assert.equal(restored.answers[ids[3]].answered, false);
  assert.deepEqual(practiceResults(restored), { [ids[0]]: true, [ids[1]]: false, [ids[2]]: true });
  assert.equal(advanceDailyPractice(restored, today), restored, 'An unrevealed answer cannot advance');
});

test('submitted or directly revealed answers survive reopening without becoming a new attempt', () => {
  let session = startDailyPractice(ids, today, null);
  session = savePracticeAnswer(session, ids[0], answered(true));
  const restored = readDailyPractice(JSON.parse(JSON.stringify(session)));
  assert.deepEqual(restored.answers[ids[0]], answered(true));
  assert.deepEqual(practiceResults(restored), { [ids[0]]: true });
  session = advanceDailyPractice(restored, today);
  session = savePracticeAnswer(session, ids[1], revealed);
  session = advanceDailyPractice(session, today);
  assert.deepEqual(practiceResults(session), { [ids[0]]: true }, 'Viewing an explanation is not counted as an answer');
  assert.equal(session.index, 2);
});

test('unfinished work resumes across days; a completed round starts a new day cleanly', () => {
  let session = startDailyPractice(ids, today, null);
  for (let i = 0; i < ids.length; i++) {
    session = savePracticeAnswer(session, ids[i], revealed);
    if (i === 3) assert.equal(readDailyPractice(JSON.parse(JSON.stringify(session))).index, 3);
    session = advanceDailyPractice(session, i < 3 ? today : tomorrow);
  }
  assert.equal(session.completed, true);
  assert.equal(session.seenOn, tomorrow);
  assert.deepEqual(session.seenIds, ids);
  const next = startDailyPractice(['next-1'], tomorrow, session);
  assert.equal(next.round, 1);
  assert.deepEqual(next.seenIds, [...ids, 'next-1']);
  assert.deepEqual(practiceResults(next), {});
});

test('later batches prefer unseen eligible questions and reuse only when necessary', () => {
  const questions = Array.from({ length: 20 }, (_, i) => ({ id: `question-${i + 1}`, topic: 'topic', verified: true }));
  const first = chooseDailyQuestions(questions, {}, [], today, null);
  assert.equal(first.questions.length, 8);
  const saved = { ...startDailyPractice(first.questions.map(q => q.id), today, null), completed: true, index: 7 };
  const second = chooseDailyQuestions(questions, {}, [], today, saved);
  assert.equal(second.repeated, 0);
  assert(second.questions.every(q => !saved.seenIds.includes(q.id)));
  const savedSecond = { ...startDailyPractice(second.questions.map(q => q.id), today, saved), completed: true, index: 7 };
  const third = chooseDailyQuestions(questions, {}, [], today, savedSecond);
  assert.equal(third.questions.length, 8);
  assert.equal(third.repeated, 4);
  assert.equal(new Set(third.questions.map(q => q.id)).size, 8);
  assert(third.questions.slice(0, 4).every(q => !savedSecond.seenIds.includes(q.id)));
  assert.equal(chooseDailyQuestions(questions, {}, [], tomorrow, savedSecond).repeated, 0);
  const earlier = { [`day:${today}`]: { value: { questions: ['question-1', 'question-2'] }, updatedAt: 1 } };
  assert(chooseDailyQuestions(questions, earlier, [], today, null).questions.every(q => !earlier[`day:${today}`].value.questions.includes(q.id)));
});

test('malformed saved sessions are rejected and other questions cannot change the current answer', () => {
  const session = startDailyPractice(ids, today, null);
  assert.equal(savePracticeAnswer(session, ids[1], answered(true)), session);
  for (const invalid of [null, {}, { ...session, index: 8 }, { ...session, questionIds: ['same', 'same'] },
    { ...session, answers: { [ids[0]]: { ...answered(true), selected: [9] } } },
    { ...session, answers: { [ids[0]]: { ...answered(true), revealed: false } } }]) {
    assert.equal(readDailyPractice(invalid), null);
  }
});
