import type { ReactNode } from "react";

export type NoticeTone = "error" | "success" | "info";

export type NoticeMessage = { tone: NoticeTone; text: string };

const TONE_CLASS: Record<NoticeTone, string> = {
  error: "text-(--danger)",
  success: "text-(--success)",
  info: "text-(--info)",
};

export function Notice({
  tone,
  className = "",
  onRetry,
  children,
}: {
  tone: NoticeTone;
  className?: string;
  onRetry?: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`ui-card flex items-center justify-between gap-3 text-[12px] leading-4 ${TONE_CLASS[tone]} ${className}`}
    >
      <div className="min-w-0">{children}</div>
      {onRetry && (
        <button type="button" className="ui-btn h-8 shrink-0 px-3 text-[12px]" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
