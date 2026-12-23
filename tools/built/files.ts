import { readFileSync } from "node:fs";

/** Every file that a built page asks for by itself, as paths in `dist`. */
export function filesOf(page: string, dist: URL): string[] {
  const files = new Set<string>();
  const add = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    // A script also asks for the scripts it imports. The page does not name those.
    const imports = file.endsWith(".js")
      ? readFileSync(new URL(file, dist), "utf8").matchAll(/\b(?:from|import)\s*["']\.\/([^"']+)/g)
      : [];
    for (const [, name] of imports) if (name) add(`_astro/${name}`);
  };
  const html = readFileSync(new URL(page, dist), "utf8");
  for (const [, file] of html.matchAll(/(?:href|src)="\/(_astro\/[^"]+)"/g)) if (file) add(file);
  return [...files];
}
