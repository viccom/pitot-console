import { Info } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/session/SessionProvider";

export function PreviewBanner() {
  const { t } = useTranslation();
  const { mode } = useSession();
  if (mode !== "preview") return null;
  return (
    <div className="notice info preview-banner" role="note">
      <span className="icon" aria-hidden="true">
        <Info size={16} />
      </span>
      <div className="preview-banner-copy">
        <strong>{t("shell.previewTitle")}</strong>
        <span>{t("shell.previewBody")}</span>
      </div>
      <a className="btn sm" href="/login">
        {t("shell.previewAction")}
      </a>
    </div>
  );
}
