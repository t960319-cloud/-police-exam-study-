import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {QUESTIONS,ESSAYS,LAWS} from '../lib/study-data.ts';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {needsLegalReview} from '../lib/study-priorities.ts';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const e=read('../docs/legal-evidence-2026-12-09-recheck90.json'),events=read('../lib/curated-updates.json');
const folder=new URL('../lib/past-papers/',import.meta.url),papers=fs.readdirSync(folder).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,folder),'utf8')));
const raw={questions:[...QUESTIONS,...papers.flatMap(p=>p.questions)],essays:[...ESSAYS,...papers.flatMap(p=>p.essays)],laws:LAWS};
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
assert.equal(hash(raw),e.rawCorpusCanonicalSha256,'all static source objects unchanged');
const at=events.findIndex(v=>v.eventId===e.eventId);assert.equal(at,66);assert.equal(at,e.historyEventCount);
const history=events.slice(0,at),event=events[at];assert.equal(hash(history),e.historyCanonicalSha256);
assert(validateLegalEvent(event,new Set([...raw.questions,...raw.essays,...raw.laws].map(v=>v.id))));
const before=applyLegalEvents(raw.questions,raw.essays,history,raw.laws),after=applyLegalEvents(raw.questions,raw.essays,[...history,event],raw.laws);
const selected=new Map(event.patches.map(p=>[p.targetId,p]));assert.equal(selected.size,10);assert.deepEqual([...selected.keys()],e.targets);
const snaps=new Map(e.beforeMergedSnapshots.map(q=>[q.id,q]));assert.equal(hash(e.beforeMergedSnapshots),e.beforeMergedSnapshotsSha256);
const omit=(q,fields)=>Object.fromEntries(Object.entries(q).filter(([k])=>!fields.includes(k)));
const original=q=>({...omit(q,['verified','amendment','currentAnswer','takeaway','sources','options']),options:q.options.map(o=>omit(o,['index','explanation','correction']))});
let changes=0,supplemented=0,scopeOnly=0;const cleared=[];
for(const [i,q] of after.questions.entries()){
 const old=before.questions[i],patch=selected.get(q.id);
 assert.equal(q.verified,old.verified,q.id+' boolean unchanged');
 if(!patch){assert.deepEqual(q,old,q.id+' unselected content');continue;}
 const review=e.reviewResults.find(r=>r.targetId===q.id);assert(review);assert.deepEqual(old,snaps.get(q.id));
 assert.deepEqual(original(q),original(old));assert.equal(hash(original(q)),review.originalInvariantSha256);assert.deepEqual(q.sources,old.sources);
 assert.equal(q.amendment.checkedAt,'2026-12-09');assert(review.acceptedScope.trim()&&review.remainingGap.trim());
 const indexes=q.options.map((o,j)=>o.explanation!==old.options[j].explanation||o.correction!==old.options[j].correction?j:-1).filter(j=>j>=0);
 assert.deepEqual(indexes,review.updatedOptionIndexes);changes+=indexes.length;
 if(review.changeKind==='scope-note-correction'){
  scopeOnly++;assert.equal(indexes.length,0);assert(!patch.optionOverrides);assert.deepEqual(q.options,old.options);assert.equal(q.currentAnswer,old.currentAnswer);assert.equal(q.verified,false);assert.equal(q.amendment.status,'review');
 }else{
  supplemented++;assert(indexes.length);assert.deepEqual(indexes,patch.optionOverrides.map(o=>o.index));
  for(const o of patch.optionOverrides)assert.equal(o.trueStatement,old.options[o.index].trueStatement);
 }
 if(needsLegalReview(old)&&!needsLegalReview(q))cleared.push(q.id);
 if(q.id==='q38'){assert.equal(q.verified,true);assert.equal(q.amendment.status,'changed');assert.equal(q.amendment.effectiveStatus,'mixed');}
 else assert(needsLegalReview(q),q.id+' outstanding version retained');
}
assert.equal(changes,11);assert.equal(changes,e.updatedOptions);assert.equal(supplemented,8);assert.equal(scopeOnly,2);
assert.deepEqual(cleared,['q38']);assert.deepEqual(cleared,e.clearedReviewIds);assert.equal(e.newlyVerifiedBooleanQuestions,0);assert.equal(e.coreQuestionsCleared,1);
assert.deepEqual(e.scopeNoteOnlyTargets,['investigation114_07','investigation115_42']);
assert.equal(e.reviewInventory.length,90);assert.equal(new Set(e.reviewInventory.map(r=>r.targetId)).size,90);
assert.deepEqual(e.reviewInventory.map(r=>r.targetId).sort(),before.questions.filter(needsLegalReview).map(q=>q.id).sort());
assert.equal(e.unchangedReviews.length,80);assert.equal(e.noNewOptionSupplement,82);assert.equal(e.completeCurrentSopVersionsObtained,0);
assert.equal(new Set([...e.targets,...e.unchangedReviews.map(q=>q.targetId)]).size,90);
assert.deepEqual(after.essays,before.essays);assert.deepEqual(after.laws,before.laws);
const counts={questionsVerified:after.questions.filter(q=>q.verified).length,questionsNotVerified:after.questions.filter(q=>!q.verified).length,essaysNotVerified:after.essays.filter(q=>!q.verified).length,reviewFilter:after.questions.filter(needsLegalReview).length};
assert.deepEqual(counts,e.counts);assert.deepEqual(counts,{questionsVerified:824,questionsNotVerified:86,essaysNotVerified:20,reviewFilter:89});
const get=id=>after.questions.find(q=>q.id===id);
for(const id of ['duty110_20','duty110_22','duty112_10']){assert.equal(get(id).verified,true);assert.equal(get(id).amendment.status,'review');assert(needsLegalReview(get(id)));}
assert.match(get('q38').options[0].explanation,/非侵入採尿/);assert.match(get('q38').options[1].explanation,/另有但書/);assert.match(get('q38').options[2].explanation,/158條之4/);assert.match(get('q38').options[2].correction,/權衡/);
assert.match(get('q38').currentAnswer,/115\.12\.31/);assert.match(get('q38').currentAnswer,/尚不能提前援用/);
assert.match(get('duty113_25').options[2].explanation,/基層及聯合/);assert.match(get('duty114_07').options[2].correction,/B、C均給分/);
assert.match(get('law114-inner-19').amendment.note,/不能作114/);assert.match(get('investigation114_09').options[2].correction,/不能拿它改判C/);
assert.match(get('investigation114_07').amendment.note,/未問.*額外前提/);assert.match(get('investigation115_42').amendment.note,/未問專項.*額外門檻/);
assert.equal(e.rootCoreIndependentReview.verdict,'sufficient-for-core-release-from-review');
assert(after.questions.every(q=>q.options.length===4&&q.options.every(o=>o.explanation.trim()&&o.correction.trim())));assert.equal(after.questions.filter(q=>q.analysisMode==='answer-key').length,0);assert.equal(e.learningDataWrites,0);
for(const m of e.researchManifests)assert.equal(hash(e.researchReports[m.group]),m.canonicalSha256);
console.log(JSON.stringify({reviewedQuestions:90,supplementedQuestions:8,updatedOptions:11,scopeNoteOnlyQuestions:2,unchangedAfterReview:80,coreReviewCleared:cleared,newlyVerifiedBoolean:0,preservedOriginalsAndAllOfficialCredit:true,preservedCuratedEvents:66,counts}));
