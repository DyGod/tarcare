export interface Phone {
  show: string;
  dial: string;
}

/** The first listed number that can be dialled as it stands. We never guess missing digits. */
export function phoneOf(raw: string, metroManila: boolean): Phone | null {
  for (const part of raw.split(/\/|\\|,| to | loc| local/i)) {
    const digits = part.replace(/\D/g, "");
    if (/^09\d{9}$/.test(digits))
      return {
        show: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`,
        dial: `+63${digits.slice(1)}`,
      };
    if (metroManila) {
      const [, number] = /^(?:02)?(8\d{7})$/.exec(digits) ?? [];
      if (number)
        return { show: `(02) ${number.slice(0, 4)} ${number.slice(4)}`, dial: `+632${number}` };
      continue;
    }
    const [, area, number] = /^0?([3-8]\d)(\d{7})$/.exec(digits) ?? [];
    if (area && number)
      return {
        show: `(0${area}) ${number.slice(0, 3)} ${number.slice(3)}`,
        dial: `+63${area}${number}`,
      };
  }
  return null;
}
