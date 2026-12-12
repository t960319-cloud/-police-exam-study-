import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const e=read('../docs/legal-evidence-2026-12-12-review109.json'),events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url),papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(raw),e.rawCorpusCanonicalSha256);
const at=events.findIndex(x=>x.eventId===e.eventIds[0]);assert.equal(at,69);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];assert.equal(hash(history),e.historyCanonicalSha256);assert(validateLegalEvent(event,new Set(Object.values(raw).flat().map(x=>x.id))));assert.equal(event.patches.length,28);
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws),selected=new Map(event.patches.map(x=>[x.targetId,x]));
const omit=(v,fields)=>Object.fromEntries(Object.entries(v).filter(([k])=>!fields.includes(k))),original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options','model']),...(q.options?{options:q.options.map(o=>omit(o,['index','explanation','correction']))}:{})});
const snapshots=new Map(e.beforeMergedSnapshots.map(x=>[x.id,x]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);assert.equal(snapshots.size,28);
let options=0,models=0;const newly={questions:[],essays:[]};
for(const kind of ['questions','essays','laws'])for(const [i,q] of after[kind].entries()){
 const old=before[kind][i],patch=selected.get(q.id);if(!patch){assert.deepEqual(q,old);continue;}
 assert.deepEqual(old,snapshots.get(q.id));assert.deepEqual(original(q),original(old),q.id);assert.equal(q.amendment.checkedAt,'2026-12-11');
 if(kind==='questions')options+=q.options.filter((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction).length;
 if(kind==='essays'&&hash(q.model)!==hash(old.model))models++;
 if(!old.verified&&q.verified){newly[kind].push(q.id);assert(!needsLegalReview(q));}
}
assert.equal(options,18);assert.equal(models,20);assert.deepEqual(newly.questions,e.statistics.newlyVerifiedChoiceIds);assert.deepEqual(newly.essays,e.statistics.newlyVerifiedEssayIds);assert.equal(newly.questions.length,2);assert.equal(newly.essays.length,15);
const expectedIds=new Set([...before.questions.filter(needsLegalReview),...before.essays.filter(x=>!x.verified)].map(x=>x.id));assert.equal(expectedIds.size,109);assert.deepEqual(new Set(e.reviewInventory.map(x=>x.targetId)),expectedIds);assert.equal(e.reviewInventory.length,109);assert(e.reviewInventory.filter(x=>x.afterNeedsReview).every(x=>x.remainingGap.trim()));
const counts={questionsVerified:after.questions.filter(x=>x.verified).length,questionsNotVerified:after.questions.filter(x=>!x.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length,essaysVerified:after.essays.filter(x=>x.verified).length,essaysNotVerified:after.essays.filter(x=>!x.verified).length,essayReviewFilter:after.essays.filter(needsLegalReview).length};assert.deepEqual(counts,e.counts);assert.deepEqual(counts,{questionsVerified:826,questionsNotVerified:84,reviewFilter:87,essaysVerified:61,essaysNotVerified:5,essayReviewFilter:5});
const get=id=>[...after.questions,...after.essays].find(x=>x.id===id);
for(const id of ['duty110_s01','duty112_s02','duty115_s01','law113-outer-e1','scene113-e3'])assert(needsLegalReview(get(id)));
for(const id of ['duty110_20','duty110_22','duty112_10'])assert(get(id).verified&&needsLegalReview(get(id)));
for(const id of ['s05','scene115-e2'])assert.match(get(id).model.analysis,/長途.*公用交通/);
assert.match(get('law113-outer-e1').model.analysis,/第10條之1第2項/);assert.match(get('law113-outer-e1').amendment.note,/第12條已刪/);
for(const term of ['散在普及','分權授權','活用適用','彈性效能','迅速機動','顯見表徵'])assert(get('duty113_s01').model.analysis.includes(term));
assert.match(get('scene112-e1').model.analysis,/二處以上/);assert.match(get('scene114-03').options[2].correction,/並非任何詐欺/);
assert.deepEqual(get('q38'),before.questions.find(x=>x.id==='q38'));assert.match(get('q38').amendment.note,/交通事故血液檢體採樣/);
for(const manifest of e.researchManifests)assert.equal(hash(e.researchReports[manifest.group]),manifest.canonicalSha256);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(e.learningDataWrites,0);
console.log(JSON.stringify({reviewed:109,changedOptions:options,updatedEssayModels:models,newlyVerifiedChoices:2,newlyVerifiedEssays:15,counts,originalsAndOfficialCreditPreserved:true}));
