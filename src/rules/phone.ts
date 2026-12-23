export interface Phone {
  show: string;
  dial: string;
}

const SEPARATORS = /[/\\,;&]|\bto\b|local|loc/i;
/** "253-9891-99" lists the lines 9891 to 9899. The first one is enough. */
const LAST_LINES = /(\d{3}[\s-]*\d{4})\s*-\s*\d{2,3}\s*$/;

/** The first listed number that can be dialled as it stands. We never guess missing digits. */
export function phoneOf(raw: string, metroManila: boolean): Phone | null {
  for (const part of raw.split(SEPARATORS)) {
    const digits = part.replace(LAST_LINES, "$1").replace(/\D/g, "");
    if (/^09\d{9}$/.test(digits))
      return {
        show: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`,
        dial: `+63${digits.slice(1)}`,
      };
    // Manila's landlines have eight digits after the 2. Only there may the area code be left out.
    const [, manila] =
      (metroManila ? /^(?:02|2)?([3-8]\d{7})$/ : /^02([3-8]\d{7})$/).exec(digits) ?? [];
    if (manila)
      return { show: `(02) ${manila.slice(0, 4)} ${manila.slice(4)}`, dial: `+632${manila}` };
    if (metroManila) continue;
    const [, area, number] = /^0?([3-8]\d)(\d{7})$/.exec(digits) ?? [];
    if (area && number)
      return {
        show: `(0${area}) ${number.slice(0, 3)} ${number.slice(3)}`,
        dial: `+63${area}${number}`,
      };
  }
  return null;
}
