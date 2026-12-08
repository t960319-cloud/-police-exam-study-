import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';

const read=path=>JSON.parse(fs.readFileSync(new URL(path,import.meta.url),'utf8'));
const evidence=read('../docs/legal-evidence-2026-12-07-complete93.json');
const events=read('../lib/curated-updates.json');
const folder=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder),'utf8')));
const raw={questions:questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)]),essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=value=>createHash('sha256').update(canonical(value)).digest('hex');
const omit=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([key])=>!keys.includes(key)));
function originalHash(q){
 const data=omit(q,['verified','analysisMode','currentAnswer','takeaway','amendment','sources','options']);
 data.options=q.options.map(o=>omit(o,['explanation','correction','index']));
 return hash(data);
}
const history=events.slice(0,evidence.preservedCuratedEvents);
assert.equal(history.length,60);assert.equal(hash(history),evidence.preservedCuratedCanonicalSha256);
const through=events.slice(0,history.length+evidence.eventIds.length);
const added=through.slice(history.length);
assert.deepEqual(added.map(e=>e.eventId),evidence.eventIds);
assert.deepEqual(added.map(e=>e.patches.length),evidence.eventPatchCounts);
const ids=new Set([...raw.questions,...raw.essays,...raw.laws].map(q=>q.id));
assert(added.every(e=>validateLegalEvent(e,ids)));
const patches=added.flatMap(e=>e.patches),selected=new Map(patches.map(p=>[p.targetId,p]));
assert.equal(patches.length,selected.size);assert.equal(selected.size,evidence.supplementedQuestions);
assert.deepEqual([...selected.keys()].sort(),evidence.targets.toSorted());
assert(patches.every(p=>p.optionOverrides?.length===4&&!p.model));
assert.equal(patches.length*4,evidence.supplementedOptions);
const snapshots=evidence.previousQuestionSnapshots,before=new Map(snapshots.map(q=>[q.id,q]));
assert.equal(hash(snapshots),evidence.previousQuestionSnapshotsSha256);
assert.equal(before.size,93);assert.equal(evidence.reviewedQuestions,93);assert.equal(evidence.reviewedOptions,372);
const baselineRaw=raw.questions.map(q=>before.get(q.id)??q);
const baseline=applyLegalEvents(baselineRaw,raw.essays,history,raw.laws);
const pending=baseline.questions.filter(q=>!q.verified).map(q=>q.id).sort();
assert.equal(pending.length,93);assert.deepEqual(evidence.reviewedTargets.toSorted(),pending);
assert.deepEqual(evidence.reviewResults.map(r=>r.targetId).sort(),pending);
assert.equal(new Set(evidence.reviewResults.map(r=>r.targetId)).size,93);
const result=applyLegalEvents(raw.questions,raw.essays,through,raw.laws);
for(const review of evidence.reviewResults){
 const q=result.questions.find(q=>q.id===review.targetId),old=before.get(q.id),prior=baseline.questions.find(p=>p.id===q.id),patch=selected.get(q.id);
 assert.equal(prior.verified,false);assert.equal(review.beforeVerified,false);assert.equal(review.reviewedOptions,4);
 assert.equal(originalHash(q),review.originalInvariantHash,q.id+' original text and final scoring');
 assert.equal(originalHash(old),review.originalInvariantHash,q.id+' original source snapshot');
 if(review.outcome==='unchanged-after-review'){
  assert(!patch,q.id+' no event for unchanged item');assert(review.unchangedReason.trim());
  assert.deepEqual(raw.questions.find(p=>p.id===q.id),old,q.id+' unchanged source');
  assert.deepEqual(q,prior,q.id+' unchanged latest content');continue;
 }
 assert.equal(review.outcome,'supplemented');assert(patch);assert(review.newContribution.trim());
 assert.equal(q.verified,review.verified);assert.equal(patch.verified,review.verified);
 assert.equal(q.amendment.checkedAt,'2026-12-07');assert.equal(q.amendment.status,review.amendmentStatus);
 assert(q.options.some((o,i)=>o.explanation!==prior.options[i].explanation||o.correction!==prior.options[i].correction),q.id+' substantive option change');
 if(q.verified){assert(['none','changed'].includes(q.amendment.status));assert.notEqual(q.amendment.effectiveStatus,'unverified');assert(review.closedGap.trim());}
 else{assert(['review','changed'].includes(q.amendment.status));assert(review.remainingGap.trim());}
 for(const [i,option] of q.options.entries()){
  assert(option.explanation.trim().length>=12&&option.correction.trim().length>=12);
  assert.equal(option.explanation,patch.optionOverrides[i].explanation);assert.equal(option.correction,patch.optionOverrides[i].correction);
  assert.equal(option.trueStatement,old.options[i].trueStatement);
 }
 assert.equal(q.currentAnswer,patch.currentAnswer);assert.equal(q.takeaway,patch.takeaway);
}
assert.equal(evidence.reviewResults.filter(r=>r.outcome==='unchanged-after-review').length,evidence.unchangedAfterReview);
assert.equal(evidence.supplementedQuestions+evidence.unchangedAfterReview,93);
const cleared=patches.filter(p=>p.verified).length;
assert.equal(cleared,evidence.verifiedQuestions);assert.equal(evidence.retainedReviewInBatch,93-cleared);
assert.equal(result.questions.length,910);assert.equal(result.essays.length,66);assert.equal(result.laws.length,33);
assert.equal(result.questions.filter(q=>q.analysisMode==='answer-key').length,0);
assert(result.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())), 'all 910 questions have four explanations and correction notes');
assert.deepEqual(evidence.essayTargets,[]);assert.equal(hash(raw.essays),evidence.unchangedEssayRawCanonicalSha256);assert.equal(hash(raw.laws),evidence.unchangedLawRawCanonicalSha256);
assert.equal(hash(raw.questions.filter(q=>!selected.has(q.id))),evidence.unchangedQuestionRawCanonicalSha256);
const counts={questionsNotVerified:result.questions.filter(q=>!q.verified).length,essaysNotVerified:result.essays.filter(e=>!e.verified).length,reviewFilter:result.questions.filter(needsLegalReview).length};
assert.deepEqual(counts,evidence.counts);assert.deepEqual(counts,{questionsNotVerified:93-cleared,essaysNotVerified:20,reviewFilter:94-cleared});
assert.equal(evidence.learningDataWrites,0);assert.equal(evidence.currentLawRevisionChecks.length,9);
const graded=result.questions.find(q=>q.id==='law113-inner-19');
assert.deepEqual(graded.acceptedAnswers,[1,2]);assert.match(graded.currentAnswer,/B.*C|Ｂ.*Ｃ/);
for(const id of ['scene110-17','duty113_04']){
 const q=result.questions.find(q=>q.id===id);assert.equal(q.amendment.effectiveStatus,'mixed');assert.match(q.amendment.note,/115\.12\.31|2026-12-31/);
}
console.log(JSON.stringify({reviewedQuestions:93,supplementedQuestions:patches.length,unchangedAfterReview:evidence.unchangedAfterReview,newlyVerified:cleared,fourOptionExplanations:910,originalTextAndScoringPreserved:true,preservedCuratedEvents:history.length,counts}));
