import type { Cell, Frame } from "@/api/types";
import { useTranslation } from "react-i18next";
import { formatCellValue, frameRows } from "@/lib/frame";
import { shortId } from "@/lib/format";

export function FrameTable({
  frame,
  rows,
  highlightErrors = true,
  className,
}: {
  frame: Frame;
  rows?: Array<Record<string, Cell>>;
  highlightErrors?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const data = rows ?? frameRows(frame);

  if (data.length === 0) {
    return <div className="data-state small">{t("table.noRows")}</div>;
  }

  return (
    <div className="result-table-wrap">
      <table className={`data-table${className ? ` ${className}` : ""}`}>
        <thead>
          <tr>
            {frame.columns.map((column) => (
              <th key={column.name}>{column.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {frame.columns.map((column) => {
                const value = row[column.name] ?? null;
                const numeric = typeof value === "number" ? value : Number(value);
                const isErrorColumn = /error/i.test(column.name);
                const isTraceColumn = /trace_id/i.test(column.name);
                return (
                  <td key={column.name}>
                    {isErrorColumn && highlightErrors && Number.isFinite(numeric) ? (
                      <span
                        className={`badge ${numeric > 9 ? "danger" : numeric > 0 ? "warning" : "success"}`}
                      >
                        {formatCellValue(value, column)}
                      </span>
                    ) : isTraceColumn && typeof value === "string" && value.length > 16 ? (
                      <span className="mono" title={value}>
                        {shortId(value)}
                      </span>
                    ) : (
                      <span
                        className={column.type === "number" || column.type === "time" ? "mono" : undefined}
                      >
                        {formatCellValue(value, column)}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
