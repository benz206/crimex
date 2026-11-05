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
  children,
}: {
  tone: NoticeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`ui-card text-[11px] leading-4 ${TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </div>
  );
}
