import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const e=read('../docs/legal-evidence-2026-12-17-muse-b1.json'),events=read('../lib/curated-updates.json');
const dir=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(dir).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,dir),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
assert.equal(hash(raw),e.rawCorpusCanonicalSha256);
const at=events.findIndex(x=>x.eventId===e.eventId);assert.equal(at,72);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];assert.equal(hash(history),e.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set(Object.values(raw).flat().map(x=>x.id))));
assert.deepEqual(event.patches.map(p=>p.targetId),['duty110_06','law113-inner-10','duty115_s01']);
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const snapshots=new Map(e.beforeMergedSnapshots.map(q=>[q.id,q]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
const omit=(x,fields)=>Object.fromEntries(Object.entries(x).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options','model']),...(q.options?{options:q.options.map(o=>omit(o,['index','explanation','correction']))}:{})});
let changedOptions=0,changedModels=0;
for(const kind of ['questions','essays','laws'])for(const [i,q] of after[kind].entries()){
 const old=before[kind][i];if(!snapshots.has(q.id)){assert.deepEqual(q,old);continue;}
 assert.equal(hash(old),hash(snapshots.get(q.id)));assert.deepEqual(original(q),original(old),q.id);
 assert.equal(q.verified,false);assert(needsLegalReview(q));assert.equal(q.amendment.checkedAt,'2026-12-17');
 if(q.options)changedOptions+=q.options.filter((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction).length;
 if(q.model&&hash(q.model)!==hash(old.model))changedModels++;
}
assert.equal(changedOptions,7);assert.equal(changedModels,1);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length,essaysVerified:after.essays.filter(q=>q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length};
assert.deepEqual(counts,{questionsVerified:826,questionsNotVerified:84,reviewFilter:87,essaysVerified:61,essaysNotVerified:5});
const credit=after.questions.find(q=>q.id==='law113-inner-19');assert.deepEqual(credit.acceptedAnswers,[1,2]);assert.deepEqual(credit,before.questions.find(q=>q.id===credit.id));
const paper=e.primaryRetrievals.filter(x=>/muse-law113-(official|research)/.test(x.key));assert.equal(paper.length,2);assert.equal(paper[0].sha256,paper[1].sha256);
assert.equal(e.currentStatuteExcerpts.length,4);assert.equal(e.essayResearch.dateFinding.officiallyRecordedAmendmentDate??e.essayResearch.sourceEvidence[0].officiallyRecordedAmendmentDate,'114.06.27');
assert(e.essayResearch.items.every(p=>p.verified===false&&p.amendment.status==='review'));
for(const source of e.caseEvidence){assert(source.headerExcerpt.includes(source.decisionNumber));assert(source.title.includes(source.decisionNumber));}
assert.equal(e.caseEvidence.find(x=>x.key==='cs-case186459').decisionNumber,'115公審決字第000120號');
assert.deepEqual(e.allowanceResearch.items,[]);assert.equal(e.learningDataWrites,0);
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));
console.log(JSON.stringify({batch:e.eventId,changedChoiceQuestions:2,changedChoiceOptions:changedOptions,changedEssayModels:changedModels,newlyVerified:0,counts,originalsAndOfficialCreditPreserved:true,publication:'awaiting-single-integration-window'}));
