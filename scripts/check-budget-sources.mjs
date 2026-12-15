import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';

const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const e=read('../docs/legal-evidence-2026-12-15-budget-sources.json');
const events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
assert.equal(hash(raw),e.rawCorpusCanonicalSha256);
const at=events.findIndex(x=>x.eventId===e.eventId);
assert.equal(at,71);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];
assert.equal(hash(history),e.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set(Object.values(raw).flat().map(q=>q.id))));
assert.deepEqual(event.patches.map(p=>p.targetId),['law113-inner-20']);
assert.deepEqual(event.patches[0].optionOverrides.map(p=>p.index),[0,2]);
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws);
const after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const old=before.questions.find(q=>q.id==='law113-inner-20');
const current=after.questions.find(q=>q.id===old.id);
assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
assert.deepEqual(e.beforeMergedSnapshots,[old]);
const omit=(v,fields)=>Object.fromEntries(Object.entries(v).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
assert.deepEqual(original(current),original(old));
assert.equal(current.verified,false);assert(needsLegalReview(current));
assert.equal(current.amendment.checkedAt,'2026-12-15');
const changed=current.options.flatMap((o,i)=>o.explanation!==old.options[i].explanation||o.correction!==old.options[i].correction?[i]:[]);
assert.deepEqual(changed,[0,2]);
for(const kind of ['questions','essays','laws'])for(const [i,q] of after[kind].entries())if(q.id!==old.id)assert.deepEqual(q,before[kind][i]);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length,essaysVerified:after.essays.filter(q=>q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,essayReviewFilter:after.essays.filter(needsLegalReview).length};
assert.deepEqual(counts,e.counts);
assert.deepEqual(counts,{questionsVerified:826,questionsNotVerified:84,reviewFilter:87,essaysVerified:61,essaysNotVerified:5,essayReviewFilter:5});
assert.equal(new Set(e.reviewInventory.map(x=>x.targetId)).size,20);
assert.equal(e.statistics.updatedOptions,2);assert.equal(e.statistics.newlyVerifiedChoices,0);assert.equal(e.statistics.newlyVerifiedEssays,0);
assert.equal(e.statistics.preservedProductionEvents,74);
assert.equal(e.acceptedNewPrimaryDocumentCount,5);assert.equal(e.revalidatedExistingMotherLawCount,2);
assert.equal(e.acceptedVerbatimExcerptCount,19);
const excerpt=fs.readFileSync(new URL('../'+e.sourceExcerptsFile,import.meta.url));
assert.equal(createHash('sha256').update(excerpt).digest('hex'),e.sourceExcerptsSha256);
for(const manifest of e.researchManifests)assert.equal(hash(e.researchReports[manifest.group]),manifest.canonicalSha256);
for(const source of e.researchReports.lawproof.sourceEvidence){
 assert.equal(source.status,200);assert.equal(source.sha256.length,64);
 for(const ex of source.excerpts){
  assert(excerpt.toString().includes(ex.text));
  assert.equal(createHash('sha256').update(ex.text).digest('hex'),ex.excerptSha256);
 }
}
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));
assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);
assert.equal(e.learningDataWrites,0);
console.log(JSON.stringify({targetedRetrievalQuestions:20,changedQuestions:1,changedOptions:2,newlyVerified:0,counts,originalsAndOfficialCreditPreserved:true}));
