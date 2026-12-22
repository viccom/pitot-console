import type { LogDistributionBucket } from "@/data/demo";

export function DistributionChart({ buckets }: { buckets: LogDistributionBucket[] }) {
  const max = Math.max(1, ...buckets.map((bucket) => bucket.info + bucket.warn + bucket.error));
  return (
    <div className="distribution" aria-hidden="true">
      {buckets.map((bucket, index) => (
        <div className="dist-col" key={index}>
          {bucket.info > 0 && (
            <span className="dist-seg info" style={{ height: `${(bucket.info / max) * 100}%` }} />
          )}
          {bucket.warn > 0 && (
            <span className="dist-seg warn" style={{ height: `${(bucket.warn / max) * 100}%` }} />
          )}
          {bucket.error > 0 && (
            <span className="dist-seg error" style={{ height: `${(bucket.error / max) * 100}%` }} />
          )}
        </div>
      ))}
    </div>
  );
}
