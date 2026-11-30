export const CATEGORIES = {
  break_and_enter: { label: "Break-ins" },
  theft_from_vehicle: { label: "Theft from vehicles" },
  vehicle_theft: { label: "Vehicle theft" },
  theft: { label: "Other theft" },
  robbery: { label: "Robbery" },
  violence: { label: "Violent crime" },
  weapons: { label: "Weapons offences" },
  property_damage: { label: "Property damage and arson" },
  collision: { label: "Traffic collisions" },
  driving_offence: { label: "Impaired or dangerous driving" },
  recovered_vehicle: { label: "Recovered stolen vehicles" },
  routine_check: { label: "Routine checks and records", hiddenByDefault: true },
  other: { label: "Other" },
} as const satisfies Record<string, { label: string; hiddenByDefault?: boolean }>;

export type CategoryId = keyof typeof CATEGORIES;
