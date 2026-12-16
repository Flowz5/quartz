import { describe, expect, test } from "vitest";
import { toTarget } from "./model";


describe("toTarget", () => {
  test("adresses et recherches", () => {
    expect(toTarget("")).toBeNull();
    expect(toTarget("   ")).toBeNull();
    expect(toTarget("https://x.fr/a")).toEqual({ kind: "url", url: "https://x.fr/a" });
    expect(toTarget("doc.rust-lang.org")).toEqual({ kind: "url", url: "https://doc.rust-lang.org" });
    expect(toTarget("localhost:1420")).toEqual({ kind: "url", url: "https://localhost:1420" });
    expect(toTarget("file:///tmp/x")).toEqual({ kind: "url", url: "file:///tmp/x" });
    expect(toTarget("tauri multiwebview")).toEqual({ kind: "search", query: "tauri multiwebview" });
    expect(toTarget("a.b c")).toEqual({ kind: "search", query: "a.b c" });
  });
});
