'use client';

import { useFormContext, useWatch } from 'react-hook-form';
import type { AddressFormValues } from '@/schema/address';
import type { Place } from '@/types/address';
import { useBarangays, useRegionPlaces, useRegions } from '@/hooks/use-places';
import { errorMessage } from '@/lib/api-client';
import { InputField } from './input-field';
import { SelectField } from './select-field';

/** Province choice for cities that belong to none. */
export const NO_PROVINCE = 'none';

const toOptions = (places: Place[] = []) => places.map((p) => ({ value: p.code, label: p.name }));

/** Region → province → city → barangay, street, postal code and landmark, inside a form that uses addressFormSchema. */
export function AddressFields() {
  const { control, setValue } = useFormContext<AddressFormValues>();
  const [region, province, city] = useWatch({ control, name: ['regionCode', 'provinceCode', 'cityCode'] });
  const regions = useRegions();
  const places = useRegionPlaces(region);
  const barangays = useBarangays(city);
  const error = regions.error ?? places.error ?? barangays.error;

  const { provinces = [], cities = [] } = places.data ?? {};
  // NCR has no provinces, so its cities show right away.
  const hasProvinces = provinces.length > 0;
  const cityOptions = hasProvinces ? cities.filter((c) => (c.provinceCode ?? NO_PROVINCE) === province) : cities;
  const provinceOptions = [
    ...toOptions(provinces),
    ...(cities.some((c) => !c.provinceCode) ? [{ value: NO_PROVINCE, label: 'None (independent city)' }] : []),
  ];

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField<AddressFormValues>
          name="regionCode"
          label="Region"
          options={toOptions(regions.data?.regions)}
          isRequired
          onPick={() => {
            setValue('provinceCode', '');
            setValue('cityCode', '');
            setValue('barangayCode', '');
          }}
        />
        {(!places.data || hasProvinces) && (
          <SelectField<AddressFormValues>
            name="provinceCode"
            label="Province"
            options={provinceOptions}
            isRequired
            isDisabled={!places.data}
            onPick={() => {
              setValue('cityCode', '');
              setValue('barangayCode', '');
            }}
          />
        )}
        <SelectField<AddressFormValues>
          name="cityCode"
          label="City / Municipality"
          options={toOptions(cityOptions)}
          isRequired
          isDisabled={!cityOptions.length}
          onPick={() => setValue('barangayCode', '')}
        />
        <SelectField<AddressFormValues>
          name="barangayCode"
          label="Barangay"
          options={toOptions(barangays.data?.barangays)}
          isRequired
          isDisabled={!barangays.data}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
        <InputField<AddressFormValues> name="streetAddress" label="Building no. and street" isRequired autoComplete="off" />
        <InputField<AddressFormValues>
          name="postalCode"
          label="Postal code"
          description="e.g. 8002"
          isRequired
          autoComplete="off"
          inputMode="numeric"
          maxLength={4}
        />
      </div>
      <InputField<AddressFormValues> name="landmark" label="Landmark (optional)" autoComplete="off" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
    </>
  );
}
