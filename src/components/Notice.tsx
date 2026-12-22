import { CheckCircle, Info, Warning, XCircle } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export type NoticeTone = "info" | "warning" | "danger" | "success" | "";

export function Notice({
  tone = "",
  children,
  role,
  className,
}: {
  tone?: NoticeTone;
  children: ReactNode;
  role?: "alert" | "status" | "note";
  className?: string;
}) {
  const Icon =
    tone === "danger" ? XCircle : tone === "success" ? CheckCircle : tone === "warning" ? Warning : Info;
  return (
    <div className={cx("notice", tone, className)} role={role ?? (tone === "danger" ? "alert" : undefined)}>
      <span className="icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="notice-content">{children}</div>
    </div>
  );
}
