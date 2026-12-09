import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8')),e=read('../docs/legal-evidence-2026-12-09-follow89.json'),events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url),papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(raw),e.rawCorpusCanonicalSha256);
const at=events.findIndex(v=>v.eventId===e.eventId);assert.equal(at,67);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];assert.equal(hash(history),e.historyCanonicalSha256);assert(validateLegalEvent(event,new Set([...raw.questions,...raw.essays,...raw.laws].map(v=>v.id))));
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const selected=new Map(event.patches.map(p=>[p.targetId,p]));assert.equal(selected.size,2);assert.deepEqual([...selected.keys()],['duty111_22','law113-inner-19']);assert.deepEqual(e.targets,[...selected.keys()]);
const snaps=new Map(e.beforeMergedSnapshots.map(q=>[q.id,q]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
const omit=(q,fields)=>Object.fromEntries(Object.entries(q).filter(([k])=>!fields.includes(k))),original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
let changed=0;
for(const [i,q] of after.questions.entries()){
 const old=before.questions[i],p=selected.get(q.id);if(!p){assert.deepEqual(q,old);continue;}
 const review=e.reviewResults.find(v=>v.targetId===q.id);assert.deepEqual(old,snaps.get(q.id));assert.deepEqual(original(q),original(old));assert.equal(hash(original(q)),review.originalInvariantSha256);assert.deepEqual(q.sources,old.sources);
 assert.equal(q.verified,false);assert.equal(q.amendment.status,'review');assert(needsLegalReview(q));assert.equal(q.amendment.checkedAt,'2026-12-09');assert(review.newContribution.trim()&&review.acceptedScope.trim()&&review.remainingGap.trim());
 const indexes=q.options.map((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction?j:-1).filter(j=>j>=0);assert.deepEqual(indexes,review.updatedOptionIndexes);assert.deepEqual(indexes,p.optionOverrides.map(o=>o.index));changed+=indexes.length;
 for(const o of p.optionOverrides)assert.equal(o.trueStatement,old.options[o.index].trueStatement);
}
assert.equal(changed,2);assert.equal(e.supplementedQuestions,2);assert.equal(e.unchangedAfterReview,15);assert.equal(e.reviewInventory.length,17);assert.equal(new Set(e.reviewInventory.map(v=>v.targetId)).size,17);
assert(e.reviewInventory.every(v=>needsLegalReview(before.questions.find(q=>q.id===v.targetId))));assert.equal(e.newlyVerifiedQuestions,0);assert.deepEqual(e.clearedReviewIds,[]);
assert.deepEqual(after.essays,before.essays);assert.deepEqual(after.laws,before.laws);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length};assert.deepEqual(counts,e.counts);assert.deepEqual(counts,{questionsVerified:824,questionsNotVerified:86,essaysNotVerified:20,reviewFilter:89});
const get=id=>after.questions.find(q=>q.id===id);assert(!needsLegalReview(get('q38')));for(const id of ['duty110_20','duty110_22','duty112_10'])assert(needsLegalReview(get(id)));
assert.match(get('duty111_22').options[3].explanation,/集中.*分駐派出所/);assert.match(get('duty111_22').currentAnswer,/頁7至8/);assert.match(get('law113-inner-19').options[1].explanation,/87年.*92年/);assert.match(get('law113-inner-19').options[1].correction,/B或C均給分/);
for(const m of e.researchManifests)assert.equal(hash(e.researchReports[m.group]),m.canonicalSha256);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(e.learningDataWrites,0);
console.log(JSON.stringify({reviewedQuestions:17,supplementedQuestions:2,updatedOptions:2,unchangedAfterReview:15,newlyVerified:0,allOriginalsAndOfficialCreditPreserved:true,preservedCuratedEvents:67,counts}));
