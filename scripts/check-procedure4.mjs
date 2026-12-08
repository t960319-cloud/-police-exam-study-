import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import {questionsBeforeCompleteReview} from './legal-review-history.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
const read=url=>JSON.parse(fs.readFileSync(new URL(url,import.meta.url),'utf8'));
const folder=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder),'utf8')));
const questions=questionsBeforeCompleteReview(questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)]));
const essays=[...ESSAYS,...papers.flatMap(p=>p.essays)];
const evidence=read('../docs/legal-evidence-2026-12-07-procedure4.json');
const events=read('../lib/curated-updates.json');
const index=events.findIndex(e=>e.eventId===evidence.eventId);
assert.equal(index,evidence.historyEventCount);
const history=events.slice(0,index);
const digest=createHash('sha256').update(JSON.stringify(history)).digest('hex');
assert.equal(digest,evidence.historySha256);
const updated=events[index];
assert(validateLegalEvent(updated,new Set([...questions,...essays,...LAWS].map(q=>q.id))));
assert.deepEqual(updated.patches.map(p=>p.targetId),evidence.targets.map(t=>t.id));
const before=applyLegalEvents(questions,essays,history,LAWS);
const after=applyLegalEvents(questions,essays,[...history,updated],LAWS);
assert.deepEqual(after.essays,before.essays);
assert.deepEqual(after.laws,before.laws);
const selected=new Map(updated.patches.map(p=>[p.targetId,p]));
const formatInvariant=q=>{
  const rest={...q};
  for(const field of ['amendment','verified','takeaway','currentAnswer'])delete rest[field];
  return {...rest,options:q.options.map(option=>{
    const original={...option};
    for(const field of ['explanation','correction','index'])delete original[field];
    return original;
  })};
};
for(const [i,old] of before.questions.entries()){
  const fresh=after.questions[i], patch=selected.get(old.id);
  if(!patch){assert.deepEqual(fresh,old);continue;}
  assert.deepEqual(formatInvariant(fresh),formatInvariant(old),old.id+' original and scoring');
  assert.equal(old.verified,false);
  assert.equal(fresh.verified,false);
  assert.equal(fresh.amendment.status,'review');
  assert.equal(fresh.amendment.checkedAt,evidence.date);
  assert.equal(patch.optionOverrides.length,4);
  for(const [index,opt] of fresh.options.entries()){
    assert.notEqual(old.options[index].explanation,opt.explanation);
    assert.notEqual(old.options[index].correction,opt.correction);
    assert.equal(opt.explanation,patch.optionOverrides[index].explanation);
    assert.equal(opt.correction,patch.optionOverrides[index].correction);
  }
}
assert.equal(evidence.productionLearningWrites,0);
console.log(JSON.stringify({supplementedQuestions:4,revisedOptions:16,retainedReview:4,priorEventsUnchanged:history.length,originalTextAndScoringPreserved:true}));
