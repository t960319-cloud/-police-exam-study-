import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { QUESTIONS, ESSAYS, LAWS } from '../lib/study-data.ts';
import { applyLegalEvents, validateLegalEvent } from '../lib/legal-updates.ts';
import { isAnswerCorrect } from '../lib/grading.ts';
import { hasUnverifiedLegalSources, needsLegalReview } from '../lib/study-priorities.ts';

const read = url => JSON.parse(fs.readFileSync(url, 'utf8'));
const folder = new URL('../lib/past-papers/', import.meta.url);
const papers = fs.readdirSync(folder).filter(n => /^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n => read(new URL(n, folder)));
const raw = { questions: [...QUESTIONS, ...papers.flatMap(p => p.questions)], essays: [...ESSAYS, ...papers.flatMap(p => p.essays)], laws: LAWS };
const events = read(new URL('../lib/curated-updates.json', import.meta.url));
const ids = new Set(Object.values(raw).flat().map(item => item.id));
assert.equal(ids.size, 1009, 'Stable corpus IDs must be unique');
for (const event of events) assert(validateLegalEvent(event, ids), `Invalid event: ${event.eventId}`);
const data = applyLegalEvents(raw.questions, raw.essays, events, raw.laws);
const filled = value => typeof value === 'string' && value.trim().length > 0;
const placeholder = /^(?:待補(?:充)?|詳解待補|補充中|TODO|TBD|略|同上|詳見前述)[。.!！\s]*$/i;
const genericFeedback = /^無須修正；依題示及當年度法制判斷。?$/;
const findings = [];
function text(value, label) {
  if (!filled(value) || placeholder.test(value.trim())) findings.push(label);
}
let options = 0, grading = 0;
for (const [i, q] of data.questions.entries()) {
  text(q.title, `${q.id}:title`); text(q.stem, `${q.id}:stem`); text(q.takeaway, `${q.id}:takeaway`);
  assert.equal(q.options.length, 4, q.id);
  for (const [j, option] of q.options.entries()) {
    options++;
    for (const field of ['text', 'explanation', 'correction']) text(option[field], `${q.id}:${j}:${field}`);
    assert.equal(typeof option.trueStatement, 'boolean', `${q.id}:${j}:truth`);
    if (genericFeedback.test(option.correction.trim())) findings.push(`${q.id}:${j}:genericFeedback`);
  }
  if (new Set(q.options.map(o => o.explanation.trim())).size === 1) findings.push(`${q.id}:identicalExplanations`);
  if (hasUnverifiedLegalSources(q)) text(q.amendment?.note || q.explanationReview?.note, `${q.id}:missingSourceNote`);
  for (let mask = 0; mask < 16; mask++) {
    const answers = [0, 1, 2, 3].filter(j => mask & (1 << j));
    assert.equal(isAnswerCorrect(q, answers), isAnswerCorrect(raw.questions[i], answers), `${q.id}:${mask}:grading`);
    grading++;
  }
}
for (const essay of data.essays) {
  text(essay.title, `${essay.id}:title`); text(essay.prompt, `${essay.id}:prompt`);
  for (const field of ['intro', 'basis', 'analysis', 'conclusion']) text(essay.model[field], `${essay.id}:${field}`);
  assert(essay.allocation.length > 0, `${essay.id}:allocation`);
  assert.equal(essay.allocation.reduce((sum, item) => sum + item.points, 0), essay.points, `${essay.id}:points`);
  if (hasUnverifiedLegalSources(essay)) text(essay.amendment?.note || essay.explanationReview?.note, `${essay.id}:missingSourceNote`);
}
for (const law of data.laws) {
  for (const field of ['title', 'original', 'originalLabel', 'core', 'memory', 'version', 'verificationNote']) text(law[field], `${law.id}:${field}`);
  for (const field of ['points', 'traps']) {
    assert(Array.isArray(law[field]) && law[field].length > 0, `${law.id}:${field}`);
    for (const [i, item] of law[field].entries()) text(item, `${law.id}:${field}:${i}`);
  }
}
assert.deepEqual([data.questions.length, options, data.essays.length, data.laws.length], [910, 3640, 66, 33]);
assert.deepEqual(findings, [], 'Incomplete content or generic feedback remains');
const canonical = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const report = {
  passed: true, checkedAtUtc: new Date().toISOString(),
  scope: 'Content fields, concrete feedback, essay allocations, law-card fields, source notes and unchanged grading; not a new substantive legal review',
  questions: data.questions.length, options, essays: data.essays.length, lawCards: data.laws.length, curatedEvents: events.length,
  blankOrPlaceholderFields: 0, identicalFourOptionExplanations: 0, knownGenericFeedbackRemaining: 0,
  essayModelsAndAllocationsComplete: true, lawCardContentFieldsComplete: true, unresolvedSourcesHaveNotes: true,
  gradingCombinationsCompared: grading,
  pendingExplanations: [data.questions.filter(needsLegalReview).length, data.essays.filter(needsLegalReview).length],
  sourceNotes: [data.questions.filter(hasUnverifiedLegalSources).length, data.essays.filter(hasUnverifiedLegalSources).length],
  rawCorpusCanonicalSha256: createHash('sha256').update(canonical(raw)).digest('hex'),
  productionLearningWrites: 0, sourceResearchPerformed: false, productionDeploymentPerformed: false,
};
console.log(JSON.stringify(report, null, 2));
