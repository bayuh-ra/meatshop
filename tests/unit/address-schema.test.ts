import { describe, expect, it } from 'vitest';
import { addressFormSchema, addressSchema } from '../../schema/address';

const base = { barangayCode: '1102403001', postalCode: '8002', streetAddress: 'Rizal Ave', pin: { lat: 6.7497, lng: 125.3572 } };
const errorsOf = (over: Record<string, unknown>) => addressSchema.safeParse({ ...base, ...over }).error?.flatten().fieldErrors ?? {};

describe('addressSchema', () => {
  it('trims the text and stores an empty landmark as nothing', () => {
    const v = addressSchema.parse({ ...base, streetAddress: ' Rizal Ave ', landmark: ' ' });
    expect(v.streetAddress).toBe('Rizal Ave');
    expect(v.landmark).toBeUndefined();
  });

  it.each(['800', '80022', '80a2', ''])('refuses the postal code "%s"', (postalCode) => {
    expect(errorsOf({ postalCode })).toHaveProperty('postalCode');
  });

  it.each([undefined, null])('asks for the pin when it is %s', (pin) => {
    expect(errorsOf({ pin }).pin).toEqual(['Place the pin on the map']);
  });

  it.each([
    { lat: 0, lng: 0 },
    { lat: 125.3572, lng: 6.7497 },
    { lat: 35.6, lng: 139.7 },
  ])('refuses a pin outside the Philippines: %o', (pin) => {
    expect(errorsOf({ pin }).pin).toEqual(['The pin must be in the Philippines']);
  });

  it('refuses a missing street and barangay', () => {
    expect(errorsOf({ streetAddress: ' ', barangayCode: '' })).toMatchObject({
      streetAddress: expect.any(Array),
      barangayCode: expect.any(Array),
    });
  });
});

describe('addressFormSchema', () => {
  it('needs a region and a city, but not a province (NCR has none)', () => {
    const fields = addressFormSchema.safeParse({ ...base, regionCode: '', cityCode: '' }).error?.flatten().fieldErrors ?? {};
    expect(Object.keys(fields).sort()).toEqual(['cityCode', 'regionCode']);
  });
});
