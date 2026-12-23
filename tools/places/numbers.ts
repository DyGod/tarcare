interface Numbered {
  number: number;
  name: string;
  town: string;
  province: string;
}

const keyOf = ({ name, town, province }: Numbered) => [name, town, province].join("\n");

/**
 * PhilHealth counts its list anew each time, so one more hospital moves all that come after it. Our
 * listings, edits and the addresses of the pages go by number, so a place keeps the one it had. A new
 * place, or one that PhilHealth gave another name, gets a number that was not in use.
 */
export function keepNumbers<T extends Numbered>(listed: T[], before: Numbered[]): T[] {
  const had = Map.groupBy(before, keyOf);
  let last = Math.max(0, ...before.map(({ number }) => number));
  return listed.map((place) => ({
    ...place,
    // Two places can have one name and town. They keep their order.
    number: had.get(keyOf(place))?.shift()?.number ?? ++last,
  }));
}
