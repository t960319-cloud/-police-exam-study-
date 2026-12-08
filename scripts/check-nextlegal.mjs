import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=path=>JSON.parse(fs.readFileSync(new URL(path,import.meta.url),'utf8'));
const e=read('../docs/legal-evidence-2026-12-08-nextlegal.json'),events=read('../lib/curated-updates.json');
const folder=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder),'utf8')));
const raw={questions:questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)]),essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=v=>JSON.stringify(v,(_k,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(raw),e.rawCorpusCanonicalSha256,'all static source objects remain exactly unchanged');
const at=events.findIndex(v=>v.eventId===e.eventId);assert.equal(at,63);assert.equal(at,e.historyEventCount);
const prior=events.slice(0,at),event=events[at];assert.equal(hash(prior),e.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set([...raw.questions,...raw.essays,...raw.laws].map(q=>q.id))));
const before=applyLegalEvents(raw.questions,raw.essays,prior,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...prior,event],raw.laws);
const selected=new Map(event.patches.map(p=>[p.targetId,p]));assert.equal(selected.size,7);assert.deepEqual([...selected.keys()],e.targets);
const snapshots=new Map(e.beforeMergedSnapshots.map(q=>[q.id,q]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
const omit=(q,fields)=>Object.fromEntries(Object.entries(q).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','analysisMode','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
let updated=0;
for(const [i,q] of after.questions.entries()){
 const old=before.questions[i],p=selected.get(q.id);
 if(!p){assert.deepEqual(q,old,q.id+' unselected');continue;}
 const review=e.reviewResults.find(r=>r.targetId===q.id);assert(review);
 assert.deepEqual(old,snapshots.get(q.id),q.id+' actual preceding snapshot');
 assert.deepEqual(original(q),original(old),q.id+' all original wording and final credit');assert.equal(hash(original(q)),review.originalInvariantSha256);
 assert.equal(old.verified,false);assert.equal(q.verified,review.verified);assert.equal(q.amendment.checkedAt,'2026-12-08');
 const changes=q.options.map((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction?j:-1).filter(j=>j>=0);
 assert.deepEqual(changes,review.updatedOptionIndexes);assert.deepEqual(changes,p.optionOverrides.map(o=>o.index));assert(changes.length>0,q.id+' substantive option edit');updated+=changes.length;
 for(const o of p.optionOverrides){assert.equal(q.options[o.index].trueStatement,old.options[o.index].trueStatement);assert(o.explanation.length>=12&&o.correction.length>=12);}
 assert(review.newContribution.trim());
 if(q.verified){assert(['none','changed'].includes(q.amendment.status));assert(review.closedGap.trim());}
 else{assert(['review','changed'].includes(q.amendment.status));assert(review.remainingGap.trim());}
}
assert.equal(updated,12);assert.equal(updated,e.updatedOptions);
assert.equal(e.reviewedQuestions,21);assert.equal(e.reviewedOptions,84);assert.equal(e.unchangedReviews.length,14);
assert.equal(new Set([...e.targets,...e.unchangedReviews.map(q=>q.id)]).size,21);
assert.equal(after.questions.filter(q=>q.verified).length-before.questions.filter(q=>q.verified).length,2);
assert.equal(e.newlyVerifiedQuestions,2);assert.equal(e.retainedReviewAmongUpdated,5);
assert.deepEqual(after.essays,before.essays);assert.deepEqual(after.laws,before.laws);
assert.deepEqual({questionsNotVerified:after.questions.filter(q=>!q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length},e.counts);
assert.deepEqual(e.counts,{questionsNotVerified:89,essaysNotVerified:20,reviewFilter:90});
const social=after.questions.find(q=>q.id==='law114-outer-14'),contact=after.questions.find(q=>q.id==='scene115-02');
assert.match(social.options[0].explanation,/113.*2月26.*2月27/);assert.match(social.options[0].correction,/未證明.*同時.*日期時間戳/);
assert.match(contact.options[2].explanation,/三日/);assert.match(contact.options[2].correction,/一日.*十二小時.*歷史/);
assert.match(contact.options[3].explanation,/知情後.*立即/);assert.equal(contact.answer,1);assert.equal(social.answer,1);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));
assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(e.learningDataWrites,0);
console.log(JSON.stringify({reviewedQuestions:21,supplementedQuestions:7,updatedOptions:updated,unchangedAfterReview:14,newlyVerified:2,originalTextAndFinalCreditPreserved:true,allStaticObjectsUnchanged:true,preservedCuratedEvents:63,counts:e.counts}));
