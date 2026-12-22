import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  badges,
  description,
  actions,
  titleClassName,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  badges?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  titleClassName?: string;
}) {
  return (
    <div className="page-header">
      <div className="page-heading">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <div className="page-title-row">
          <h1 className={`page-title${titleClassName ? ` ${titleClassName}` : ""}`}>{title}</h1>
          {badges}
        </div>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
