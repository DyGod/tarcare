export interface Word {
  page: number;
  top: number;
  left: number;
  text: string;
}

export interface ListedPlace {
  number: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: 1 | 2 | 3 | null;
  owner: "government" | "private" | null;
  phone: string;
  street: string;
  town: string;
  province: string;
  region: string;
}

const NUMBER_COLUMN_END = 34;
const COLUMNS = [
  ["name", 34],
  ["beds", 262],
  ["level", 285],
  ["phone", 322],
  ["email", 438],
  ["street", 604],
  ["town", 795],
  ["expiry", 925],
  ["owner", 978],
] as const;
type Column = (typeof COLUMNS)[number][0];

const PAGE_HEADER_END = 65;
const REGION = /^(CORDILLERA|NATIONAL CAPITAL|REGION [IVX]|CARAGA|BANGSAMORO)/;

const columnAt = (left: number): Column =>
  COLUMNS.findLast(([, start]) => left >= start)?.[0] ?? "name";

const inReadingOrder = (a: Word, b: Word) =>
  Math.abs(a.top - b.top) > 2 ? a.top - b.top : a.left - b.left;

/** Reads PhilHealth's list of accredited hospitals from word positions (`pdftotext -tsv`). */
export function readHospitalTable(words: Word[]): ListedPlace[] {
  const pages = Map.groupBy(words, (word) => word.page);
  const rows: ListedPlace[] = [];
  let region = "";
  let province = "";

  for (const [, all] of [...pages].sort(([a], [b]) => a - b)) {
    const page = all.filter((word) => word.top > PAGE_HEADER_END);
    const starts = page
      .filter((word) => word.left < NUMBER_COLUMN_END)
      .sort(inReadingOrder)
      .filter((word, i, list) => {
        const above = list[i - 1];
        return !above || Math.abs(word.top - above.top) > 2;
      });
    const headingTops = starts.filter((word) => !/^\d+$/.test(word.text)).map((word) => word.top);
    const onHeading = (word: Word) => headingTops.some((top) => Math.abs(top - word.top) <= 2);
    const numbers = starts.filter((word) => /^\d+$/.test(word.text));
    const cells = new Map(numbers.map((number) => [number, [] as Word[]]));

    for (const word of page) {
      if (word.left < NUMBER_COLUMN_END || onHeading(word)) continue;
      // A cell with several lines is centred on its row's number, so the nearest number owns it.
      const nearest = numbers.reduce<Word | null>(
        (best, number) =>
          !best || Math.abs(number.top - word.top) < Math.abs(best.top - word.top) ? number : best,
        null,
      );
      if (nearest) cells.get(nearest)?.push(word);
    }

    for (const start of starts) {
      const row = cells.get(start);
      if (!row) {
        const heading = page
          .filter((word) => Math.abs(word.top - start.top) <= 2)
          .sort((a, b) => a.left - b.left)
          .map((word) => word.text)
          .join(" ");
        if (REGION.test(heading)) region = heading;
        else province = heading;
        continue;
      }
      const text = (column: Column) =>
        row
          .filter((word) => columnAt(word.left) === column)
          .sort(inReadingOrder)
          .map((word) => word.text)
          .join(" ");
      const level = /LEVEL ([123])/.exec(text("level"))?.[1];
      const owner = text("owner");
      rows.push({
        number: Number(start.text),
        name: text("name"),
        kind: level ? "hospital" : "infirmary",
        level: level ? (Number(level) as 1 | 2 | 3) : null,
        owner: owner === "G" ? "government" : owner === "P" ? "private" : null,
        phone: text("phone"),
        street: text("street"),
        town: text("town"),
        province,
        region,
      });
    }
  }
  return rows;
}
