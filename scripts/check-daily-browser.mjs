import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const { chromium } = await import(process.env.STUDY_BROWSER_MODULE || 'playwright-core');
const localD1 = process.env.STUDY_DAILY_API === 'local-d1';
const testUser = localD1 ? 'local-preview' : 'A';
await mkdir(path.join(project, '.sites-runtime'), { recursive: true });
const temp = await mkdtemp(path.join(project, '.sites-runtime/daily-browser-'));
const environment = { ...process.env, SITES_RUNTIME_ROOT: path.join(temp, 'runtime'), STUDY_TEST_STATE: path.join(temp, 'state') };
if (localD1) {
  const config = path.join(temp, 'd1.json');
  await writeFile(config, JSON.stringify({ name: 'police-daily-test', compatibility_date: '2026-05-15', d1_databases: [{ binding: 'DB', database_name: 'site-creator-d1', database_id: '00000000-0000-4000-8000-000000000000', migrations_dir: path.join(project, 'drizzle') }] }));
  const migration = spawnSync(process.execPath, ['--import', './scripts/sites-env.mjs', './node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply', 'DB', '--local', '--config', config, '--persist-to', environment.STUDY_TEST_STATE], { cwd: project, env: environment, encoding: 'utf8' });
  if (migration.status !== 0) throw Error([migration.error?.message, migration.stdout, migration.stderr].filter(Boolean).join('\n'));
}
const listener = createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const root = `http://127.0.0.1:${port}`;
const log = createWriteStream(path.join(temp, 'server.log'));
const command = localD1 ? process.execPath : 'bash';
const args = localD1 ? ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'] : ['scripts/sites-env.sh', '--', process.execPath, '--import', './scripts/sites-env.mjs',
  './node_modules/wrangler/bin/wrangler.js', 'dev', '--config', 'dist/server/wrangler.json', '--local',
  '--persist-to', path.join(temp, 'state'), '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'];
const server = spawn(command, args, { cwd: project, env: environment, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.pipe(log);server.stderr.pipe(log);

const rows = { A: {}, B: {} };
let clock = Date.now();
async function installApi(context, userId) {
  if (localD1) { await context.route('**/api/legal-updates*', route => route.fulfill({ json: { events: [], latestCheck: null, nextCursor: null } }));return; }
  await context.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/session') return route.fulfill({ json: { user: { userId, displayName: userId, mode: 'account' } } });
    if (url.pathname === '/api/legal-updates') return route.fulfill({ json: { events: [], latestCheck: null, nextCursor: null } });
    if (url.pathname !== '/api/records') return route.continue();
    if (request.headers()['x-study-user'] !== userId) return route.fulfill({ status: 409, json: { code: 'account_changed' } });
    if (request.method() === 'GET') return route.fulfill({ json: { userId, records: rows[userId] } });
    if (request.method() === 'PUT') {
      const { key, value, updatedAt, baseUpdatedAt } = request.postDataJSON();
      const old = rows[userId][key];
      if ((old?.updatedAt ?? null) !== baseUpdatedAt) return route.fulfill({ status: 409, json: { code: 'conflict', userId, key, record: old ?? null } });
      const record = { value, updatedAt: Math.max(++clock, updatedAt, (baseUpdatedAt ?? 0) + 1) };
      rows[userId][key] = record;
      return route.fulfill({ json: { userId, key, record } });
    }
    return route.fulfill({ status: 405 });
  });
}
async function records() {
  if (!localD1) return structuredClone(rows.A);
  const response = await fetch(`${root}/api/records`, { headers: { 'X-Study-User': testUser }, signal: AbortSignal.timeout(120000) });
  assert.equal(response.status, 200);
  return (await response.json()).records;
}
async function ready() {
  for (let i = 0; i < 240; i++) {
    if (server.exitCode !== null) throw Error(`Test server exited ${server.exitCode}`);
    try { if ((await fetch(`${root}/api/session`)).ok) return; } catch { /* Start-up may take a moment. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw Error('Test server readiness timed out');
}
async function synced(page, userId) {
  await page.waitForFunction(id => {
    const queue = JSON.parse(localStorage.getItem(`police-study-pending-v2:user:${id}`) || '{}');
    return !Object.keys(queue).length && document.querySelector('.sync-status')?.textContent === '已同步';
  }, userId, { timeout: 60000 });
}
async function answer(page) {
  await page.getByRole('dialog').locator('.answer-option').first().click();
  await page.getByRole('button', { name: '確認答案', exact: true }).click();
}

let browser;
let passed = false;
try {
  await ready();
  browser = await chromium.launch({ ...(process.env.STUDY_CHROMIUM_PATH ? { executablePath: process.env.STUDY_CHROMIUM_PATH } : {}), headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (localD1) await records();
  await installApi(context, testUser);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(root, { waitUntil: 'networkidle', timeout: 180000 });
  await synced(page, testUser);
  await page.getByRole('button', { name: '開始今日練習', exact: false }).click();
  const key = 'settings:dailyPractice';
  await synced(page, testUser);
  const firstRound = [...(await records())[key].value.questionIds];
  assert.equal(firstRound.length, 8);
  for (let i = 0; i < 3; i++) { await answer(page); await page.getByRole('button', { name: '下一題', exact: true }).click(); }
  const fourthTitle = await page.getByRole('dialog').locator('h2').first().innerText();
  await page.getByRole('dialog').locator('.answer-option').nth(1).click();
  await page.getByRole('button', { name: '關閉視窗', exact: true }).click();
  await synced(page, testUser);
  let saved = await records();assert.equal(saved[key].value.index, 3);
  assert.deepEqual(saved[key].value.questionIds, firstRound);
  assert.deepEqual(saved[key].value.answers[firstRound[3]].selected, [1]);
  await page.reload({ waitUntil: 'networkidle' });await synced(page, testUser);
  await page.getByRole('button', { name: /繼續每日練習/ }).click();
  assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(), fourthTitle);
  assert((await page.getByRole('dialog').locator('.modal-bar').innerText()).includes('4/8'));
  assert.equal(await page.getByRole('dialog').locator('.answer-option').nth(1).getAttribute('aria-pressed'), 'true');

  const otherDevice = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await installApi(otherDevice, testUser);
  const otherPage = await otherDevice.newPage();await otherPage.goto(root, { waitUntil: 'networkidle' });await synced(otherPage, testUser);
  await otherPage.getByRole('button', { name: /繼續每日練習/ }).click();
  assert.equal(await otherPage.getByRole('dialog').locator('h2').first().innerText(), fourthTitle);
  assert.equal(await otherPage.getByRole('dialog').locator('.answer-option').nth(1).getAttribute('aria-pressed'), 'true');
  await otherDevice.close();

  const beforeFourth = (await records())[`q:${firstRound[3]}`]?.value.attempts ?? 0;
  await page.getByRole('button', { name: '確認答案', exact: true }).click();
  await page.getByRole('button', { name: '關閉視窗', exact: true }).click();await synced(page, testUser);
  await page.reload({ waitUntil: 'networkidle' });await synced(page, testUser);await page.getByRole('button', { name: /繼續每日練習/ }).click();
  assert.equal(await page.getByRole('dialog').locator('h2').first().innerText(), fourthTitle);
  assert.equal(await page.getByRole('button', { name: '確認答案', exact: true }).count(), 0);
  assert.equal((await records())[`q:${firstRound[3]}`].value.attempts, beforeFourth + 1);
  await page.getByRole('button', { name: '下一題', exact: true }).click();
  for (let i = 4; i < 8; i++) { await answer(page);await page.getByRole('button', { name: i === 7 ? '完成本輪' : '下一題', exact: true }).click(); }
  assert((await page.getByRole('dialog').innerText()).includes('8題已作答'));await synced(page, testUser);
  saved = await records();assert.equal(saved[key].value.completed, true);
  const dayKey = Object.keys(saved).find(k => k.startsWith('day:'));
  assert.equal(saved[dayKey].value.dailyPractice.attempts, 8);
  assert.equal(saved[dayKey].value.dailyPractice.completed, 1);
  await page.getByRole('button', { name: '繼續下一組練習', exact: false }).click();await synced(page, testUser);
  saved = await records();const secondRound = saved[key].value.questionIds;
  assert.equal(secondRound.length, 8);assert.equal(saved[key].value.round, 2);
  assert(secondRound.every(id => !firstRound.includes(id)));
  await answer(page);await synced(page, testUser);saved = await records();
  assert.equal(saved[dayKey].value.dailyPractice.attempts, 9);
  assert.equal(saved[dayKey].value.dailyPractice.completed, 1);
  await page.getByRole('button', { name: '下一題', exact: true }).click();
  await page.getByRole('button', { name: '直接看解析（不計作答）', exact: true }).click();await synced(page, testUser);
  assert.equal((await records())[dayKey].value.dailyPractice.attempts, 9);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(project, '.sites-runtime/daily-practice-mobile.png') });

  if (!localD1) {
    const otherAccount = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await installApi(otherAccount, 'B');
    const accountPage = await otherAccount.newPage();await accountPage.goto(root, { waitUntil: 'networkidle' });await synced(accountPage, 'B');
    assert.equal(await accountPage.getByRole('button', { name: '開始今日練習', exact: false }).count(), 1);
    assert.equal(rows.B[key], undefined);
    await otherAccount.close();
  }
  assert.deepEqual(errors, []);
  console.log(`PASS ${localD1 ? 'isolated local D1' : 'mocked account API'} mobile daily practice: fixed eight, fourth-question resume, second browser, no duplicate submission, daily totals and next nonrepeating group${localD1 ? '' : ', account isolation'}`);
  passed = true;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) { try { process.kill(-server.pid, 'SIGTERM'); } catch { /* Already exited. */ } }
  await new Promise(resolve => setTimeout(resolve, 300));log.end();
  if (passed) await rm(temp, { recursive: true, force: true });
  else console.error('Daily browser logs:', temp, '\n', (await readFile(path.join(temp, 'server.log'), 'utf8')).slice(-5000));
}
