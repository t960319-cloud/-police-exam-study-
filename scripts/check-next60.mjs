import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import {questionsBeforeCompleteReview} from './legal-review-history.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';

const read=path=>JSON.parse(fs.readFileSync(new URL(path,import.meta.url),'utf8'));
const finishEvidence=read('../docs/legal-evidence-2026-12-06-finish50.json');
const finishPrevious=new Map(finishEvidence.previousQuestionSnapshots.map(q=>[q.id,q]));
// Preserve the actual earlier source snapshot for historical cohort assertions.
const essayEvidence=read('../docs/legal-evidence-2026-12-02-essay5.json');
const previousEssays=new Map(essayEvidence.previousEssaySnapshots.map(e=>[e.id,e]));
const evidence=read('../docs/legal-evidence-2026-11-29-next60.json');
const earlier=read('../docs/legal-evidence-2026-11-26-verify60.json');
// This audit replays the corpus at the close of its documented batch.
const events=read('../lib/curated-updates.json').filter(e=>e.checkedAt<='2026-12-06'&&!essayEvidence.eventIds.includes(e.eventId)&&!finishEvidence.eventIds.includes(e.eventId));
const folder=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder),'utf8')));
const raw={questions:questionsBeforeCompleteReview(questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)])).map(q=>finishPrevious.get(q.id)??q),essays:[...ESSAYS,...papers.flatMap(p=>p.essays)].map(e=>previousEssays.get(e.id)??e),laws:LAWS};
const canonical=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=value=>createHash('sha256').update(canonical(value)).digest('hex');
const omit=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([key])=>!keys.includes(key)));
function originalHash(q){
 const data=omit(q,['verified','analysisMode','currentAnswer','takeaway','amendment','sources','options']);
 data.options=q.options.map(o=>omit(o,['explanation','correction','index']));
 return hash(data);
}
const added=events.filter(e=>evidence.eventIds.includes(e.eventId));
assert.equal(events.length,56);assert.equal(added.length,2);
assert.deepEqual(added.map(e=>e.eventId),['a','b'].map(s=>'legal-review-20261129-next60-'+s));
assert.deepEqual(added.map(e=>e.patches.length),[30,30]);
assert.equal(hash(events.slice(0,54)),evidence.preservedCuratedCanonicalSha256);
assert.equal(evidence.preservedCuratedEvents,54);assert.equal(evidence.preservedProductionEvents,57);
const patches=added.flatMap(e=>e.patches),ids=new Set(patches.map(p=>p.targetId));
assert.equal(patches.length,60);assert.equal(ids.size,60);
assert.equal(patches.reduce((n,p)=>n+(p.optionOverrides?.length??0),0),240);
assert(patches.every(p=>p.optionOverrides?.length===4&&!p.model));
assert([...ids].every(id=>!earlier.targets.includes(id)),'new sixty must not repeat the previous batch');
const allIds=new Set([...raw.questions,...raw.essays,...raw.laws].map(q=>q.id));
assert(added.every(e=>validateLegalEvent(e,allIds)));
assert(validateLegalEvent({...added[0],patches:patches.slice(0,40)},allIds));
assert.equal(validateLegalEvent({...added[0],patches:patches.slice(0,41)},allIds),false);
assert.equal(validateLegalEvent({...added[0],sources:Array(31).fill(added[0].sources[0])},allIds),false);
assert.equal(validateLegalEvent({...added[0],sources:[{title:'Technical reference',url:'https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf'}]},allIds),false);
assert.deepEqual(evidence.targets.toSorted(),[...ids].sort());assert.equal(evidence.reviewResults.length,60);
const snapshots=evidence.previousQuestionSnapshots,byBefore=new Map(snapshots.map(q=>[q.id,q]));
assert.equal(hash(snapshots),evidence.previousQuestionSnapshotsSha256);
assert.equal(byBefore.size,60);assert.deepEqual([...byBefore.keys()].sort(),[...ids].sort());
const baseline=applyLegalEvents(raw.questions.map(q=>byBefore.get(q.id)??q),raw.essays,events.slice(0,54),raw.laws);
assert.equal(baseline.questions.filter(q=>!q.verified).length,137);
assert.equal(baseline.essays.filter(e=>!e.verified).length,25);
assert.equal(baseline.questions.filter(needsLegalReview).length,138);
const result=applyLegalEvents(raw.questions,raw.essays,events,raw.laws);
for(const audit of evidence.reviewResults){
 const q=result.questions.find(q=>q.id===audit.targetId),p=patches.find(p=>p.targetId===audit.targetId),before=byBefore.get(audit.targetId);
 assert(q&&p&&before,audit.targetId);assert.equal(baseline.questions.find(item=>item.id===audit.targetId).verified,false);
 assert.equal(originalHash(q),audit.originalInvariantHash,audit.targetId+': original wording and grading');
 assert.equal(originalHash(before),audit.originalInvariantHash,audit.targetId+': original snapshot');
 assert.equal(q.verified,audit.verified);assert.equal(p.verified,audit.verified);assert.equal(audit.beforeVerified,false);
 assert.equal(q.amendment.checkedAt,'2026-11-29');assert.equal(q.amendment.status,audit.amendmentStatus);
 assert(audit.newContribution.trim());assert.notEqual(q.analysisMode,'answer-key');
 if(q.verified){assert(['none','changed'].includes(q.amendment.status));assert.notEqual(q.amendment.effectiveStatus,'unverified');assert(audit.closedGap.trim());}
 else{assert(['review','changed'].includes(q.amendment.status));assert(audit.remainingGap.trim());}
 for(const [index,o]of q.options.entries()){
  assert(o.explanation.trim().length>=12&&o.correction.trim().length>=12);
  assert.equal(o.explanation,p.optionOverrides[index].explanation);assert.equal(o.correction,p.optionOverrides[index].correction);assert.equal(o.trueStatement,p.optionOverrides[index].trueStatement);
 }
 assert(q.options.some((o,i)=>o.explanation!==before.options[i].explanation||o.correction!==before.options[i].correction),'date-only edits are not new supplements');
 assert.equal(q.currentAnswer,p.currentAnswer);assert.equal(q.takeaway,p.takeaway);
}
const cleared=patches.filter(p=>p.verified).length;
assert.equal(evidence.supplementedQuestions,60);assert.equal(evidence.verifiedQuestions,cleared);assert.equal(evidence.retainedReviewInBatch,60-cleared);assert.equal(evidence.verifiedEssays,0);
assert.deepEqual(evidence.essayTargets,[]);
const counts={questionsNotVerified:result.questions.filter(q=>!q.verified).length,essaysNotVerified:result.essays.filter(e=>!e.verified).length,reviewFilter:result.questions.filter(needsLegalReview).length};
assert.deepEqual(counts,evidence.counts);assert.deepEqual(counts,{questionsNotVerified:137-cleared,essaysNotVerified:25,reviewFilter:138-cleared});
assert.equal(result.questions.length,910);assert.equal(result.essays.length,66);assert.equal(result.laws.length,33);
assert.equal(result.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(evidence.learningDataWrites,0);
assert.equal(evidence.currentLawRevisionChecks.length,8);
for(const id of ['scene110-17','duty113_04','law114-inner-16'])if(ids.has(id)){
 const q=result.questions.find(q=>q.id===id);assert.equal(q.amendment.effectiveStatus,'mixed');
 assert(/115\.12\.31|2026-12-31/.test(q.amendment.note));
}
console.log(JSON.stringify({supplementedQuestions:60,reviewedOptions:240,verifiedQuestions:cleared,retainedReview:60-cleared,unchangedEssays:66,unchangedHistoricalEvents:54,counts,originalTextAndScoringPreserved:true}));
