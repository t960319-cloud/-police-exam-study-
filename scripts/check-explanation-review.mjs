import assert from 'node:assert/strict';
import {applyLegalEvents,validateLegalEvent} from '../lib/legal-updates.ts';
import {hasCompleteExplanation,hasCompletedExplanationReview,hasUnverifiedLegalSources,needsLegalReview,selectDailyQuestions,DEFAULT_QUESTION_PROGRESS} from '../lib/study-priorities.ts';

const checkedAt='2026-12-24';
const source={title:'當年官方試題',url:'https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?code=115060&t=A'};
const amendment={status:'review',checkedAt:'2026-11-09',note:'適用版本原件未齊',sources:[source],effectiveStatus:'unverified'};
const question={id:'q-note',topic:'powers',verified:false,answer:0,amendment,options:Array.from({length:4},(_,i)=>({text:'原選項'+i,explanation:'本項理由'+i,correction:i?'依原題修正':'無須修正',trueStatement:i===0}))};
const essay={id:'essay-note',verified:false,amendment,model:{intro:'前言',basis:'依據及來源限制',analysis:'依原配分分段論述',conclusion:'結語'}};
const review={status:'complete',checkedAt,note:'詳解已補；版本原文未齊，保留備註。'};
const event={eventId:'explanation-review-test',kind:'update',checkedAt,summary:'詳解完成，法源備註保留',sources:[source],createdAt:1,patches:[{targetId:question.id,explanationReview:review},{targetId:essay.id,explanationReview:review}]};
const targets=new Set([question.id,essay.id]);
assert(validateLegalEvent(event,targets));
const originals=structuredClone({question,essay});
const result=applyLegalEvents([question],[essay],[event]);
for(const [before,after]of [[question,result.questions[0]],[essay,result.essays[0]]]){
 const {explanationReview,...content}=after;
 assert.deepEqual(content,before);assert.deepEqual(explanationReview,review);
 assert.equal(after.verified,false);assert.deepEqual(after.amendment,amendment);
 assert(hasCompleteExplanation(after));assert(hasCompletedExplanationReview(after));
 assert(hasUnverifiedLegalSources(after));assert(!needsLegalReview(after));
}
assert.deepEqual({question,essay},originals);
assert(needsLegalReview(question));assert(needsLegalReview(essay));
assert(needsLegalReview({...result.questions[0],options:result.questions[0].options.map((o,i)=>i?o:{...o,explanation:' '})}));
assert(needsLegalReview({...result.essays[0],model:{...essay.model,basis:''}}));
assert(needsLegalReview({...result.questions[0],verified:true,amendment:{status:'none',effectiveStatus:'in-force'},explanationReview:{...review,status:'needs-work'}}));
assert(needsLegalReview({verified:false,amendment,explanationReview:review}));
for(const value of [null,[],{...review,status:'verified'},{...review,checkedAt:'2026-12-23'},{...review,note:''}]){
 const bad=structuredClone(event);bad.patches[0].explanationReview=value;assert(!validateLegalEvent(bad,targets));
}
for(const field of ['verified','currentAnswer','optionOverrides','model','lawContent','takeaway']){
 const bad=structuredClone(event);bad.patches[0][field]=field==='verified'?true:'not allowed without an amendment';assert(!validateLegalEvent(bad,targets));
}
const bare=structuredClone(event);bare.patches=[{targetId:question.id}];assert(!validateLegalEvent(bare,targets));
const records={['q:'+question.id]:{value:{...DEFAULT_QUESTION_PROGRESS,status:'verify',note:'使用者保留的個人疑問'},updatedAt:1}};
const saved=structuredClone(records);
assert.equal(selectDailyQuestions(result.questions,{},[],'2026-12-24').length,1);
assert.equal(selectDailyQuestions(result.questions,records,[],'2026-12-24').length,0);
assert.deepEqual(records,saved);
console.log('Explanation-only completion preserves source verification and content; incomplete/reopened items stay pending, personal records stay unchanged.');
