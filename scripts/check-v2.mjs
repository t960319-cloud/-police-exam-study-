import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const evidence=read('../docs/legal-review-2026-12-18-v2-apply.json');
const events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
assert.equal(hash(raw),evidence.rawCorpusCanonicalSha256);
const at=events.findIndex(e=>e.eventId===evidence.eventId);
assert.equal(at,77);assert.equal(at,evidence.historyEventCount);
const history=events.slice(0,at),event=events[at];
assert.equal(hash(history),evidence.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set(Object.values(raw).flat().map(x=>x.id))));
assert.deepEqual(event.patches.map(p=>p.targetId),evidence.targets);
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws);
const after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
assert.equal(hash(before.questions.filter(q=>evidence.targets.includes(q.id))),evidence.beforeMergedSnapshotsSha256);
assert.equal(hash(evidence.beforeMergedSnapshots),evidence.beforeMergedSnapshotsSha256);
const omit=(o,keys)=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));
let changed=0;
for(const kind of ['questions','essays','laws'])for(const [i,item] of after[kind].entries()){
 const old=before[kind][i];
 if(!evidence.targets.includes(item.id)){assert.deepEqual(item,old,item.id);continue;}
 assert.deepEqual(omit(item,['amendment','options','currentAnswer']),omit(old,['amendment','options','currentAnswer']));
 assert(!item.verified&&needsLegalReview(item));
 const actual=[];
 item.options.forEach((o,j)=>{
  assert.deepEqual(omit(o,['explanation','correction']),omit(old.options[j],['explanation','correction']));
  if(o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction){changed++;actual.push(j);}
 });
 assert.deepEqual(actual,evidence.changedOptions[item.id]);
}
assert.equal(changed,1);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length,essaysVerified:after.essays.filter(q=>q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length};
assert.deepEqual(counts,evidence.countsAfter);
assert.deepEqual(counts,{questionsVerified:826,questionsNotVerified:84,reviewFilter:86,essaysVerified:62,essaysNotVerified:4});
assert.equal(evidence.newlyClearedQuestions,0);assert.equal(evidence.learningDataWrites,0);
assert.equal(evidence.newQuestionSourceRequests,0);
for(const source of evidence.sourceEvidence)assert.equal(createHash('sha256').update(fs.readFileSync(new URL('../'+source.repoOriginalPath,import.meta.url))).digest('hex'),source.sha256);
console.log(JSON.stringify({batch:evidence.eventId,changedQuestions:1,changedOptions:changed,counts,originalsAndOfficialCreditPreserved:true,otherItemsUnchanged:1008,newSourceRequests:0}));
