import { describe, expect, it } from "vitest";
import { buildPsgc } from "../../prisma/psgc-data";

const rows = [
  { code: "1100000000", name: "Region XI (Davao Region)", level: "Reg" },
  { code: "1102400000", name: "Davao del Sur", level: "Prov" },
  { code: "1102403000", name: "City of Digos", level: "City" },
  { code: "1102403001", name: "Aplaya", level: "Bgy" },
  { code: "1102406000", name: "Hagonoy", level: "Mun" },
  { code: "1130700000", name: "City of Davao", level: "City" }, // highly urbanized: no province
  { code: "1300000000", name: "National Capital Region (NCR)", level: "Reg" },
  { code: "1380600000", name: "City of Manila", level: "City" },
  { code: "1380601000", name: "Tondo I/II", level: "SubMun" },
  { code: "1380601001", name: "Barangay 1", level: "Bgy" },
  { code: "1102499001", name: "Orphan", level: "Bgy" },
  { code: "12345", name: "Bad code", level: "Reg" },
];

describe("buildPsgc", () => {
  const d = buildPsgc(rows);

  it("reads regions and provinces", () => {
    expect(d.regions.map((r) => r.code)).toEqual(["1100000000", "1300000000"]);
    expect(d.provinces).toEqual([{ code: "1102400000", regionCode: "1100000000", name: "Davao del Sur" }]);
  });

  it("links cities to their province, or none for independent cities", () => {
    expect(d.cities.find((c) => c.name === "City of Digos")).toMatchObject({ provinceCode: "1102400000", kind: "city" });
    expect(d.cities.find((c) => c.name === "Hagonoy")).toMatchObject({ kind: "municipality" });
    expect(d.cities.find((c) => c.name === "City of Davao")).toMatchObject({ provinceCode: null, regionCode: "1100000000" });
    expect(d.cities.find((c) => c.name === "Tondo I/II")).toMatchObject({ kind: "sub_municipality", provinceCode: null });
  });

  it("links barangays to their city or sub-municipality and skips orphans and bad codes", () => {
    expect(d.barangays).toEqual([
      { code: "1102403001", cityCode: "1102403000", name: "Aplaya" },
      { code: "1380601001", cityCode: "1380601000", name: "Barangay 1" },
    ]);
    expect(d.skipped.map((s) => s.name).sort()).toEqual(["Bad code", "Orphan"]);
  });
});
