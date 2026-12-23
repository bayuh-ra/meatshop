'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { Place, RegionPlaces } from '@/types/address';

/** Place lists almost never change, so each is loaded once. */
function usePlaces<T>(query: string, enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.places, query],
    queryFn: () => apiFetch<T>(`/api/places${query}`),
    enabled,
    staleTime: Infinity,
  });
}

export const useRegions = () => usePlaces<{ regions: Place[] }>('');
export const useRegionPlaces = (regionCode: string) => usePlaces<RegionPlaces>(`?region=${regionCode}`, !!regionCode);
export const useBarangays = (cityCode: string) => usePlaces<{ barangays: Place[] }>(`?city=${cityCode}`, !!cityCode);
