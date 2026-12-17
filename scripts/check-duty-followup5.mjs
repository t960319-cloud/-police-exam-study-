import {questionsBeforeFinishUpload} from './legal-review-finishupload-history.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';

const read=url=>JSON.parse(fs.readFileSync(new URL(url,import.meta.url)));
const evidence=read('../docs/legal-evidence-2026-12-07-duty-followup5.json');
const events=read('../lib/curated-updates.json');
const at=events.findIndex(e=>e.eventId===evidence.eventId);
assert.equal(at,evidence.preservedCuratedEvents);
const previous=events.slice(0,at), event=events[at];
assert.equal(createHash('sha256').update(JSON.stringify(previous)).digest('hex'),evidence.preservedCuratedSha256);
const folder=new URL('../lib/past-papers/',import.meta.url);
const papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder))));
const questions=questionsBeforeFinishUpload([...QUESTIONS,...papers.flatMap(p=>p.questions)]), essays=[...ESSAYS,...papers.flatMap(p=>p.essays)];
const ids=new Set([...questions,...essays,...LAWS].map(x=>x.id));
assert(validateLegalEvent(event,ids));
const before=applyLegalEvents(questions,essays,previous,LAWS);
const after=applyLegalEvents(questions,essays,[...previous,event],LAWS);
const omit=(value,excluded)=>Object.fromEntries(Object.entries(value).filter(([key])=>!excluded.includes(key)));
const invariant=q=>({...omit(q,['amendment','currentAnswer','takeaway','options']),options:q.options.map(o=>omit(o,['explanation','correction','index']))});
const old=new Map(before.questions.map(q=>[q.id,q]));
const selected=new Set(event.patches.map(p=>p.targetId));
assert.deepEqual([...selected].sort(),Object.keys(evidence.targets).sort());
assert.equal(selected.size,evidence.counts.updatedQuestions);
let revised=0;
for(const q of after.questions){
 const prev=old.get(q.id);
 if(!selected.has(q.id)){assert.deepEqual(q,prev,q.id);continue;}
 assert.deepEqual(invariant(q),invariant(prev),q.id+' original text and scoring');
 assert.equal(q.verified,false);assert.equal(q.amendment.status,'review');
 assert.equal(q.options.length,4);
 const changed=q.options.map((o,i)=>o.explanation!==prev.options[i].explanation||o.correction!==prev.options[i].correction?i:-1).filter(i=>i>=0);
 assert.deepEqual(changed,evidence.targets[q.id].updatedOptionIndexes,q.id);
 revised+=changed.length;
}
assert.equal(revised,evidence.counts.updatedOptions);
assert.deepEqual(after.essays,before.essays);
assert.deepEqual(after.laws,before.laws);
assert.equal(after.questions.filter(q=>!q.verified).length,evidence.counts.questionsNotVerified);
assert.equal(after.essays.filter(q=>!q.verified).length,evidence.counts.essaysNotVerified);
console.log(JSON.stringify(evidence.counts));
