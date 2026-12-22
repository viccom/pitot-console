import { describe, expect, it } from "vitest";
import base from "./resources.json";
import { extra } from "./extra";

type Bundle = Record<string, string>;

function bundle(language: "zh" | "en"): Bundle {
  return { ...(base[language] as Bundle), ...(extra[language] as Bundle) };
}

function baseKey(key: string): string {
  return key.replace(/_(one|other)$/, "");
}

describe("i18n resources", () => {
  it("keeps zh and en translation keys in sync", () => {
    const zhKeys = new Set(Object.keys(bundle("zh")).map(baseKey));
    const enKeys = new Set(Object.keys(bundle("en")).map(baseKey));
    expect([...zhKeys].sort()).toEqual([...enKeys].sort());
  });

  it("provides non-empty strings for every key", () => {
    for (const language of ["zh", "en"] as const) {
      for (const [key, value] of Object.entries(bundle(language))) {
        expect(value.trim(), `${language}:${key}`).not.toBe("");
      }
    }
  });

  it("defines complete plural forms where keys are pluralized", () => {
    for (const language of ["zh", "en"] as const) {
      const keys = Object.keys(bundle(language));
      const pluralBases = new Set(keys.filter((key) => /_(one|other)$/.test(key)).map(baseKey));
      for (const key of pluralBases) {
        if (language === "en") {
          expect(keys, `en:${key}_one`).toContain(`${key}_one`);
          expect(keys, `en:${key}_other`).toContain(`${key}_other`);
        } else {
          expect(keys, `zh:${key}_other`).toContain(`${key}_other`);
        }
      }
    }
  });
});
