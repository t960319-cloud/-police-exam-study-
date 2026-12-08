import fs from 'node:fs';

// Later supplementary source links must not change an earlier cohort's input.
// Restore the three actual raw objects captured before this source-only edit.
const evidence=JSON.parse(fs.readFileSync(new URL('../docs/legal-evidence-2026-12-08-finishupload.json',import.meta.url),'utf8'));
const previous=new Map(evidence.previousRawSourceSnapshots.map(q=>[q.id,q]));
export const questionsBeforeFinishUpload=questions=>questions.map(q=>previous.get(q.id)??q);
