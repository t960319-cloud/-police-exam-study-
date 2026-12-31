"use client";
import { useState } from "react";
import type { useStudyStore } from "../lib/study-store";
import { isObject } from "../lib/study-records";
import { DAILY_PRACTICE_KEY, readDailyPractice } from "../lib/daily-practice";
import type { HistoryEntry } from "../lib/study-sync";
import { ALL_QUESTIONS, ALL_ESSAYS } from "../lib/past-exams";
import { LAWS, UPDATE_TASKS } from "../lib/study-data";

type Store = ReturnType<typeof useStudyStore>;
const date = (stamp: number) => new Intl.DateTimeFormat("zh-TW", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Taipei" }).format(stamp);
const versionDate = (stamp: number) => `${date(stamp)}.${String(stamp % 1000).padStart(3, "0")}`;
function title(key: string) {
  if (key === DAILY_PRACTICE_KEY) return "每日練習進度";
  const [kind, id] = key.split(":");
  if (kind === "day") return `${id} 每日安排`;
  return [...ALL_QUESTIONS, ...ALL_ESSAYS, ...LAWS, ...UPDATE_TASKS].find(item => item.id === id)?.title ?? ({ q: "題目紀錄", essay: "申論草稿", law: "法條熟悉度", custom: "自建題目", settings: "個人設定", update: "查證筆記" }[kind] ?? "學習紀錄");
}
const names: Record<string, string> = { intro: "前言", allocation: "依配分分段", basis: "法律依據", analysis: "要件／措施／程序", conclusion: "結語", checks: "自評勾選", note: "筆記", status: "掌握狀態", attempts: "作答次數", correct: "答對次數", bookmarked: "收藏", wrong: "曾答錯", lastAnswer: "最近答案", lastAnswers: "最近答案", lastDate: "最近練習日", nextReview: "下次複習日", tasks: "完成安排", seconds: "專注秒數", questions: "練習題目", essays: "練習申論", date: "日期", reference: "文號", completed: "已完成查證", title: "題目標題", stem: "題幹" };
const kinds: Record<string, string> = { q: "選擇題", essay: "申論草稿", law: "法條熟悉度", day: "每日安排", update: "查證筆記", custom: "自建題目", settings: "個人設定" };
const label = (key: string) => `${kinds[key.split(":")[0]] ?? "學習紀錄"}・${title(key)}`;
function preview(value: unknown) {
  const daily = readDailyPractice(value);
  if (daily) {
    const id = daily.questionIds[daily.index];
    const question = ALL_QUESTIONS.find(item => item.id === id)?.title ?? id;
    const answered = Object.values(daily.answers).filter(answer => answer.answered).length;
    return `${daily.startedOn}・第${daily.round}組・${daily.completed ? "已完成" : `第${daily.index + 1}/${daily.questionIds.length}題：${question}`}\n已作答：${answered}題`;
  }
  if (typeof value === "string") return ({ mastered: "已掌握", unseen: "尚未練習", review: "待複習", verify: "需要查證" }[value] ?? value);
  if (!isObject(value)) return "無紀錄";
  const fields = Object.entries(value).filter(([key]) => names[key]).map(([key, value]) => `${names[key]}：${Array.isArray(value) ? value.join("、") : typeof value === "boolean" ? value ? "是" : "否" : String(value ?? "")}`);
  if (isObject(value.dailyPractice)) fields.push(`每日練習：作答${value.dailyPractice.attempts}次、答對${value.dailyPractice.correct}次、完成${value.dailyPractice.completed}組`);
  return fields.join("\n") || "個人學習紀錄";
}
function excerpt(value: unknown) {
  const text = isObject(value) && typeof value.note === "string" ? `筆記：${value.note || "（空白）"}` : preview(value);
  const compact = text.replace(/\s+/g, " ");
  return compact.length > 100 ? `${compact.slice(0, 100)}…` : compact;
}
export function StudyProtection({ store, preferredKey, onRecordSelected }: { store: Store; preferredKey?: string; onRecordSelected?: (key: string) => void }) {
  const keys = Object.keys(store.records).sort((a, b) => store.records[b].updatedAt - store.records[a].updatedAt || a.localeCompare(b));
  const initialKey = preferredKey && keys.includes(preferredKey) ? preferredKey : keys.find(key => !/^(day|settings):/.test(key)) ?? keys[0] ?? "";
  const [selected, setSelected] = useState(() => initialKey);
  const [history, setHistory] = useState<{ key: string; versions: HistoryEntry[] } | null>(null);
  const [message, setMessage] = useState<{ key: string; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const selectedKey = keys.includes(selected) ? selected : initialKey;
  const versions = history?.key === selectedKey ? history.versions : [];
  const exportLegacy = () => {
    const blob = new Blob([JSON.stringify({ version: 1, records: store.legacyRecords() }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "police-study-unassigned-backup.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return <section className="study-protection">
    <h3>帳號與資料保護</h3>
    <p>{store.user ? `目前使用：${store.user.displayName}。學習紀錄與待同步資料依帳號分開保存。` : "目前尚未登入，編輯僅保存在此裝置，不會自動轉入之後登入的帳號。"}</p>
    {store.user?.mode === "account" ? <a className="text-button" href="/signout-with-chatgpt?return_to=%2F" target="_top" onClick={() => store.lock()}>登出並關閉目前紀錄</a> : <a className="text-button" href="/signin-with-chatgpt?return_to=%2F" target="_top" onClick={() => store.lock()}>登入帳號</a>}
    {store.legacyAvailable && <div className="notice warning"><div><strong>找到舊版未綁定帳號的紀錄</strong><p>這些資料尚未歸入目前帳號。請先匯出核對，確認屬於自己後，再使用上方備份匯入。</p><button className="button secondary" onClick={exportLegacy}>匯出舊版本機紀錄</button></div></div>}
    {Object.entries(store.conflicts).map(([key, conflict]) => <article className="sync-conflict" key={key}>
      <h4>{title(key)}：有兩份不同修改</h4>
      <p>兩份內容均已保留，請比較後選擇。你也可以先匯出完整備份。</p>
      <details open><summary>我的版本・{date(conflict.local.updatedAt)}</summary><pre>{preview(conflict.local.value)}</pre></details>
      <details open><summary>其他裝置版本{conflict.remote ? `・${date(conflict.remote.updatedAt)}` : "・目前沒有紀錄"}</summary><pre>{preview(conflict.remote?.value)}</pre></details>
      <div className="heading-actions"><button className="button primary" onClick={() => store.resolveConflict(key, "local")}>保留我的版本</button><button className="button secondary" onClick={() => store.resolveConflict(key, "remote")}>採用其他裝置版本</button></div>
    </article>)}
    <h3>版本還原</h3><p>已同步紀錄保留最近20個雲端舊版本，此裝置另保留最近20次修改。還原會建立一筆新修改，仍會檢查多裝置衝突。刪除雲端舊版本不會刪除此裝置的本機副本。</p>
    {keys.length ? <><p>優先選擇本次編輯的內容；重新開站時選擇最近修改的題目、申論或法條。每日安排仍可從選單選取。</p>
      <label>選擇學習紀錄<select aria-label="選擇還原紀錄" value={selectedKey} onChange={e => { setSelected(e.target.value); onRecordSelected?.(e.target.value); setHistory(null); setMessage(null); }}>{keys.map(key => <option key={key} value={key}>{label(key)}（{key}）</option>)}</select></label>
      <div className="restore-record-context" aria-label="目前選擇的還原紀錄"><strong>{label(selectedKey)}</strong><p>最近修改：{date(store.records[selectedKey].updatedAt)}</p><p>目前內容：{excerpt(store.records[selectedKey].value)}</p></div>
      <button className="button secondary" disabled={loading} onClick={async () => { const key = selectedKey; setSelected(key); setLoading(true); setHistory(null); setMessage(null); try { const result = await store.loadHistory(key); setHistory({ key, versions: result }); if (!result.length) setMessage({ key, text: "這筆紀錄尚無可還原的舊版本。" }); } catch { const cached: HistoryEntry[] = store.cachedHistory(key).map(entry => ({ ...entry, source: "local" })); setHistory({ key, versions: cached }); setMessage({ key, text: cached.length ? "雲端版本暫時無法讀取，目前顯示此裝置保留的版本；還原後將在恢復連線時同步。" : "雲端版本暫時無法讀取，此裝置也沒有保留的舊版本，請恢復連線後重試。" }); } finally { setLoading(false); } }}>{loading ? "處理中…" : "查看可還原版本"}</button>
      {versions.map((version, index) => <details className="study-history-version" key={`${history!.key}-${version.source}-${version.updatedAt}-${index}`} data-version-source={version.source} data-version-updated-at={version.updatedAt}>
        <summary>{version.source === "cloud" ? "雲端舊版本" : "本機版本"}・{versionDate(version.updatedAt)}<small>{excerpt(version.value)}</small></summary>
        <p>{label(history!.key)}（{history!.key}）</p><pre>{preview(version.value)}</pre>
        <div className="heading-actions">
          <button className="button secondary" disabled={loading} onClick={() => { const key = history!.key; store.put(key, version.value); setMessage({ key, text: "已套用選取內容，等待同步；原內容仍可由版本紀錄找回。" }); }}>還原這個版本</button>
          {version.source === "cloud" && <button className="button secondary" disabled={loading} onClick={async () => {
            const key = history!.key;
            if (!window.confirm(`確定刪除這筆雲端舊版本？\n${label(key)}（${key}）\n${versionDate(version.updatedAt)}\n此裝置的本機副本不會刪除。`)) return;
            setLoading(true); setMessage(null);
            try {
              await store.deleteCloudVersion(key, version.updatedAt);
              setHistory(current => current?.key === key ? { ...current, versions: current.versions.filter(item => item.source !== "cloud" || item.updatedAt !== version.updatedAt) } : current);
              setMessage({ key, text: "已刪除選取的雲端舊版本；本機副本仍會保留。" });
            } catch (error) { setMessage({ key, text: `刪除失敗：${error instanceof Error ? error.message : "請稍後重試。"}` }); }
            finally { setLoading(false); }
          }}>刪除雲端舊版本</button>}
        </div>
      </details>)}</> : <p>累積學習紀錄後即可查看版本。</p>}
    {message?.key === selectedKey && <p role="status">{message.text}</p>}
  </section>;
}
