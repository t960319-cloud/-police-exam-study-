import fs from 'node:fs';
// Later edits must not alter the historical input of earlier batch regressions.
// These are the actual source objects captured before the 2026-12-07 review.
const evidence=JSON.parse(fs.readFileSync(new URL('../docs/legal-evidence-2026-12-07-complete93.json',import.meta.url),'utf8'));
const previous=new Map(evidence.previousQuestionSnapshots.map(q=>[q.id,q]));
export const questionsBeforeCompleteReview=questions=>questions.map(q=>previous.get(q.id)??q);
