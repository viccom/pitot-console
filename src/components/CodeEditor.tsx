import type { KeyboardEvent } from "react";

export function CodeEditor({
  value,
  onChange,
  ariaLabel,
  minLines = 4,
  placeholder,
  onKeyDown,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  minLines?: number;
  placeholder?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  disabled?: boolean;
}) {
  const lineCount = Math.max(minLines, value.split("\n").length);
  return (
    <div className="code-editor">
      <div className="code-gutter" aria-hidden="true">
        {Array.from({ length: lineCount }, (_, index) => (
          <span key={index}>{index + 1}</span>
        ))}
      </div>
      <textarea
        className="code-input"
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={lineCount}
        disabled={disabled}
      />
    </div>
  );
}
