export interface Phone {
  show: string;
  dial: string;
}

const SEPARATORS = /[/\\,;&]|\bto\b|local|loc/i;
/** "253-9891-99" lists the lines 9891 to 9899. The first one is enough. */
const LAST_LINES = /(\d{3}[\s-]*\d{4})\s*-\s*\d{2,3}\s*$/;

/**
 * Outside Metro Manila a number begins with a 0, or its area code stands apart, or nothing does. In
 * "756-2522-23" there is no area code, though it has as many digits as a number with one.
 */
const WITH_AREA = /^\D*(0|[3-8]\d(\D|\d{7}\D*$))/;

const mobile = (digits: string): Phone | null =>
  /^09\d{9}$/.test(digits)
    ? {
        show: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`,
        dial: `+63${digits.slice(1)}`,
      }
    : null;

function landline(digits: string, metroManila: boolean): Phone | null {
  // Manila's landlines have eight digits after the 2. Only there may the area code be left out.
  const [, manila] =
    (metroManila ? /^(?:02|2)?([3-8]\d{7})$/ : /^02([3-8]\d{7})$/).exec(digits) ?? [];
  if (manila)
    return { show: `(02) ${manila.slice(0, 4)} ${manila.slice(4)}`, dial: `+632${manila}` };
  if (metroManila) return null;
  const [, area, number] = /^0?([3-8]\d)(\d{7})$/.exec(digits) ?? [];
  if (!area || !number) return null;
  return {
    show: `(0${area}) ${number.slice(0, 3)} ${number.slice(3)}`,
    dial: `+63${area}${number}`,
  };
}

/**
 * What comes before each gap in "043 7233011 7234372", where a whole number may end. It must begin
 * with its 0 and be followed by enough digits for one more number, or a wrong digit could hide in it.
 */
const beginnings = (part: string) =>
  [...part.matchAll(/\d(?=\D)/g)]
    .map(({ index }) => [part.slice(0, index + 1), part.slice(index + 1)] as const)
    .filter(([before, after]) => /^\D*0/.test(before) && after.replace(/\D/g, "").length >= 7)
    .map(([before]) => before);

/** The first listed number that can be dialled as it stands. We never guess missing digits. */
export function phoneOf(raw: string, metroManila: boolean): Phone | null {
  for (const part of raw.split(SEPARATORS))
    for (const one of [part, part.replace(LAST_LINES, "$1"), ...beginnings(part)]) {
      if (!metroManila && !WITH_AREA.test(one)) continue;
      const digits = one.replace(/\D/g, "");
      const phone = mobile(digits) ?? landline(digits, metroManila);
      if (phone) return phone;
    }
  return null;
}
