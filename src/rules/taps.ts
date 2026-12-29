import { isObject } from "./nearby.ts";

export const TAPS = ["directions", "call", "share"] as const;
// The kinds of page that have the buttons and the script that counts them. Never a hospital or an address.
export const TAP_PAGES = ["home", "er", "er-tl", "hospital"] as const;

export type TapPage = (typeof TAP_PAGES)[number];

export interface Tap {
  kind: (typeof TAPS)[number];
  page: TapPage;
}

export const isTapPage = (value: unknown): value is TapPage =>
  TAP_PAGES.some((page) => page === value);

// Exactly a kind and the kind of page, so that nothing else can arrive with a tap.
export const isTap = (value: unknown): value is Tap =>
  isObject(value) &&
  Object.keys(value).length === 2 &&
  TAPS.some((kind) => kind === value.kind) &&
  isTapPage(value.page);
