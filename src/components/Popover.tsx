import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export type PopoverTriggerProps = {
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": "dialog";
};

export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  label,
  align = "end",
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  label: string;
  align?: "start" | "end";
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div className="popover-wrap" ref={wrapRef}>
      {trigger({ onClick: () => onOpenChange(!open), "aria-expanded": open, "aria-haspopup": "dialog" })}
      {open && (
        <div
          className={cx("popover", "open", className)}
          role="dialog"
          aria-label={label}
          style={align === "start" ? { left: 0, right: "auto" } : undefined}
        >
          {typeof children === "function" ? children(() => onOpenChange(false)) : children}
        </div>
      )}
    </div>
  );
}
