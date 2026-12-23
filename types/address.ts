export type Place = { code: string; name: string };

/** provinceCode is null for cities outside any province. */
export type CityPlace = Place & { provinceCode: string | null };

export type RegionPlaces = { provinces: Place[]; cities: CityPlace[] };

/** A saved address, as an address form edits it. */
export type SavedAddress = {
  regionCode: string;
  provinceCode: string | null;
  cityCode: string;
  barangayCode: string;
  postalCode: string;
  streetAddress: string;
  landmark: string;
  pin: { lat: number; lng: number };
};
