const KEEP_UPPER =
  /^(ACE|BMCC|BMMG|EDSA|MBP|MMG|OFW|PMMGMPC|PRI|RPHS|RTN|SDS|UP|UPH|UHBI|UST|MCU|UERM|UERMMMC|FEU|VRP|AFP|PNP|II|III|IV|(\p{L}\.)+)$/u;
const SMALL = /^(of|the|and|de|del|la|ng|sa|at|for|y)$/i;

function readablePart(part: string): string {
  if (KEEP_UPPER.test(part.replace(/[(),]/g, ""))) return part;
  return part
    .toLowerCase()
    .replace(
      /(^|[(/."])(\p{L})/gu,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    );
}

/** PhilHealth writes everything in capitals, which is slow to read. */
export function readableName(listed: string): string {
  // Only a person writes small letters here, and then as the name should look.
  if (/\p{Ll}/u.test(listed)) return listed;
  return listed
    .replace(/,?\s*\b(INC|CORP|CORPORATION|FOUNDATION INC)\b\.?\s*$/i, "")
    .replace(/[,\s]+$/, "")
    .split(/\s+/)
    .map((word, i) => {
      if (i > 0 && SMALL.test(word)) return word.toLowerCase();
      // Each side of a hyphen can be an acronym on its own, as in "UP-Philippine General".
      return word.split("-").map(readablePart).join("-");
    })
    .join(" ");
}
