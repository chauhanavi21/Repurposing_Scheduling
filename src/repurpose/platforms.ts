export const platformIds = ["linkedin", "x", "newsletter"] as const;
export type Platform = (typeof platformIds)[number];

export const platforms = {
  linkedin: { label: "LinkedIn", limit: 1800, quantity: 4 },
  x: { label: "X", limit: 280, quantity: 4 },
  newsletter: { label: "Newsletter", limit: 2400, quantity: 2 },
} satisfies Record<
  Platform,
  { label: string; limit: number; quantity: number }
>;
