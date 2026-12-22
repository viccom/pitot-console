import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type ShellMetaValue = { section: string; title: string };
const ShellMetaContext = createContext<ShellMetaValue>({ section: "", title: "" });
const ShellMetaSetterContext = createContext<((meta: Partial<ShellMetaValue>) => void) | null>(null);

export function ShellMetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMetaState] = useState<ShellMetaValue>({ section: "", title: "" });
  const setMeta = useCallback((next: Partial<ShellMetaValue>) => {
    setMetaState((current) => {
      const updated = { ...current, ...next };
      return updated.section === current.section && updated.title === current.title ? current : updated;
    });
  }, []);
  return (
    <ShellMetaSetterContext.Provider value={setMeta}>
      <ShellMetaContext.Provider value={meta}>{children}</ShellMetaContext.Provider>
    </ShellMetaSetterContext.Provider>
  );
}

export function useShellMeta(): ShellMetaValue {
  return useContext(ShellMetaContext);
}

export function useSetShellMeta(meta: { section?: string; title?: string }) {
  const setMeta = useContext(ShellMetaSetterContext);
  const { section, title } = meta;
  useEffect(() => {
    if (!setMeta) return;
    setMeta({ section, title });
    return () => setMeta({ section: "", title: "" });
  }, [setMeta, section, title]);
}
