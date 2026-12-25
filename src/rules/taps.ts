export const TAPS = ["directions", "call", "share"] as const;

export const isTap = (value: unknown): value is (typeof TAPS)[number] =>
  TAPS.some((tap) => tap === value);
