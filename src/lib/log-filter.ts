export type LogFilterKind = "service" | "severity" | "traceId" | "errorsOnly";

export type ParsedLogFilter = {
  service?: string;
  severity?: string;
  severityOp?: string;
  traceId?: string;
  errorsOnly: boolean;
  free: string[];
  canRemove: boolean;
};

const valuePattern = String.raw`(?:"((?:[^"]|"")*)"|'([^']*)'|([^\s()]+))`;

function fieldPattern(field: string): RegExp {
  return new RegExp(String.raw`(?:^|\s)${field}\s*[:=]\s*${valuePattern}(?=\s|$)`, "i");
}

const servicePattern = fieldPattern("service");
const tracePattern = fieldPattern("(?:trace_id|trace)");
const severityPattern = new RegExp(
  String.raw`(?:^|\s)severity\s*(>=|<=|>|<|:|=)\s*${valuePattern}(?=\s|$)`,
  "i",
);
const errorsPattern = /(?:^|\s)errorsOnly(?=\s|$)/i;

function valueFrom(match: RegExpExecArray | null, offset = 1): string | undefined {
  if (!match) return undefined;
  return match[offset]?.replaceAll('""', '"') ?? match[offset + 1] ?? match[offset + 2];
}

function removeMatch(input: string, pattern: RegExp): string {
  return input.replace(pattern, " ");
}

function tidyFilter(input: string): string {
  return input
    .replace(/\s+/g, " ")
    .replace(/^\s*(?:and|or)\s+/i, "")
    .replace(/\s+(?:and|or)\s*$/i, "")
    .trim();
}

function canRemoveFilters(input: string): boolean {
  return !/[()]/.test(input) && !/\bor\b/i.test(input);
}

export function parseLogFilter(input: string): ParsedLogFilter {
  const serviceMatch = servicePattern.exec(input);
  const traceMatch = tracePattern.exec(input);
  const severityMatch = severityPattern.exec(input);
  const severity = valueFrom(severityMatch, 2);
  const severityOp = severityMatch?.[1] === ":" ? "=" : severityMatch?.[1];
  const explicitErrors = errorsPattern.test(input);
  let remainder = input;
  if (serviceMatch) remainder = removeMatch(remainder, servicePattern);
  if (traceMatch) remainder = removeMatch(remainder, tracePattern);
  if (severityMatch) remainder = removeMatch(remainder, severityPattern);
  remainder = removeMatch(remainder, errorsPattern);
  const free = remainder
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token && !["and", "or", "|", "where"].includes(token.toLowerCase()));
  return {
    service: valueFrom(serviceMatch),
    severity,
    severityOp,
    traceId: valueFrom(traceMatch),
    errorsOnly:
      explicitErrors ||
      (Boolean(severityOp) && ["=", ">="].includes(severityOp ?? "") && severity?.toLowerCase() === "error"),
    free,
    canRemove: canRemoveFilters(input),
  };
}

export function removeLogFilter(input: string, kind: LogFilterKind): string {
  if (!canRemoveFilters(input)) return input;
  if (kind === "service") return tidyFilter(removeMatch(input, servicePattern));
  if (kind === "severity") return tidyFilter(removeMatch(input, severityPattern));
  if (kind === "traceId") return tidyFilter(removeMatch(input, tracePattern));
  return tidyFilter(removeMatch(input, errorsPattern));
}
