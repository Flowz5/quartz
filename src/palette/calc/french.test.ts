import { expect, test } from "vitest";
import { toMathjs } from "./french";

test.each([
  ["5 km en miles", "5 km to miles"],
  ["4,5*2", "4.5*2"],
  ["max(3;7)", "max(3,7)"],
  ["2 heures en minutes", "2 hours to minutes"],
  ["1,5 Go en Mo", "1.5 GB to MB"],
  ["100 °C en °F", "100 degC to degF"],
  ["10 cm en pouces", "10 cm to inch"],
  ["3 jours en heures", "3 days to hours"],
  ["12*4.5+3", "12*4.5+3"],
])("%s → %s", (fr, out) => expect(toMathjs(fr)).toBe(out));
