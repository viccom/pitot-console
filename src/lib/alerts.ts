const knownVariables = ["error_rate", "call_error_rate", "p50", "p95", "throughput", "log_count"];
const ignoredIdentifiers = new Set([
  "and",
  "or",
  "not",
  "in",
  "true",
  "false",
  "null",
  "baseline",
  "if",
  "else",
  "len",
  "size",
  "has",
  "duration",
]);

export function expressionVariables(expression: string): string[] {
  const cleaned = expression.replace(/\/\/[^\r\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, " ");
  const found = new Set<string>();
  for (const identifier of cleaned.matchAll(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g)) {
    const name = identifier[0];
    if (ignoredIdentifiers.has(name.toLowerCase())) continue;
    if (
      knownVariables.includes(name) ||
      name.endsWith("_delta") ||
      name.endsWith("_rate") ||
      name.startsWith("p")
    ) {
      found.add(name);
    }
  }
  return [...found];
}

export function percentMistake(
  expression: string,
): { variable: string; threshold: number; fraction: string; alwaysTrue: boolean } | undefined {
  const code = expression.replace(/\/\/[^\r\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (token) =>
    token.startsWith("//") ? " " : '""',
  );
  const rate = /\b(call_error_rate|error_rate)\b/.source;
  const operator = /([<>]=?|[!=]=)/.source;
  const number = /(?<![\w.])-?(?:0[xX][\da-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)[uU]?(?![\w.])/
    .source;
  const comparisons = new RegExp(
    `${rate}\\s*${operator}\\s*(${number})|(${number})\\s*${operator}\\s*${rate}`,
    "g",
  );
  for (const [, leftRate, leftOp, rightNumber, leftNumber, rightOp, rightRate] of code.matchAll(
    comparisons,
  )) {
    const variable = leftRate ?? rightRate;
    const threshold = Number((rightNumber ?? leftNumber).replace(/[uU]$/, ""));
    if (valueIsAboveOne(threshold)) {
      const op = leftOp ?? rightOp;
      const alwaysTrue = op === "!=" || (leftRate ? op.startsWith("<") : op.startsWith(">"));
      return {
        variable,
        threshold,
        fraction: Number((threshold / 100).toPrecision(15)).toString(),
        alwaysTrue,
      };
    }
  }
  return undefined;
}

function valueIsAboveOne(value: number): boolean {
  return Number.isFinite(value) && value > 1;
}

export const alertExpressionTemplates = [
  "error_rate > 0.05 && throughput > 10",
  "p95 > 700",
  "throughput < baseline * 0.6",
  "log_count > 100",
];
