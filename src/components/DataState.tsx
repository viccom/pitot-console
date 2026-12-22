import { CircleNotch, CloudSlash, Tray } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "./Notice";

export function LoadingState({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="data-state" role="status" aria-live="polite">
      <span className="data-state-icon spin" aria-hidden="true">
        <CircleNotch size={22} />
      </span>
      <p className="data-state-text">{label ?? t("common.loading")}</p>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="data-state">
      <span className="data-state-icon" aria-hidden="true">
        <Tray size={24} />
      </span>
      <h2 className="data-state-title">{title}</h2>
      {message && <p className="data-state-text">{message}</p>}
      {action && <div className="data-state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
  action,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="data-state">
      <span className="data-state-icon error" aria-hidden="true">
        <CloudSlash size={24} />
      </span>
      <h2 className="data-state-title">{title ?? t("common.errorTitle")}</h2>
      <p className="data-state-text">{message}</p>
      <div className="data-state-action">
        {onRetry && (
          <button className="btn" type="button" onClick={onRetry}>
            {t("common.retry")}
          </button>
        )}
        {action}
      </div>
    </div>
  );
}

export function InlineProblem({ message }: { message: string }) {
  return (
    <Notice tone="danger" role="alert">
      {message}
    </Notice>
  );
}
