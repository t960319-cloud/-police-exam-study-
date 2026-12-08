import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const e=read('../docs/legal-evidence-2026-12-08-select89.json'),events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url),papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)]),essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(raw),e.rawCorpusCanonicalSha256,'all original source objects unchanged');
const at=events.findIndex(v=>v.eventId===e.eventId);assert.equal(at,64);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];assert.equal(hash(history),e.historyCanonicalSha256);assert(validateLegalEvent(event,new Set([...raw.questions,...raw.essays,...raw.laws].map(q=>q.id))));
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const selected=new Map(event.patches.map(p=>[p.targetId,p]));assert.equal(selected.size,14);assert.deepEqual([...selected.keys()],e.targets);
const snapshots=new Map(e.beforeMergedSnapshots.map(q=>[q.id,q]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
const omit=(q,fields)=>Object.fromEntries(Object.entries(q).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','analysisMode','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
let changes=0;
for(const [i,q]of after.questions.entries()){
 const old=before.questions[i],p=selected.get(q.id);
 if(!p){assert.deepEqual(q,old,q.id+' unselected');continue;}
 const review=e.reviewResults.find(r=>r.targetId===q.id);assert(review);assert.deepEqual(old,snapshots.get(q.id));assert.deepEqual(original(q),original(old));assert.equal(hash(original(q)),review.originalInvariantSha256);
 assert.equal(old.verified,false);assert.equal(q.verified,false);assert.equal(review.verified,false);assert.equal(q.amendment.status,'review');assert.equal(q.amendment.checkedAt,'2026-12-08');assert(review.newContribution.trim()&&review.remainingGap.trim());
 const indexes=q.options.map((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction?j:-1).filter(j=>j>=0);
 assert(indexes.length);assert.deepEqual(indexes,review.updatedOptionIndexes);assert.deepEqual(indexes,p.optionOverrides.map(o=>o.index));changes+=indexes.length;
 for(const o of p.optionOverrides){assert.equal(o.trueStatement,old.options[o.index].trueStatement);assert(o.explanation.length>=12&&o.correction.length>=12);}
}
assert.equal(changes,18);assert.equal(changes,e.updatedOptions);assert.equal(e.newlyVerifiedQuestions,0);assert.equal(e.retainedReviewAmongUpdated,14);assert.equal(e.reviewedQuestions,89);assert.equal(e.reviewedOptions,356);assert.equal(e.unchangedReviews.length,75);
const reviewed=[...e.targets,...e.unchangedReviews.map(q=>q.id)].sort();assert.equal(new Set(reviewed).size,89);assert.deepEqual(reviewed,before.questions.filter(q=>!q.verified).map(q=>q.id).sort());
assert.deepEqual(after.essays,before.essays);assert.deepEqual(after.laws,before.laws);
assert.deepEqual({questionsNotVerified:after.questions.filter(q=>!q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length},e.counts);assert.deepEqual(e.counts,{questionsNotVerified:89,essaysNotVerified:20,reviewFilter:90});
const get=id=>after.questions.find(q=>q.id===id);
assert.match(get('duty111_20').options[2].explanation,/五分鐘至十分鐘/);assert.match(get('duty114_21').options[1].explanation,/暗哨/);
assert.match(get('duty112_14').options[2].correction,/不宣稱.*72/);assert.match(get('investigation115_41').amendment.note,/114\.7\.11/);
assert.match(get('law113-inner-10').options[1].correction,/第8款.*第1款/);assert.match(get('law113-inner-10').options[3].explanation,/不罰/);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(e.learningDataWrites,0);
console.log(JSON.stringify({reviewedQuestions:89,supplementedQuestions:14,updatedOptions:changes,unchangedAfterReview:75,newlyVerified:0,allOriginalObjectsAndFinalCreditPreserved:true,preservedCuratedEvents:64,counts:e.counts}));
