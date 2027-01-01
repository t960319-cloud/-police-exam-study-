import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { createServer } from 'node:net';
import { request } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLegalEvents } from '../lib/legal-updates.ts';
import { ESSAYS as BASE_ESSAYS } from '../lib/study-data.ts';
import { hasCompletedExplanationReview, needsLegalReview } from '../lib/study-priorities.ts';

const project=fileURLToPath(new URL('../',import.meta.url));
const paperFiles=(await readdir(path.join(project,'lib/past-papers'))).filter(n=>/^(duty|scenario|law|investigation)-.*\.json$/.test(n));
const ALL_ESSAYS=[...BASE_ESSAYS,...(await Promise.all(paperFiles.map(async n=>JSON.parse(await readFile(path.join(project,'lib/past-papers',n),'utf8'))))).flatMap(p=>p.essays)];
const {chromium}=await import(process.env.STUDY_BROWSER_MODULE||'playwright-core');
await mkdir(path.join(project,'.sites-runtime'),{recursive:true});
const temp=await mkdtemp(path.join(project,'.sites-runtime/browser-check-'));
const state=path.join(temp,'state');
const environment={...process.env,STUDY_TEST_STATE:state,SITES_RUNTIME_ROOT:path.join(temp,'runtime')};
const config=path.join(temp,'d1.json');
await writeFile(config,JSON.stringify({name:'police-study-browser-test',compatibility_date:'2026-05-15',d1_databases:[{binding:'DB',database_name:'site-creator-d1',database_id:'00000000-0000-4000-8000-000000000000',migrations_dir:path.join(project,'drizzle')}]}));
const migration=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB','--local','--config',config,'--persist-to',state],{cwd:project,env:environment,encoding:'utf8'});
if(migration.status!==0||migration.error)throw Error([migration.error?.message,migration.signal,migration.stdout,migration.stderr].filter(Boolean).join('\n'));
async function port(){const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const number=server.address().port;await new Promise(r=>server.close(r));return number;}
const number=await port();const root=`http://127.0.0.1:${number}`;
const log=createWriteStream(path.join(temp,'server.log'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(number),'--strictPort'],{cwd:project,env:environment,detached:true,stdio:['ignore','pipe','pipe']});server.stdout.pipe(log);server.stderr.pipe(log);
async function ready(url,child){for(let i=0;i<480;i++){if(child.exitCode!==null)throw Error(`Server exited ${child.exitCode}`);try{const r=await fetch(url);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,250));}throw Error('Server readiness timed out');}
// Check the sign-in guard before payload parsing, with a fresh local connection.
function productionRequest(url,method='GET'){
 return new Promise((resolve,reject)=>{
  const req=request(url,{method,agent:false,signal:AbortSignal.timeout(10000)},res=>{
   let raw='';res.setEncoding('utf8');res.on('data',chunk=>{raw+=chunk;});
   res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,raw}));
  });
  req.on('error',error=>reject(new Error(`Local ${method} ${url}`,{cause:error})));req.end();
 });
}
let browser;let production;let succeeded=false;
try{
 await ready(root+'/api/session',server);
 // Warm both server routes before the browser's 15-second sync timeout starts.
 // Cold Vite compilation can take longer and an aborted first record request
 // leaves the local worker runner disconnected for the rest of the suite.
 const warmRecords=await fetch(root+'/api/records',{headers:{'X-Study-User':'local-preview'},signal:AbortSignal.timeout(180000)});
 assert.equal(warmRecords.status,200,'Local records route must be ready before browser startup');
 const warmLegal=await fetch(root+'/api/legal-updates',{signal:AbortSignal.timeout(180000)});
 assert.equal(warmLegal.status,200,'Local legal-updates route must be ready before browser startup');
 browser=await chromium.launch({...(process.env.STUDY_CHROMIUM_PATH?{executablePath:process.env.STUDY_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true});const page=await context.newPage();page.setDefaultNavigationTimeout(180000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const queueEmpty=(page)=>page.waitForFunction(()=>{
  const queue=JSON.parse(localStorage.getItem('police-study-pending-v2:user:local-preview')||'{}');
  return Object.keys(queue).length===0&&document.querySelector('.sync-status')?.textContent==='已同步';
 },{},{timeout:60000});
 const headers={'X-Study-User':'local-preview'};
 const records=async()=>{const r=await context.request.get(root+'/api/records',{headers});assert.equal(r.status(),200);return(await r.json()).records;};
 const contentHistory=async()=>{
  const events=[],seen=new Set();let cursor=null,latestCheck=null,pages=0;
  do{const response=await context.request.get(root+'/api/legal-updates'+(cursor?'?cursor='+encodeURIComponent(cursor):''));assert.equal(response.status(),200);const data=await response.json();events.push(...data.events);latestCheck=data.latestCheck;cursor=data.nextCursor;if(cursor){assert(!seen.has(cursor));seen.add(cursor);}pages++;}while(cursor);
  assert(pages>=2);return {events,latestCheck};
 };
 const navigate=async name=>{
  const target=page.locator('nav[aria-label="主要導覽"]').getByRole('button',{name,exact:true});
  if(!await target.isVisible())await page.getByRole('button',{name:'開啟導覽選單',exact:true}).click();
  await target.click();
 };
 await page.goto(root,{waitUntil:'networkidle',timeout:180000});
 await queueEmpty(page);
 await page.getByRole('button',{name:'全部題庫',exact:true}).click();await page.locator('.question-row-main').first().click();
 let dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'收藏這題',exact:true}).click();await dialog.locator('.answer-option').nth(0).click();await dialog.getByRole('button',{name:'確認答案',exact:true}).click();await dialog.getByLabel('我的錯因筆記').fill('三小時自攔停起算');await dialog.getByRole('button',{name:'已掌握',exact:true}).click();await dialog.getByRole('button',{name:'關閉視窗'}).click();await queueEmpty(page);
 let db=await records();const qKey=Object.keys(db).find(k=>k.startsWith('q:'));assert.equal(db[qKey].value.bookmarked,true);assert.equal(db[qKey].value.attempts,1);assert.equal(db[qKey].value.status,'mastered');
 await page.reload({waitUntil:'domcontentloaded',timeout:60000});await queueEmpty(page);await page.locator('.question-row-main').first().click();assert.equal(await page.getByLabel('我的錯因筆記').inputValue(),'三小時自攔停起算');await page.getByRole('button',{name:'關閉視窗'}).click();console.log('PASS answer, bookmark, note, mastery, day log and reload');
 await page.locator('.question-row-main').first().click();
 const questionReset=page.getByRole('dialog').getByRole('button',{name:'重設這題進度',exact:true});
 const beforeQuestionReset=await records();
 page.once('dialog',confirm=>void confirm.dismiss());await questionReset.click();
 assert.deepEqual(await records(),beforeQuestionReset);
 page.once('dialog',confirm=>void confirm.accept());await questionReset.click();await queueEmpty(page);
 const afterQuestionReset=await records();
 assert.deepEqual(afterQuestionReset[qKey].value,{status:'unseen',bookmarked:true,wrong:false,attempts:0,correct:0,note:'三小時自攔停起算'});
 for(const key of Object.keys(beforeQuestionReset))if(key!==qKey)assert.deepEqual(afterQuestionReset[key],beforeQuestionReset[key]);
 await page.reload({waitUntil:'domcontentloaded',timeout:60000});await queueEmpty(page);await page.locator('.question-row-main').first().click();
 assert.equal(await page.getByLabel('我的錯因筆記').inputValue(),'三小時自攔停起算');
 assert.equal(await page.getByRole('dialog').getByRole('button',{name:'取消收藏',exact:true}).count(),1);
 assert.equal(await questionReset.count(),0);
 await page.getByRole('button',{name:'關閉視窗'}).click();console.log('PASS per-question reset confirmation, stored counts, preserved note/bookmark/day, and reload');
 await navigate('法條速記');await page.locator('.law-card-title').first().click();await page.getByRole('dialog').getByRole('button',{name:'已掌握',exact:true}).click();await page.getByRole('button',{name:'關閉視窗'}).click();await queueEmpty(page);db=await records();assert(Object.entries(db).some(([k,r])=>k.startsWith('law:')&&r.value==='mastered'));
 await page.locator('.law-card-title').filter({hasText:'刑訴法第205-4條'}).click();assert((await page.getByRole('dialog').innerText()).includes('不得抗告'));assert((await page.getByRole('dialog').innerText()).includes('十日'));await page.getByRole('button',{name:'關閉視窗'}).click();
 await page.locator('.law-card-title').filter({hasText:'解送人犯辦法第6條'}).click();assert((await page.getByRole('dialog').innerText()).includes('已廢止'));assert((await page.getByRole('dialog').innerText()).includes('110.12.13'));await page.getByRole('button',{name:'關閉視窗'}).click();
 const legalEvents=await contentHistory();assert(legalEvents.events.some(e=>e.eventId.endsWith('-escort-repeal')));
 const checkedInUpdates=JSON.parse(await readFile(path.join(project,'lib/curated-updates.json'),'utf8'));
 for(const event of checkedInUpdates.filter(e=>e.kind==='update'))assert(legalEvents.events.some(e=>e.eventId===event.eventId),`Missing paginated event ${event.eventId}`);
 const religiousUpdate=legalEvents.events.find(e=>e.eventId==='legal-review-20261116-identity-and-remedies');assert(religiousUpdate);
 assert(religiousUpdate.sources.some(s=>s.url.startsWith('https://www-ws.gov.taipei/')));assert(religiousUpdate.patches.some(p=>p.targetId==='duty113_s02'&&p.verified===false));
 console.log('PASS sampling remedy, repealed-law notice and official Taipei source in legal history');
 await navigate('申論練習');await page.locator('.essay-fields textarea').nth(0).fill('共同原稿');await page.locator('.essay-fields textarea').nth(3).fill('措施與比例原則');await page.locator('.self-check input').first().check();await queueEmpty(page);db=await records();const essayKey=Object.keys(db).find(k=>k.startsWith('essay:'));
 await page.getByLabel('申論年度',{exact:true}).selectOption('114');await page.locator('.essay-fields textarea').nth(0).fill('114年獨立草稿');await queueEmpty(page);db=await records();const filteredKey=Object.keys(db).find(k=>k.startsWith('essay:')&&db[k].value.intro==='114年獨立草稿');assert(filteredKey!==essayKey);assert.equal(db[essayKey].value.intro,'共同原稿');
 await page.route('**/api/records',route=>route.abort('internetdisconnected'));await page.locator('.essay-fields textarea').nth(3).fill('離線分析仍保留');await page.waitForTimeout(700);await page.reload({waitUntil:'networkidle'});await page.getByLabel('申論年度',{exact:true}).selectOption('114');assert.equal(await page.locator('.essay-fields textarea').nth(3).inputValue(),'離線分析仍保留');await page.unroute('**/api/records');await page.evaluate(()=>window.dispatchEvent(new Event('online')));await queueEmpty(page);assert.equal((await records())[filteredKey].value.analysis,'離線分析仍保留');console.log('PASS law and essay persistence, filtered draft isolation, offline reload and retry');
 // Two independent browsers, one account, concurrent edits.
 await page.getByLabel('申論年度',{exact:true}).selectOption('all');
 const second=await browser.newContext();const other=await second.newPage();other.on('pageerror',e=>errors.push(e.message));await other.goto(root+'/#essays',{waitUntil:'networkidle'});await queueEmpty(other);assert.equal(await other.locator('.essay-fields textarea').nth(0).inputValue(),'共同原稿');
 await other.route('**/api/records',route=>route.abort('internetdisconnected'));await other.locator('.essay-fields textarea').nth(0).fill('裝置B草稿');await page.locator('.essay-fields textarea').nth(0).fill('裝置A草稿');await queueEmpty(page);
 await other.unroute('**/api/records');await other.evaluate(()=>window.dispatchEvent(new Event('online')));await other.locator('.sync-status').filter({hasText:'待處理衝突'}).waitFor();await other.locator('.sync-status').click();const conflict=other.locator('.sync-conflict');await conflict.waitFor();assert((await conflict.innerText()).includes('裝置A草稿'));assert((await conflict.innerText()).includes('裝置B草稿'));await conflict.getByRole('button',{name:'保留我的版本'}).click();await queueEmpty(other);assert.equal((await records())[essayKey].value.intro,'裝置B草稿');
 await other.getByLabel('選擇還原紀錄').selectOption(essayKey);await other.getByRole('button',{name:'查看可還原版本'}).click();const prior=other.locator('.study-protection details').filter({hasText:'裝置A草稿'}).first();await prior.waitFor();await prior.locator('summary').click();await prior.getByRole('button',{name:'還原這個版本'}).click();await queueEmpty(other);assert.equal((await records())[essayKey].value.intro,'裝置A草稿');console.log('PASS actual D1 conflict choice and prior-version restore');
 // Confirm, cancel, fail and delete one cloud version without touching its local copy.
 const cloudRows=other.locator('.study-protection details[data-version-source="cloud"]');const localRows=other.locator('.study-protection details[data-version-source="local"]');
 const beforeCloud=await cloudRows.count();const beforeLocal=await localRows.count();assert(beforeCloud>0);assert(beforeLocal>0);
 const cloudVersion=cloudRows.first();const versionStamp=Number(await cloudVersion.getAttribute('data-version-updated-at'));const currentBeforeDelete=(await records())[essayKey];
 if(!await cloudVersion.evaluate(el=>el.open))await cloudVersion.locator('summary').click();let confirmation='';other.once('dialog',dialog=>{confirmation=dialog.message();void dialog.dismiss();});await cloudVersion.getByRole('button',{name:'刪除雲端舊版本'}).click();
 assert(confirmation.includes(essayKey));assert(confirmation.includes('本機副本'));assert.equal(await cloudRows.count(),beforeCloud);
 await other.route('**/api/records',route=>route.request().method()==='DELETE'?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'模擬雲端錯誤'})}):route.continue());
 other.once('dialog',dialog=>void dialog.accept());await cloudVersion.getByRole('button',{name:'刪除雲端舊版本'}).click();await other.getByText('刪除失敗：模擬雲端錯誤',{exact:true}).waitFor();assert.equal(await cloudRows.count(),beforeCloud);assert.equal(await localRows.count(),beforeLocal);
 await other.unroute('**/api/records');other.once('dialog',dialog=>void dialog.accept());await cloudVersion.getByRole('button',{name:'刪除雲端舊版本'}).click();await other.getByText('已刪除選取的雲端舊版本；本機副本仍會保留。',{exact:true}).waitFor();
 assert.equal(await cloudRows.count(),beforeCloud-1);assert.equal(await localRows.count(),beforeLocal);assert.deepEqual((await records())[essayKey],currentBeforeDelete);
 const cloudHistory=await(await context.request.get(root+`/api/records?history=${encodeURIComponent(essayKey)}`,{headers})).json();assert(!cloudHistory.versions.some(v=>v.updatedAt===versionStamp));
 await other.getByRole('button',{name:'查看可還原版本'}).click();await other.getByRole('button',{name:'查看可還原版本'}).waitFor();assert.equal(await other.locator(`.study-protection details[data-version-source="cloud"][data-version-updated-at="${versionStamp}"]`).count(),0);console.log('PASS cloud deletion confirmation, failure retention, immediate update and local-copy preservation');
 await other.getByRole('button',{name:'關閉視窗'}).click();await second.close();
 await page.reload({waitUntil:'networkidle'});await queueEmpty(page);await page.getByRole('button',{name:'設定與備份',exact:false}).first().click();const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'匯出完整備份 JSON'}).click();const download=await downloadPromise;const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);const backup=JSON.parse(Buffer.concat(chunks).toString());assert(backup.records[qKey]);backup.records[filteredKey]={value:{intro:'備份合併成功'},updatedAt:Date.now()+1000};await page.locator('input[type=file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await page.getByText('已合併1筆較新的讀書紀錄。',{exact:true}).waitFor();await queueEmpty(page);assert.equal((await records())[filteredKey].value.intro,'備份合併成功');await page.getByRole('button',{name:'關閉視窗'}).click();console.log('PASS backup export/import');
 // Real local auth cookie is a different account; forged trusted headers are stripped by the dev middleware.
 const accountB=await browser.newContext();const signedIn=await accountB.newPage();await signedIn.goto(root+'/signin-with-chatgpt?return_to=%2F',{waitUntil:'networkidle'});const session=await(await accountB.request.get(root+'/api/session')).json();assert.equal(session.user.userId,'local_seedy');
 const bRecords=await accountB.request.get(root+'/api/records',{headers:{'X-Study-User':'local_seedy'}});assert.deepEqual((await bRecords.json()).records,{});
 assert.equal((await accountB.request.put(root+'/api/records',{headers, data:{key:'essay:cross',value:{intro:'forbidden'},updatedAt:Date.now(),baseUpdatedAt:null}})).status(),409);
 const bHistory=await accountB.request.get(root+`/api/records?history=${essayKey}`,{headers:{'X-Study-User':'local_seedy'}});assert.deepEqual((await bHistory.json()).versions,[]);
 const deleteTarget={key:essayKey,updatedAt:versionStamp};
 assert.equal((await accountB.request.delete(root+'/api/records',{headers:{'X-Study-User':'local_seedy'},data:deleteTarget})).status(),404);
 assert.equal((await accountB.request.delete(root+'/api/records',{headers,data:deleteTarget})).status(),409);
 // Both accounts have the same key and timestamp: deleting B's history leaves A's intact.
 const sharedKey='essay:shared-security';const sharedStamp=Date.now()+1000;const bHeaders={'X-Study-User':'local_seedy'};
 for(const [client,identity] of [[context.request,headers],[accountB.request,bHeaders]]){
  const first=await client.put(root+'/api/records',{headers:identity,data:{key:sharedKey,value:{intro:'first'},updatedAt:sharedStamp,baseUpdatedAt:null}});assert.equal(first.status(),200);assert.equal((await first.json()).record.updatedAt,sharedStamp);
  assert.equal((await client.put(root+'/api/records',{headers:identity,data:{key:sharedKey,value:{intro:'current'},updatedAt:sharedStamp+1,baseUpdatedAt:sharedStamp}})).status(),200);
 }
 assert.equal((await accountB.request.delete(root+'/api/records',{headers:bHeaders,data:{key:sharedKey,updatedAt:sharedStamp}})).status(),200);
 assert.equal((await(await accountB.request.get(root+`/api/records?history=${sharedKey}`,{headers:bHeaders})).json()).versions.length,0);
 const bSharedCurrent=(await(await accountB.request.get(root+'/api/records',{headers:bHeaders})).json()).records[sharedKey];
 assert.equal((await(await context.request.get(root+`/api/records?history=${sharedKey}`,{headers})).json()).versions.length,1);
 const otherKey='essay:other-security';
 assert.equal((await context.request.put(root+'/api/records',{headers,data:{key:otherKey,value:{intro:'other old'},updatedAt:sharedStamp,baseUpdatedAt:null}})).status(),200);
 assert.equal((await context.request.put(root+'/api/records',{headers,data:{key:otherKey,value:{intro:'other current'},updatedAt:sharedStamp+1,baseUpdatedAt:sharedStamp}})).status(),200);
 assert.equal((await context.request.delete(root+'/api/records',{headers,data:{key:sharedKey,updatedAt:sharedStamp}})).status(),200);
 assert.equal((await(await context.request.get(root+`/api/records?history=${otherKey}`,{headers})).json()).versions.length,1);
 assert.equal((await accountB.request.delete(root+'/api/records',{headers:bHeaders,data:{key:sharedKey,updatedAt:sharedStamp+1}})).status(),404);
 assert.equal((await context.request.delete(root+'/api/records',{headers:{...headers,Origin:'https://example.com'},data:{key:sharedKey,updatedAt:sharedStamp}})).status(),403);
 assert.equal((await context.request.delete(root+'/api/records',{headers,data:{key:sharedKey,updatedAt:'invalid'}})).status(),400);
 const forged=await context.request.get(root+'/api/session',{headers:{'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'forged@example.test'}});assert.equal((await forged.json()).user.userId,'local-preview');
 await signedIn.goto(root+'/signout-with-chatgpt?return_to=%2F',{waitUntil:'networkidle'});assert.equal((await(await accountB.request.get(root+'/api/session')).json()).user.userId,'local-preview');await accountB.close();console.log('PASS account isolation, history access, cookie signout and forged-header rejection');
 // Switching the same browser with unsent work must not attach that work to the next login.
 await page.route('**/api/records',route=>route.abort('internetdisconnected'));await page.locator('.essay-fields textarea').nth(0).fill('切換前的離線草稿');await page.waitForTimeout(700);
 await page.unroute('**/api/records');await page.goto(root+'/signin-with-chatgpt?return_to=%2F',{waitUntil:'networkidle'});
 const switched=await context.request.get(root+'/api/records',{headers:{'X-Study-User':'local_seedy'}});assert.deepEqual((await switched.json()).records,{[sharedKey]:bSharedCurrent});
 assert((await page.evaluate(()=>localStorage.getItem('police-study-pending-v2:user:local-preview'))).includes('切換前的離線草稿'));
 await page.goto(root+'/signout-with-chatgpt?return_to=%2F',{waitUntil:'networkidle'});await queueEmpty(page);assert.equal((await records())[essayKey].value.intro,'切換前的離線草稿');console.log('PASS same-browser account switch preserves the prior account queue');
 const invalid=await context.request.put(root+'/api/records',{headers,data:{key:'essay:invalid',value:{checks:[42]},updatedAt:Date.now(),baseUpdatedAt:null}});assert.equal(invalid.status(),400);
 const create=await context.request.put(root+'/api/records',{headers,data:{key:'essay:cas',value:{intro:'base'},updatedAt:Date.now(),baseUpdatedAt:null}});assert.equal(create.status(),200);const base=(await create.json()).record.updatedAt;
 const writes=await Promise.all(['first','second'].map(intro=>context.request.put(root+'/api/records',{headers,data:{key:'essay:cas',value:{intro},updatedAt:Date.now()+1000,baseUpdatedAt:base}})));assert.deepEqual(writes.map(r=>r.status()).sort(),[200,409]);console.log('PASS atomic server version checks prevent concurrent overwrite');
 const casCurrent=(await records())['essay:cas'];const historyBeforeStale=(await(await context.request.get(root+'/api/records?history=essay:cas',{headers})).json()).versions;
 const stale=await context.request.put(root+'/api/records',{headers,data:{key:'essay:cas',value:{intro:'stale'},updatedAt:Date.now()+1000,baseUpdatedAt:base}});assert.equal(stale.status(),409);
 assert.deepEqual((await(await context.request.get(root+'/api/records?history=essay:cas',{headers})).json()).versions,historyBeforeStale);
 // Simulate a legacy current-version row in the disposable local database.
 const inject=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config',config,'--persist-to',state,'--command',"INSERT INTO study_record_versions (user_id, record_key, record_value, updated_at, saved_at) SELECT user_id, record_key, record_value, updated_at, updated_at FROM study_records WHERE user_id = 'local-preview' AND record_key = 'essay:cas' ON CONFLICT DO NOTHING"],{cwd:project,env:environment,encoding:'utf8'});assert.equal(inject.status,0,inject.stderr);
 assert.equal((await context.request.delete(root+'/api/records',{headers,data:{key:'essay:cas',updatedAt:casCurrent.updatedAt}})).status(),404);
 assert(!(await(await context.request.get(root+'/api/records?history=essay:cas',{headers})).json()).versions.some(v=>v.updatedAt===casCurrent.updatedAt));assert.deepEqual((await records())['essay:cas'],casCurrent);
 // Delete each retained version; an extra GET would reveal any older rows that were not pruned.
 const capKey='essay:version-cap';const written=[];let capBase=null;
 for(let i=0;i<26;i++){const response=await context.request.put(root+'/api/records',{headers,data:{key:capKey,value:{intro:`version ${i}`},updatedAt:Date.now()+i,baseUpdatedAt:capBase}});assert.equal(response.status(),200);const saved=(await response.json()).record;written.push(saved);capBase=saved.updatedAt;}
 const capped=(await(await context.request.get(root+`/api/records?history=${capKey}`,{headers})).json()).versions;assert.equal(capped.length,20);assert.deepEqual(capped.map(v=>v.updatedAt),written.slice(-21,-1).reverse().map(v=>v.updatedAt));
 for(const version of capped)assert.equal((await context.request.delete(root+'/api/records',{headers,data:{key:capKey,updatedAt:version.updatedAt}})).status(),200);
 assert.deepEqual((await(await context.request.get(root+`/api/records?history=${capKey}`,{headers})).json()).versions,[]);assert.deepEqual((await records())[capKey],written.at(-1));console.log('PASS current-version protection, failed-write preservation and strict 20-version retention');
 // Personal priorities must include a weak topic beyond the original first eight.
 const weak={id:'q29',title:'誰可以逮捕現行犯'};
 const weakPrior=(await records())[`q:${weak.id}`];
 assert.equal((await context.request.put(root+'/api/records',{headers,data:{key:`q:${weak.id}`,value:{status:'review',bookmarked:false,wrong:true,attempts:10,correct:0,lastDate:'2026-01-01',nextReview:'2026-01-02'},updatedAt:Date.now()+2000,baseUpdatedAt:weakPrior?.updatedAt??null}})).status(),200);
 await page.reload({waitUntil:'networkidle'});await queueEmpty(page);await navigate('今日總覽');
 assert.equal(await page.locator('.topic-card').first().getAttribute('data-topic-id'),'procedure');
 assert((await page.locator('.topic-card').first().innerText()).includes('答錯率'));
 await page.getByRole('button',{name:'開始今日練習',exact:false}).click();
 assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),weak.title);
 await page.getByRole('button',{name:'關閉視窗'}).click();await queueEmpty(page);
 console.log('PASS weak-topic ranking and matching daily practice');
 // Historical grading stays intact; comparison is shown only after reveal.
 await navigate('主題題庫');await page.getByLabel('篩選年度',{exact:true}).selectOption('112');await page.getByLabel('篩選科目',{exact:true}).selectOption('警察勤務');
 const escort=JSON.parse(await readFile(path.join(project,'lib/past-papers/duty-112.json'),'utf8')).questions.find(q=>q.paperNumber===9);
 const explanationEvents=(await contentHistory()).events;
 const escortContent=applyLegalEvents([escort],[],explanationEvents).questions[0];
 const escortComplete=hasCompletedExplanationReview(escortContent);
 const escortBefore=(await records())[`q:${escort.id}`];
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill(escort.title);await page.locator('.question-row-main').first().click();
 assert.equal(await page.locator('.answer-comparison').count(),0);
 assert((await page.getByRole('dialog').innerText()).includes(escortComplete?'詳解已補完成':'當年官方答案保留計分'));
 await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();
 const comparison=page.getByRole('region',{name:'當年答案與現行作答對照'});
 await comparison.waitFor();assert((await comparison.locator('.historical-answer').innerText()).includes('112年考試答案'));
 assert((await comparison.locator('.historical-answer strong').innerText()).includes(String.fromCharCode(65+escort.answer)));
 assert((await comparison.locator('.current-answer').innerText()).includes(escortComplete?'詳解已補・來源備註':'尚待核對'));
 if(escortComplete){assert((await page.getByRole('dialog').locator('.explanation-review-note').innerText()).includes(escortContent.explanationReview.note));assert((await comparison.innerText()).includes('不當作確定的現行法定論'));}
 await page.getByRole('button',{name:'關閉視窗'}).click();
 assert.deepEqual((await records())[`q:${escort.id}`],escortBefore);
 console.log('PASS historical grading and source notes after explanation completion, with no attempt recorded');
 const personalEscort={...(escortBefore?.value??{status:'unseen',bookmarked:false,wrong:false,attempts:0,correct:0}),status:'verify'};
 assert.equal((await context.request.put(root+'/api/records',{headers,data:{key:`q:${escort.id}`,value:personalEscort,updatedAt:Date.now()+3000,baseUpdatedAt:escortBefore?.updatedAt??null}})).status(),200);
 await page.reload({waitUntil:'networkidle'});await queueEmpty(page);
 // Common filters stay visible on a phone; advanced selections stay active while folded.
 await navigate('主題題庫');await page.setViewportSize({width:390,height:844});
 await page.getByLabel('篩選年度',{exact:true}).waitFor({state:'visible'});await page.getByLabel('篩選科目',{exact:true}).waitFor({state:'visible'});await page.getByLabel('篩選練習紀錄',{exact:true}).waitFor({state:'visible'});
 assert.equal(await page.getByLabel('篩選主題',{exact:true}).isVisible(),false);
 assert.equal(await page.locator('.past-paper-overview').isVisible(),false);
 await page.locator('.paper-overview-disclosure>summary').click();assert.equal(await page.locator('.past-paper-overview').isVisible(),true);await page.locator('.paper-overview-disclosure>summary').click();
 assert((await page.getByLabel('篩選年度',{exact:true}).boundingBox()).y<600);
 await page.getByLabel('篩選練習紀錄',{exact:true}).selectOption('wrong');
 assert((await page.locator('.question-list').innerText()).includes(weak.title));
 await page.locator('.advanced-filters>summary').click();await page.getByLabel('篩選主題',{exact:true}).selectOption('procedure');await page.locator('.advanced-filters>summary').click();
 assert.equal(await page.getByLabel('篩選主題',{exact:true}).isVisible(),false);
 assert((await page.locator('.active-filter-summary').innerText()).includes('刑事訴訟法基礎'));
 assert((await page.locator('.question-list').innerText()).includes(weak.title));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:path.join(project,'.sites-runtime/study-mobile-filters.png'),fullPage:true});
 await page.getByRole('button',{name:'重設篩選',exact:true}).click();
 assert.equal(await page.getByLabel('篩選練習紀錄',{exact:true}).inputValue(),'all');assert.equal(await page.locator('.active-filter-summary').count(),0);
 await page.getByLabel('篩選年度',{exact:true}).selectOption('110');await page.getByLabel('篩選科目',{exact:true}).selectOption('警察法規');
 assert((await page.locator('.question-row-main').count())>0);
 for(const row of await page.locator('.question-row-main').all()){assert((await row.innerText()).includes('110年'));assert((await row.innerText()).includes('警察法規'));}
 console.log('PASS mobile common filters, retained advanced conditions, reset and year/subject combination');
 // Personal flags survive content completion; the queue contains only unfinished or personally flagged items.
 await page.getByRole('button',{name:/^待補／待查 /}).click();
 const queue=page.getByRole('region',{name:/尚待補充的題目/});await queue.waitFor();
 await page.getByLabel('待補題型',{exact:true}).selectOption('question');await page.getByLabel('搜尋待補題目',{exact:true}).fill(escort.title);
 if(escortComplete)assert((await queue.locator('.legal-queue-row').innerText()).includes('個人標記待查'));
 await queue.locator('.legal-queue-row').first().click();
 assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),escort.title);await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();
 assert.equal(await page.locator('.answer-comparison-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await comparison.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(project,'.sites-runtime/study-mobile-answer-comparison.png')});
 await page.getByRole('button',{name:'關閉視窗'}).click();await page.getByLabel('搜尋待補題目',{exact:true}).fill('');await page.getByLabel('待補題型',{exact:true}).selectOption('essay');
 const expectedPendingEssays=applyLegalEvents([],ALL_ESSAYS,explanationEvents).essays.filter(needsLegalReview).length;
 assert.equal(await queue.locator('.legal-queue-row').count(),Math.min(expectedPendingEssays,8));
 if(expectedPendingEssays){const pendingEssayTitle=await queue.locator('.legal-queue-row strong').first().innerText();await queue.locator('.legal-queue-row').first().click();assert((await page.locator('.essay-editor').innerText()).includes(pendingEssayTitle));}
 else assert((await queue.locator('.legal-queue-empty').innerText()).includes('沒有符合搜尋條件的待補題目'));
 const notedEssay=applyLegalEvents([],ALL_ESSAYS,explanationEvents).essays.find(hasCompletedExplanationReview);
 if(notedEssay){
  const draftBefore=(await records())[`essay:${notedEssay.id}`];await navigate('申論練習');await page.getByLabel('選擇申論題目',{exact:true}).selectOption(notedEssay.id);
  assert((await page.locator('.essay-editor .explanation-review-note').innerText()).includes('詳解已補完成'));
  assert((await page.locator('.essay-editor .explanation-review-note').innerText()).includes('不是官方評分標準'));
  assert.deepEqual((await records())[`essay:${notedEssay.id}`],draftBefore);
 }
 console.log('PASS completion-aware choice/essay queue, preserved personal flags and stacked mobile source comparison');
 // Retain the investigation papers imported after the handoff's source base.
 await page.setViewportSize({width:1280,height:900});await navigate('主題題庫');await page.getByLabel('篩選年度',{exact:true}).selectOption('110');await page.getByLabel('篩選科目',{exact:true}).selectOption('犯罪偵查');
 const investigation=JSON.parse(await readFile(path.join(project,'lib/past-papers/investigation-110.json'),'utf8')).questions.find(q=>q.figure);
 await page.setViewportSize({width:390,height:844});
 const investigationBefore=(await records())[`q:${investigation.id}`];
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill(investigation.title);await page.locator('.question-row-main').first().click();
 assert.equal(await page.getByRole('link',{name:'查看原題附圖',exact:false}).getAttribute('href'),investigation.figure.url);
 await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();
 await page.getByRole('dialog').getByRole('heading',{name:'A～D逐項解析',exact:true}).waitFor();
 const figureReview=page.getByRole('dialog');
 await figureReview.getByText('這題短背誦',{exact:true}).waitFor();
 assert.equal(await figureReview.locator('.option-analysis .correction').count(),4);
 await page.getByRole('button',{name:'關閉視窗'}).click();assert.deepEqual((await records())[`q:${investigation.id}`],investigationBefore);
 console.log('PASS retained investigation filtering, original figure, four detailed corrections and unchanged study progress');
 // Newly reviewed investigation options must expose both explanations and corrections.
 await page.getByLabel('篩選年度',{exact:true}).selectOption('115');
 const curated=JSON.parse(await readFile(path.join(project,'lib/curated-updates.json'),'utf8'));
 const reviewedPaper=JSON.parse(await readFile(path.join(project,'lib/past-papers/investigation-115.json'),'utf8'));
 const reviewed=applyLegalEvents(reviewedPaper.questions,[],curated).questions;
 await page.waitForFunction(count=>(JSON.parse(localStorage.getItem('police-legal-updates-v1')||'null')?.events.length??0)>=count,curated.length);
 for(const id of ['investigation115_05','investigation115_02']){
  const item=reviewed.find(q=>q.id===id);const before=(await records())[`q:${id}`];
  await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill(item.title);await page.locator('.question-row-main').first().click();
  await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();const view=page.getByRole('dialog');
  assert((await view.innerText()).includes('A～D逐項解析'));assert.equal(await view.locator('.option-analysis .correction').count(),4);
  await view.locator('.option-analysis').nth(1).getByText(item.options[1].correction,{exact:false}).waitFor();await page.getByRole('button',{name:'關閉視窗'}).click();
  assert.deepEqual((await records())[`q:${id}`],before);
 }
 console.log('PASS reviewed investigation explanations and all four corrections visible without recording attempts');
 // Newly reviewed police-law options should show the corrected procedure on the site.
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill('');
 await page.getByLabel('篩選年度',{exact:true}).selectOption('114');await page.getByLabel('篩選科目',{exact:true}).selectOption('警察法規');
 const lawPaper=JSON.parse(await readFile(path.join(project,'lib/past-papers/law-114-inner.json'),'utf8'));
 const installment=lawPaper.questions.find(q=>q.id==='law114-inner-05');const installmentBefore=(await records())[`q:${installment.id}`];
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill(installment.title);await page.locator('.question-row-main').first().click();
 await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();const lawView=page.getByRole('dialog');
 assert((await lawView.innerText()).includes('A～D逐項解析'));assert.equal(await lawView.locator('.option-analysis .correction').count(),4);
 assert((await lawView.innerText()).includes('執行之警察機關'));await page.getByRole('button',{name:'關閉視窗'}).click();
 assert.deepEqual((await records())[`q:${installment.id}`],installmentBefore);
 console.log('PASS police-law installment explanation visible without recording an attempt');
 // Filtered practice must honor common and advanced filters, including all pages.
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill('');
 await page.getByLabel('篩選年度',{exact:true}).selectOption('110');await page.getByLabel('篩選科目',{exact:true}).selectOption('警察法規');
 const scopedPapers=await Promise.all(['inner','outer'].map(async track=>JSON.parse(await readFile(path.join(project,`lib/past-papers/law-110-${track}.json`),'utf8'))));
 const scopedQuestions=applyLegalEvents(scopedPapers.flatMap(p=>p.questions),[],explanationEvents).questions;
 const firstEligible=scopedQuestions.find(q=>!needsLegalReview(q));
 await page.locator('.advanced-filters>summary').click();await page.getByLabel('篩選主題',{exact:true}).selectOption(firstEligible.topic);await page.locator('.advanced-filters>summary').click();
 const scopedCandidates=scopedQuestions.filter(q=>q.topic===firstEligible.topic&&!needsLegalReview(q));
 const scopedBefore=await records();await page.getByRole('button',{name:'練習目前篩選',exact:true}).click();
 const selectedTitles=[];const sessionTitle=await page.getByRole('dialog').locator('.modal-bar').innerText();assert(sessionTitle.includes('篩選內練習'));
 const sessionCount=Number(sessionTitle.match(/1\/(\d+)/)[1]);assert.equal(sessionCount,Math.min(8,scopedCandidates.length));
 for(let i=0;i<sessionCount;i++){
  const title=await page.getByRole('dialog').locator('h2').first().innerText();assert(scopedCandidates.some(q=>q.title===title));selectedTitles.push(title);
  await page.getByRole('button',{name:'直接看解析（不計作答）'}).click();
  await page.getByRole('button',{name:i+1===sessionCount?'完成本輪':'下一題',exact:true}).click();
 }
 assert.equal(new Set(selectedTitles).size,sessionCount);assert.deepEqual(await records(),scopedBefore);
 await page.getByRole('button',{name:'關閉視窗'}).click();
 await page.getByLabel('搜尋題目、考點或法條',{exact:true}).fill('__no_matching_study_question__');await page.getByRole('button',{name:'練習目前篩選',exact:true}).click();
 assert.equal(await page.getByRole('dialog').count(),0);assert((await page.locator('.toast').innerText()).includes('目前篩選沒有可自動練習的題目'));
 assert.equal(await page.getByLabel('篩選年度',{exact:true}).inputValue(),'110');assert.equal(await page.getByLabel('篩選科目',{exact:true}).inputValue(),'警察法規');
 await page.getByRole('button',{name:/繼續每日練習/}).click();assert((await page.getByRole('dialog').locator('.modal-bar').innerText()).includes('全站每日練習'));
 assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),weak.title);await page.getByRole('button',{name:'關閉視窗'}).click();
 assert.deepEqual(await records(),scopedBefore);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 console.log('PASS filtered practice honors year, subject and advanced topic, leaves progress unchanged, keeps empty filters and retains global practice');
 // History selection follows the last edited content, not the first or newest day record.
 await page.setViewportSize({width:1280,height:900});await navigate('主題題庫');await page.setViewportSize({width:390,height:844});
 await page.locator('.question-row-main').first().click();await page.getByLabel('我的錯因筆記').fill('選單驗收 A');await queueEmpty(page);
 await page.getByLabel('我的錯因筆記').fill('選單驗收 B');await queueEmpty(page);await page.getByRole('button',{name:'關閉視窗'}).click();
 await page.getByRole('button',{name:'備份與設定',exact:true}).click();assert.equal(await page.getByLabel('選擇還原紀錄').inputValue(),qKey);
 assert((await page.locator('.restore-record-context').innerText()).includes('選單驗收 B'));
 const withB=await records(),dayKey=Object.keys(withB).find(k=>k.startsWith('day:'));
 const newerDay=await context.request.put(root+'/api/records',{headers,data:{key:dayKey,value:withB[dayKey].value,updatedAt:Date.now()+60000,baseUpdatedAt:withB[dayKey].updatedAt}});assert.equal(newerDay.status(),200);
 await page.getByLabel('選擇還原紀錄').selectOption(essayKey);await page.getByRole('button',{name:'重試同步',exact:true}).click();await queueEmpty(page);
 assert.equal(await page.getByLabel('選擇還原紀錄').inputValue(),essayKey);
 await page.getByRole('button',{name:'關閉視窗'}).click();await page.reload({waitUntil:'networkidle'});await queueEmpty(page);
 await page.getByRole('button',{name:'備份與設定',exact:true}).click();assert.equal(await page.getByLabel('選擇還原紀錄').inputValue(),qKey);
 console.log('PASS recent-content history default after edit and reload, newer day does not steal selection, manual selection survives refresh');
 // A slow reply for one record cannot expose its versions under another record.
 let releaseHistory;const historyGate=new Promise(resolve=>{releaseHistory=resolve;});
 await page.route('**/api/records?history=*',async route=>{await historyGate;await route.continue();});
 const delayedRequest=page.waitForRequest(r=>new URL(r.url()).searchParams.get('history')===qKey);
 const delayedResponse=page.waitForResponse(r=>new URL(r.url()).searchParams.get('history')===qKey);
 await page.getByRole('button',{name:'查看可還原版本',exact:true}).click();await delayedRequest;
 await page.getByLabel('選擇還原紀錄').selectOption(essayKey);releaseHistory();await delayedResponse;
 await page.getByRole('button',{name:'查看可還原版本',exact:true}).waitFor();
 assert.equal(await page.getByLabel('選擇還原紀錄').inputValue(),essayKey);assert.equal(await page.locator('.study-history-version').count(),0);
 await page.unroute('**/api/records?history=*');
 const unrelatedBefore=(await records())[essayKey];await page.getByLabel('選擇還原紀錄').selectOption(qKey);
 await page.getByRole('button',{name:'查看可還原版本',exact:true}).click();const selectedPrior=page.locator('.study-history-version').filter({hasText:'選單驗收 A'}).first();await selectedPrior.waitFor();
 assert((await selectedPrior.locator('summary').innerText()).includes('筆記：選單驗收 A'));
 await selectedPrior.locator('summary').click();await selectedPrior.getByRole('button',{name:'還原這個版本',exact:true}).click();await queueEmpty(page);
 const afterRestore=await records();assert.equal(afterRestore[qKey].value.note,'選單驗收 A');assert.deepEqual(afterRestore[essayKey],unrelatedBefore);
 assert.deepEqual({...afterRestore[qKey].value,note:undefined},{...withB[qKey].value,note:undefined});
 await page.getByLabel('選擇還原紀錄').selectOption(essayKey);await page.getByRole('button',{name:'關閉視窗'}).click();
 await page.locator('.question-row-main').first().click();await page.getByRole('button',{name:'查看這題版本',exact:true}).click();
 assert.equal(await page.getByLabel('選擇還原紀錄').inputValue(),qKey);assert((await page.locator('.restore-record-context').innerText()).includes('選單驗收 A'));
 await page.getByRole('button',{name:'查看可還原版本',exact:true}).click();await page.locator('.study-history-version').first().waitFor();
 // Cloud failure must not hide same-account versions already stored on this device.
 const offlineBefore=await records();await page.route('**/api/**',route=>route.abort());
 await page.getByRole('button',{name:'查看可還原版本',exact:true}).click();
 await page.getByText('雲端版本暫時無法讀取，目前顯示此裝置保留的版本；還原後將在恢復連線時同步。',{exact:true}).waitFor();
 const offlinePrior=page.locator('.study-history-version').filter({hasText:'選單驗收 B'}).first();await offlinePrior.waitFor();
 await offlinePrior.locator('summary').click();await offlinePrior.getByRole('button',{name:'還原這個版本',exact:true}).click();
 assert((await page.locator('.restore-record-context').innerText()).includes('選單驗收 B'));
 assert.deepEqual(await records(),offlineBefore,'Offline restore must not write the server yet');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.unroute('**/api/**');await page.getByRole('button',{name:'重試同步',exact:true}).click();await queueEmpty(page);
 const reconnected=await records();assert.equal(reconnected[qKey].value.note,'選單驗收 B');assert.deepEqual(reconnected[essayKey],offlineBefore[essayKey]);
 console.log('PASS offline cached history remains visible, restores locally and synchronizes after reconnect without changing other records');
 await page.screenshot({path:path.join(project,'.sites-runtime/study-mobile-history-context.png'),fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.getByRole('button',{name:'關閉視窗'}).click();
 console.log('PASS late history reply isolation, visible version excerpts, restoration targets correct record and direct question-history entry');
 // A daily round survives closing, reloading, and another signed-in device without re-recording an answer.
 await page.setViewportSize({width:390,height:844});await navigate('今日總覽');await queueEmpty(page);
 const dailyKey='settings:dailyPractice';let daily=(await records())[dailyKey].value;const firstRound=[...daily.questionIds];assert.equal(firstRound.length,8);assert.equal(daily.index,0);
 await page.getByRole('button',{name:/繼續每日練習/}).click();
 for(let i=0;i<3;i++){
  await page.getByRole('dialog').locator('.answer-option').first().click();await page.getByRole('button',{name:'確認答案',exact:true}).click();await page.getByRole('button',{name:'下一題',exact:true}).click();
 }
 const fourthTitle=await page.getByRole('dialog').locator('h2').first().innerText();await page.getByRole('dialog').locator('.answer-option').nth(1).click();
 await page.getByRole('button',{name:'關閉視窗'}).click();await queueEmpty(page);daily=(await records())[dailyKey].value;assert.equal(daily.index,3);assert.deepEqual(daily.questionIds,firstRound);assert.deepEqual(daily.answers[firstRound[3]].selected,[1]);
 await page.reload({waitUntil:'networkidle'});await queueEmpty(page);await page.getByRole('button',{name:/繼續每日練習/}).click();
 assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),fourthTitle);assert((await page.getByRole('dialog').locator('.modal-bar').innerText()).includes('4/8'));
 assert.equal(await page.getByRole('dialog').locator('.answer-option').nth(1).getAttribute('aria-pressed'),'true');
 const freshDevice=await browser.newContext({viewport:{width:390,height:844}});const freshPage=await freshDevice.newPage();await freshPage.goto(root+'/',{waitUntil:'networkidle'});await queueEmpty(freshPage);await freshPage.getByRole('button',{name:/繼續每日練習/}).click();
 assert.equal(await freshPage.getByRole('dialog').locator('h2').first().innerText(),fourthTitle);assert.equal(await freshPage.getByRole('dialog').locator('.answer-option').nth(1).getAttribute('aria-pressed'),'true');await freshDevice.close();
 const beforeFourth=(await records())[`q:${firstRound[3]}`]?.value.attempts??0;await page.getByRole('button',{name:'確認答案',exact:true}).click();await page.getByRole('button',{name:'關閉視窗'}).click();await queueEmpty(page);
 await page.reload({waitUntil:'networkidle'});await queueEmpty(page);await page.getByRole('button',{name:/繼續每日練習/}).click();
 assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),fourthTitle);assert.equal(await page.getByRole('button',{name:'確認答案',exact:true}).count(),0);assert.equal((await records())[`q:${firstRound[3]}`].value.attempts,beforeFourth+1);
 await page.getByRole('button',{name:'下一題',exact:true}).click();
 for(let i=4;i<8;i++){
  await page.getByRole('dialog').locator('.answer-option').first().click();await page.getByRole('button',{name:'確認答案',exact:true}).click();await page.getByRole('button',{name:i===7?'完成本輪':'下一題',exact:true}).click();
 }
 assert((await page.getByRole('dialog').innerText()).includes('8題已作答'));await queueEmpty(page);let afterDaily=await records();daily=afterDaily[dailyKey].value;assert.equal(daily.completed,true);
 const dailyDayEntry=Object.entries(afterDaily).find(([,entry])=>entry.value?.dailyPractice?.attempts===8);assert(dailyDayEntry);const [dailyDayKey,dailyDay]=dailyDayEntry;assert.equal(dailyDay.value.dailyPractice.completed,1);
 await page.getByRole('button',{name:'繼續下一組練習',exact:false}).click();await queueEmpty(page);afterDaily=await records();daily=afterDaily[dailyKey].value;
 assert.equal(daily.index,0);assert.equal(daily.round,2);assert.equal(daily.questionIds.length,8);assert(daily.questionIds.every(id=>!firstRound.includes(id)));assert.deepEqual(afterDaily[dailyDayKey].value.dailyPractice,dailyDay.value.dailyPractice);
 const nextTitle=await page.getByRole('dialog').locator('h2').first().innerText();await page.getByRole('button',{name:'關閉視窗'}).click();await page.reload({waitUntil:'networkidle'});await queueEmpty(page);await page.getByRole('button',{name:/繼續每日練習/}).click();assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(),nextTitle);await page.getByRole('button',{name:'關閉視窗'}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS daily 8-question order, fourth-question reload and second-device resume, submitted-answer deduplication, daily totals and next nonrepeating round');
 await browser.close();browser=null;
 // Production-mode anonymous access must not use the development identity.
 const productionPort=await port();const prodRoot=`http://127.0.0.1:${productionPort}`;
 production=spawn('bash',['scripts/sites-env.sh','--',process.execPath,'--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','dev','--config','dist/server/wrangler.json','--local','--persist-to',path.join(temp,'production-state'),'--ip','127.0.0.1','--port',String(productionPort),'--inspector-port','0'],{cwd:project,env:environment,detached:true,stdio:['ignore','pipe','pipe']});production.stdout.pipe(log);production.stderr.pipe(log);
 await ready(prodRoot+'/api/session',production);
 const signedOut=await productionRequest(prodRoot+'/api/session');
 assert.equal(signedOut.status,200,'Production session must load');
 assert.equal(JSON.parse(signedOut.raw).user,null,'No development account in production mode');
 for(const method of ['GET','PUT','DELETE']){
  const response=await productionRequest(prodRoot+'/api/records',method);
  assert.equal(response.status,401,`Anonymous ${method} must be rejected by the app: ${response.raw.slice(0,300)}`);
  assert.equal(JSON.parse(response.raw).code,'signed_out',`Anonymous ${method} must hit the app sign-in guard`);
 }
 console.log('PASS production anonymous GET/PUT/DELETE denied');
 succeeded=true;
}finally{
 if(browser)await browser.close();
 for(const child of [server,production])if(child&&child.exitCode===null){try{process.kill(-child.pid,'SIGTERM');}catch{/* Already exited. */}}
 await new Promise(r=>setTimeout(r,300));log.end();
 if(succeeded)await rm(temp,{recursive:true,force:true});
 else console.error('Browser check logs:',temp,'\n',(await readFile(path.join(temp,'server.log'),'utf8')).slice(-8000));
}
