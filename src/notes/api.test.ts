import { expect, test } from "vitest";
import { vaultErrorCode, vaultErrorMessage } from "./api";

test("vaultErrorCode lit le code d'une erreur Rust", () => {
  expect(vaultErrorCode({ code: "conflict", message: "x" })).toBe("conflict");
  expect(vaultErrorCode("texte")).toBeNull();
  expect(vaultErrorCode(null)).toBeNull();
});

test("vaultErrorMessage : message Rust ou texte brut", () => {
  expect(vaultErrorMessage({ code: "io", message: "Disque retiré" })).toBe("Disque retiré");
  expect(vaultErrorMessage("oups")).toBe("oups");
});
