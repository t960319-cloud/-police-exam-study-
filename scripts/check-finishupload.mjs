import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';

const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const evidence=read('../docs/legal-evidence-2026-12-08-finishupload.json');
const events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const oldRaw={...raw,questions:questionsBeforeFinishUpload(raw.questions)};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(oldRaw),evidence.beforeRawCorpusCanonicalSha256,'exact previous corpus restored, without changing old hashes');
assert.equal(hash(evidence.previousRawSourceSnapshots),evidence.previousRawSourceSnapshotsSha256);
assert.equal(evidence.previousRawSourceSnapshots.length,3);
const at=events.findIndex(e=>e.eventId===evidence.eventId);
assert.equal(at,65);assert.equal(at,evidence.historyEventCount);
const history=events.slice(0,at),event=events[at];
assert.equal(hash(history),evidence.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set([...raw.questions,...raw.essays,...raw.laws].map(q=>q.id))));
const before=applyLegalEvents(oldRaw.questions,oldRaw.essays,history,oldRaw.laws);
assert.equal(hash(before),evidence.beforeMergedCanonicalSha256);
const after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const selected=new Map(event.patches.map(p=>[p.targetId,p]));
assert.equal(selected.size,6);assert.deepEqual([...selected.keys()],evidence.targets);
assert.equal(hash(evidence.beforeMergedSnapshots),evidence.beforeMergedSnapshotsSha256);
const snapshots=new Map(evidence.beforeMergedSnapshots.map(q=>[q.id,q]));
const omit=(q,fields)=>Object.fromEntries(Object.entries(q).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
let changedOptions=0,newlyVersionChecked=0,supplemented=0,newLinks=0;
for(const [i,q] of after.questions.entries()){
 const old=before.questions[i],patch=selected.get(q.id);
 assert.deepEqual(original(q),original(old),q.id+' original text, truth and all credit');
 if(!patch){assert.deepEqual(q,old,q.id+' unselected');continue;}
 const review=evidence.reviewResults.find(v=>v.targetId===q.id);
 assert.deepEqual(old,snapshots.get(q.id));assert.equal(hash(original(q)),review.originalInvariantSha256);
 assert.equal(old.verified,false);assert.equal(q.amendment.status,'review');assert.equal(q.amendment.effectiveStatus,'mixed');
 assert(needsLegalReview(q),q.id+' still excluded from automatic practice');
 assert.equal(q.amendment.checkedAt,'2026-12-08');assert(review.remainingGaps.every(s=>s.trim()));
 const indexes=q.options.map((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction?j:-1).filter(j=>j>=0);
 assert.deepEqual(indexes,review.updatedOptionIndexes);changedOptions+=indexes.length;
 if(review.changeKind==='version-acceptance-only'){
  newlyVersionChecked++;assert.equal(q.verified,true);assert.equal(indexes.length,0);assert(!patch.optionOverrides);
  assert.deepEqual(q.sources,old.sources);assert.match(q.currentAnswer,/105版本/);assert.match(q.currentAnswer,/仍列複查/);
 }else{
  supplemented++;assert.equal(q.verified,false);assert(indexes.length);assert.deepEqual(indexes,patch.optionOverrides.map(o=>o.index));
  assert.equal(review.supplementalSources.length,2);assert.deepEqual(q.sources,[...old.sources,...review.supplementalSources]);newLinks+=2;
  for(const source of review.supplementalSources)assert.equal(new URL(source.url).hostname,'se.cpu.edu.tw');
  for(const o of patch.optionOverrides)assert.equal(o.trueStatement,old.options[o.index].trueStatement);
 }
}
assert.equal(changedOptions,4);assert.equal(changedOptions,evidence.updatedOptions);
assert.equal(supplemented,3);assert.equal(supplemented,evidence.supplementedQuestions);
assert.equal(newlyVersionChecked,3);assert.equal(newlyVersionChecked,evidence.versionAcceptanceOnlyQuestions);assert.equal(newLinks,6);
assert.equal(evidence.newlyFullyCurrentVerifiedQuestions,0);assert.equal(evidence.removedFromReviewFilter,0);
assert.deepEqual(after.essays,before.essays);assert.deepEqual(after.laws,before.laws);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length};
assert.deepEqual(counts,evidence.counts);assert.deepEqual(counts,{questionsVerified:824,questionsNotVerified:86,essaysNotVerified:20,reviewFilter:90});
assert.equal(before.questions.filter(needsLegalReview).length,after.questions.filter(needsLegalReview).length);
const get=id=>after.questions.find(q=>q.id===id);
assert.match(get('duty115_25').options[0].explanation,/113.*BCDE/);assert.match(get('duty115_25').currentAnswer,/D其他指定.*未在該題出現/);
assert.match(get('duty111_21').options[3].explanation,/不能.*反推.*每月一次/);
assert.match(get('duty113_25').options[3].explanation,/支持D後半段/);assert.match(get('duty113_25').options[3].correction,/前半段.*仍限臺北/);
assert.match(get('duty110_22').amendment.note,/111\.10\.19/);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));
assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(evidence.learningDataWrites,0);
console.log(JSON.stringify({reviewedQuestions:6,supplementedQuestions:3,updatedOptions:4,versionAcceptanceOnlyQuestions:3,removedFromReviewFilter:0,newSupplementalLinks:6,preservedQuestionOriginals:910,preservedEssayOriginals:66,preservedLaws:33,preservedCuratedEvents:65,counts}));
