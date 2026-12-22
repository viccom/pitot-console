export type BarListItem = { label: string; value: number; display: string; baseline?: number };

export function BarList({ rows }: { rows: BarListItem[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="bar-list">
      {rows.map((row, index) => {
        const width =
          row.baseline !== undefined ? Math.max(0, row.value * 100) : Math.max(3, (row.value / max) * 100);
        const colorClass = index % 4 === 0 ? "" : ` c${(index % 4) + 1}`;
        return (
          <div className="bar-row" key={`${row.label}-${index}`}>
            <span className="mono truncate" title={row.label}>
              {row.label}
            </span>
            <div className={`bar-track${row.baseline !== undefined ? " has-baseline" : ""}`}>
              <div className={`bar-fill${colorClass}`} style={{ width: `${width}%` }} />
              {row.baseline !== undefined && (
                <span
                  className="bar-baseline"
                  style={{ left: `${Math.round(row.baseline * 100)}%` }}
                  title={`baseline ${Math.round(row.baseline * 100)}%`}
                />
              )}
            </div>
            <span className="bar-value">{row.display}</span>
          </div>
        );
      })}
    </div>
  );
}
