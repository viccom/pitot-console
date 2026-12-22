import { Path as PathIcon, PushPin, X } from "@phosphor-icons/react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ToastProvider";
import { cx } from "@/lib/cx";
import {
  clearPinnedInvestigation,
  matchesPinnedInvestigation,
  pinInvestigation,
  usePinnedInvestigation,
} from "@/lib/investigation";
import { useTimeRange } from "@/session/TimeRangeProvider";

export type TrailItem = { label: string; to?: string };
export type CarriedItem = { label: string; active?: boolean; tone?: "default" | "accent" };

export function InvestigationBar({
  trail,
  carried,
  onClear,
}: {
  trail: TrailItem[];
  carried: Array<string | CarriedItem>;
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { range } = useTimeRange();
  const pinned = usePinnedInvestigation();
  const location = useRouterState({
    select: (state) => ({ pathname: state.location.pathname, searchStr: state.location.searchStr }),
  });
  const carriedLabels = carried.map((item) => (typeof item === "string" ? item : item.label));
  const title = trail.at(-1)?.label ?? carriedLabels[0] ?? t("trail.investigation");
  const isPinned = matchesPinnedInvestigation(pinned, location.pathname, location.searchStr, range);
  const togglePin = () => {
    if (isPinned) {
      clearPinnedInvestigation();
      toast(t("trail.unpinnedToast"));
      return;
    }
    pinInvestigation({
      title,
      pathname: location.pathname,
      searchStr: location.searchStr,
      trail: trail.map((item) => item.label),
      carried: carriedLabels,
      range,
    });
    toast(t("trail.pinnedToast"));
  };
  return (
    <div className="investigation-bar" aria-label={t("trail.investigation")}>
      <span className="investigation-label">
        <PathIcon size={14} aria-hidden="true" />
        <span>{t("trail.investigation")}</span>
      </span>
      <div className="investigation-trail">
        {trail.map((item, index) => (
          <span key={`${item.label}-${index}`} className="investigation-step">
            {index > 0 && (
              <span className="trail-arrow" aria-hidden="true">
                ›
              </span>
            )}
            {item.to ? (
              <button type="button" className="trail-node" onClick={() => navigate({ to: item.to as never })}>
                {item.label}
              </button>
            ) : (
              <span className="trail-node current">{item.label}</span>
            )}
          </span>
        ))}
      </div>
      {carried.length > 0 && (
        <div className="investigation-carried">
          <span className="section-hint">{t("trail.carried")}</span>
          {carried.map((item, index) => {
            const normalized = typeof item === "string" ? { label: item, active: index < 2 } : item;
            return (
              <span
                className={`chip${normalized.active ? " active" : ""}`}
                key={`${normalized.label}-${index}`}
              >
                {normalized.label}
              </span>
            );
          })}
          <button
            className={cx("btn sm", isPinned && "primary")}
            type="button"
            onClick={togglePin}
            aria-pressed={isPinned}
          >
            <PushPin size={12} weight={isPinned ? "fill" : "regular"} aria-hidden="true" />
            {isPinned ? t("trail.pinned") : t("trail.pin")}
          </button>
          {onClear && (
            <button className="btn subtle sm" type="button" onClick={onClear}>
              <X size={12} aria-hidden="true" />
              {t("trail.clear")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
