import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "../../lib/csv";

describe("csvCell", () => {
  it("neutralises formulas", () => {
    expect(csvCell("=1+1")).toBe(`"'=1+1"`);
    expect(csvCell("-5")).toBe(`"'-5"`);
    expect(csvCell("+1")).toBe(`"'+1"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell("\tx")).toBe(`"'\tx"`);
    expect(csvCell("\rx")).toBe(`"'\rx"`);
  });
  it("doubles quotes", () => expect(csvCell('a"b')).toBe('"a""b"'));
  it("leaves plain text unchanged", () => expect(csvCell("Juan Dela Cruz")).toBe('"Juan Dela Cruz"'));
  it("joins rows", () => expect(toCsv([["a", "=b"], ["c", "d"]])).toBe(`"a","'=b"\n"c","d"`));
});
