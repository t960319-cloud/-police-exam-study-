import { LoaderCircle } from "lucide-react";

type LegalUpdateStatus = "loading" | "synced" | "offline";

type PendingCountStatusProps = {
  status: LegalUpdateStatus;
  hasData: boolean;
  questionCount: number;
  essayCount: number;
};

export function PendingCountStatus({
  status,
  hasData,
  questionCount,
  essayCount,
}: PendingCountStatusProps) {
  const counts = `${questionCount}題選擇、${essayCount}題申論`;

  if (status === "loading") {
    return (
      <p className="pending-count-status" role="status" aria-live="polite" aria-busy="true">
        <LoaderCircle className="spin" size={15} aria-hidden="true" />
        正在讀取最新待核狀態…
      </p>
    );
  }

  if (status === "offline" && !hasData) {
    return (
      <p className="pending-count-status is-offline" role="status" aria-live="polite">
        暫時無法取得待核數量；連線恢復後將自動更新。
      </p>
    );
  }

  if (status === "offline") {
    return (
      <p className="pending-count-status is-offline" role="status" aria-live="polite">
        目前離線，法規更新使用上次同步資料；待核：{counts}。
      </p>
    );
  }

  return (
    <p className="pending-count-status" role="status" aria-live="polite">
      尚有{counts}待核，集中查看版本疑點。
    </p>
  );
}
