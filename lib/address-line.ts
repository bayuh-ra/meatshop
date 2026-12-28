type AddressParts = { streetAddress: string; barangayName: string; cityName: string; provinceName: string | null; postalCode: string };

/** A saved address written on one line. */
export const addressLine = (a: AddressParts) => [a.streetAddress, a.barangayName, a.cityName, a.provinceName, a.postalCode].filter(Boolean).join(', ');
