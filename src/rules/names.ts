const KEEP_UPPER =
  /^(ACE|BMCC|MMG|RPHS|SDS|UP|UHBI|UST|MCU|UERM|UERMMMC|FEU|VRP|AFP|PNP|II|III|IV|(\p{L}\.)+)$/u;
const SMALL = /^(of|the|and|de|del|la|ng|sa|at|for|y)$/i;

/** PhilHealth writes everything in capitals, which is slow to read. */
export function readableName(listed: string): string {
  return listed
    .replace(/,?\s*\b(INC|CORP|CORPORATION|FOUNDATION INC)\b\.?\s*$/i, "")
    .replace(/[,\s]+$/, "")
    .split(/\s+/)
    .map((word, i) => {
      if (KEEP_UPPER.test(word.replace(/[(),]/g, ""))) return word;
      if (i > 0 && SMALL.test(word)) return word.toLowerCase();
      return word
        .toLowerCase()
        .replace(
          /(^|[-(/."])(\p{L})/gu,
          (_, before: string, letter: string) => before + letter.toUpperCase(),
        );
    })
    .join(" ");
}
