export function rangeMinutes(range: string): number {
  switch (range) {
    case "15m":
      return 15;
    case "1h":
      return 60;
    case "6h":
      return 360;
    case "24h":
      return 1440;
    case "7d":
      return 10080;
    default:
      return 60;
  }
}

export function rangeWindow(range: string, now = Date.now()): { from: string; to: string } {
  return {
    from: new Date(now - rangeMinutes(range) * 60_000).toISOString(),
    to: new Date(now).toISOString(),
  };
}
