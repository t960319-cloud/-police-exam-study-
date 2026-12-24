import { CircleCheck } from "lucide-react";
import type { Essay, Question } from "../lib/study-data";
import { hasCompletedExplanationReview } from "../lib/study-priorities";

export function ExplanationReviewNote({ item }: { item: Question | Essay }) {
  if (!hasCompletedExplanationReview(item)) return null;
  return <section className="notice explanation-review-note" aria-label="詳解補充結果">
    <CircleCheck size={18}/>
    <div><strong>詳解已補完成</strong><p>{item.explanationReview!.note}</p><small>詳解確認日：{item.explanationReview!.checkedAt}。來源或版本未齊之處保留備註。</small></div>
  </section>;
}
