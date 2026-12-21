# P24｜慰問分流適用補正、加給缺件狀態同步

從 GitHub `a3e79a7` 接續，保留其他作業的登入驗收接手紀錄。GitHub／Sites 原始碼已核對：Sites 為 `880b61d`、v73、公開且 active，是本機來源祖先，沒有覆蓋並行提交。本批不發布、不操作學習紀錄。

## 本批實際改動

1. **`investigation110_26` 四選項適用補正**。原解析多以特定犯罪被害保護官服務的死亡、重傷害及重大傷亡條件比較各選項，可能把特定服務範圍當成全部慰問資格。沿用既存警專公開115年手冊，讀 PDF 第13頁（原印11）：第75點要求受傷儘速救護，第80點處理重大傷亡關懷，第81點另列其他暴力犯罪、重大／住宅竊盜及特定財損詐欺的慰問分流。因此不因沒有重大傷亡就概括排除強盜等案件的其他慰問。四項解析分別說明可證範圍；**110官方C、真假及全部原文／給分保持**。110十日期限及115所引《刑案處理作業程序》仍缺，沒有核清此題。
2. **`law113-inner-19` 同步已取得原件的狀態**。P23已讀113行政院函與完整危險職務加給表，但題目的 `currentAnswer` 仍沿用「完整表附件未取得」的較早文字。本次只修正這個矛盾，保留B技術加給資格／名稱承接及115適用沿革的真正缺口；消防火調續領不外推至所有刑案採證者。原官方B或C任一均給分、單選及四項解析保持。不把P23成果重計為本批新研究。

以上是 **2題、4個選項解析及1項缺件狀態補正**。整理事件89→90；**新增整題核清0，Git仍83選擇／4申論**。正式v73仍85／4，Git交付不等於上線。

## 沿用原件及年代

- [警專公開115年偵查犯罪手冊第75、80、81點](https://crime.tpa.edu.tw/app/index.php?Action=downloadfile&file=MXhJelg5YUJjalIzWEx5c3JvZFJiNjlsUFRna1JNYitCM0JQb3pSNE9SaUpRbFR3dUpVcTByM2FXcUJxRGZabEFDMW1pRk41NDBsKy80RFZQZlNsRXlsVUgrSVRZWEE2WlBKeEFISDFaQms9&fname=RTcwK3dOSmFwdnlqVzFTUXRPZlM4aDFnQWFqeVUxNUNCSmRKdTdYb05HV1lEZDdKbkJWcTNqMEwwRlNXcEROSjFQM3Bjbkg1QlhKMEdCUmsxQm4wS1FKUVM4T25HczJaRlEvQTAvMzgyd1FwVkIvaUUyRndPbVR5Y1FCeDlXUVo=&cg=968#page=13)：原取得UTC為2026-11-23T13:04:48.350653+00:00，SHA `d94a126e781162ca142a9fc462f80a101f2c3a8d7ed3e718cbed132b581af658`；本次存本hash一致，不重新下載、不算新法源。這是115主文，不能回填110的門檻。
- [司法改革平台被害保護分工](https://judicialreform.gov.tw/Resolutions/Form/?fn=2&oid=5&sn=2-1)：原取得UTC為2026-12-06T07:00:02.016985+00:00，SHA `f4ddfd1776ba73ab09595b773eacbe69024ab3388d9d7abe4658a92bf33b8da4`。頁首112-05-11及文中107方案／108研究背景分記，不把頁面日期當所有制度施行日；此頁只用來界定特定服務，不能代慰問期限原件。
- 加給沿用[P23原函及完整表](legal-review-2026-12-21-p23.md)，不新宣稱本次下載PDF或核清115資格。

## 已試及停止路徑

- **慰問兩題 `investigation110_26`／`110_40`**：循Muse既有105立院文書URL直接取原件，回403 HTML「Host Forbidden」，不是PDF；沒有採用摘要作本次已讀原件，也不推定文書不存在。正常警察法規庫「未破案件」查詢四類均0，保存表單、欄位與回應。`110_40`不重做前批已修的C，保持不變。
- **背心 `investigation110_08`**：此前全名搜尋已記錄；本次補正常表單POST「刑警背心」，四類均0，110當期著用規則仍缺。停止這組索引，不換詞重送。
- **查贓 `investigation115_18`**：正常POST「查贓」回名稱0、條文3、函令0、地方6。已讀6個地方目錄題名；均為組織／獎金或交通自治規範，不是查贓作業規定，未取無關全文。B下網期限、C分局收件分工、D每月次數仍缺。
- Google Drive技能只查上述三種規範的PDF／Word檔名，metadata結果0，沒有讀私人文件、擴大搜尋或重試此前備勤檔名。

全部URL、原UTC、回應SHA、保存本文、查詢欄位及原件採否見[本批證據](legal-research-2026-12-21-p24-evidence.json)。公開表單暫時CSRF值遮蔽；原始回應與遮蔽後保存本文的hash分列，不混稱同一位元檔。

## 驗收與下一步

[全量稽核](legal-review-2026-12-21-p24-audit.json)通過：89歷史事件、1009項原始資料、910選擇每題16種作答組合、其餘1007項及來源存本均保持。既有 `check-curated-updates.mjs`、`check-legal-updates.mjs`、最終 `pnpm build`、JSON／文件連結及diff檢查通過。初次整理事件檢查抓到新增事件漏時間欄位，已補 `createdAt` 並重驗及重建；沒有改檢查規則放行。未重跑帳號寫入或無關功能測試。

P27已完成：既存司法改革平台原HTML hash相符，共56個連結，無《刑案處理作業程序》或慰問附件候選；0新HTTP，停止本輪慰問支線。全部連結及採否補存於同一證據檔，不重跑搜尋。

[原件補件清單](legal-originals-needed-2026-12-18.md)已同步：113完整危險表／行政院函不再列作未取得，補慰問、背心及查贓精確條點與未寄送的索件草稿。下一P28先核既存來源索引中115「附件十三對質筆錄」有無尚未試的實際官方附件連結；已讀主文117點與已試附件入口不重跑，有新原件才核四步驟，沒有就保留待件。其他題依逐題總表未試的直接缺件獨立續作；學習資料與雲端舊版本不動，登入驗收仍交接手作業。
