import { expect, test } from "vitest";
import { nearestAccent } from "./colors";

test("couleur Google → accent le plus proche", () => {
  expect(nearestAccent("#9a9cff")).toBe("amethyste");
  expect(nearestAccent("#f83a22")).toBe("rutile");
  expect(nearestAccent("#16a765")).toBe("prasiolite");
  expect(nearestAccent("#fad165")).toBe("citrine");
  expect(nearestAccent("#4986e7")).toBe("quartz");
  expect(nearestAccent("n'importe quoi")).toBe("quartz");
});
