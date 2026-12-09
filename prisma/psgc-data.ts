// Turns rows of the PSA PSGC publication datafile into rows for the psgc_* tables.
// Codes are the 10-digit PSGC: RR PPP MM BBB (region, province, city/municipality, barangay).

export type PsgcLevel = "Reg" | "Prov" | "Dist" | "City" | "Mun" | "SubMun" | "SGU" | "Bgy";
export type RawPsgcRow = { code: string; name: string; level: string };

export type PsgcData = {
  regions: { code: string; name: string }[];
  provinces: { code: string; regionCode: string; name: string }[];
  cities: { code: string; regionCode: string; provinceCode: string | null; name: string; kind: "city" | "municipality" | "sub_municipality" }[];
  barangays: { code: string; cityCode: string; name: string }[];
  skipped: { code: string; name: string; reason: string }[];
};

const pad = (prefix: string) => prefix.padEnd(10, "0");

export function buildPsgc(rows: RawPsgcRow[]): PsgcData {
  const out: PsgcData = { regions: [], provinces: [], cities: [], barangays: [], skipped: [] };
  const clean = rows
    .map((r) => ({ code: r.code.trim(), name: r.name.trim(), level: r.level.trim() }))
    .filter((r) => r.code && r.name);

  const regionCodes = new Set<string>();
  const provinceCodes = new Set<string>();
  const cityCodes = new Set<string>();

  // Pass 1: regions and provinces (NCR districts count as provinces).
  for (const r of clean) {
    if (!/^\d{10}$/.test(r.code)) { out.skipped.push({ ...r, reason: "not a 10-digit code" }); continue; }
    if (r.level === "Reg") { out.regions.push({ code: r.code, name: r.name }); regionCodes.add(r.code); }
  }
  for (const r of clean) {
    if ((r.level === "Prov" || r.level === "Dist") && /^\d{10}$/.test(r.code)) {
      const regionCode = pad(r.code.slice(0, 2));
      if (!regionCodes.has(regionCode)) { out.skipped.push({ ...r, reason: "region not found" }); continue; }
      out.provinces.push({ code: r.code, regionCode, name: r.name });
      provinceCodes.add(r.code);
    }
  }
  // Pass 2: cities, municipalities, special geographic areas, then sub-municipalities.
  const cityLike = (level: string) => level === "City" || level === "Mun" || level === "SGU";
  for (const pass of [cityLike, (l: string) => l === "SubMun"]) {
    for (const r of clean) {
      if (!pass(r.level) || !/^\d{10}$/.test(r.code)) continue;
      const regionCode = pad(r.code.slice(0, 2));
      if (!regionCodes.has(regionCode)) { out.skipped.push({ ...r, reason: "region not found" }); continue; }
      // Independent cities (NCR, highly urbanized) have no province: their 5-digit prefix is not a province.
      const provinceCode = provinceCodes.has(pad(r.code.slice(0, 5))) ? pad(r.code.slice(0, 5)) : null;
      const kind = r.level === "City" ? "city" : r.level === "SubMun" ? "sub_municipality" : "municipality";
      out.cities.push({ code: r.code, regionCode, provinceCode, name: r.name, kind });
      cityCodes.add(r.code);
    }
  }
  // Pass 3: barangays belong to the city/municipality (or sub-municipality) sharing their 7-digit prefix.
  for (const r of clean) {
    if (r.level !== "Bgy" || !/^\d{10}$/.test(r.code)) continue;
    const cityCode = pad(r.code.slice(0, 7));
    if (!cityCodes.has(cityCode)) { out.skipped.push({ ...r, reason: "city/municipality not found" }); continue; }
    out.barangays.push({ code: r.code, cityCode, name: r.name });
  }
  return out;
}
