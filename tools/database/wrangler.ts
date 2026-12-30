import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { siteOf, type SiteName } from "../../src/data/site.ts";

export type Cell = string | number | null;
export type Row = Record<string, Cell>;
interface Readable {
  // Runs each statement and gives its rows. All are answered from the same moment.
  read(...statements: string[]): Promise<Row[][]>;
}
export interface Database extends Readable {
  // Runs a list of statements. When one fails, none of them has happened.
  write(statements: string): Promise<void>;
}

// Wrangler also prints how far it is, even when asked for JSON, so that starts further down.
function resultsIn(printed: string): { results: Row[] }[] {
  const start = printed.search(/^\[/m);
  if (start < 0) throw new Error("There is no answer in what it printed.");
  return JSON.parse(printed.slice(start)) as { results: Row[] }[];
}

const run = promisify(execFile);

// Reaches the database of a site with wrangler, which has the owner's sign-in. `timeout` is in
// milliseconds, and 0 is as long as it takes.
export function databaseOf(
  name: SiteName,
  { root = join(import.meta.dirname, "../.."), timeout = 0 } = {},
): Database & { migrate: () => void } {
  const wrangler = join(root, "node_modules/.bin/wrangler");
  const { database } = siteOf(name);

  async function execute(...how: string[]) {
    try {
      const { stdout } = await run(
        wrangler,
        ["d1", "execute", "DB", ...database, "--yes", "--json", ...how],
        {
          cwd: root,
          // Or it keeps every answer in a file for 30 days: the reports, and the totals under 5.
          env: { ...process.env, WRANGLER_WRITE_LOGS: "false" },
          maxBuffer: 2 ** 28,
          timeout,
        },
      );
      return resultsIn(stdout);
    } catch (error) {
      const { stdout = "", stderr = "", message } = error as Error & Record<string, string>;
      throw new Error(`Wrangler said: ${(stdout + stderr).trim() || message}`, { cause: error });
    }
  }

  return {
    read: async (...statements) =>
      (await execute("--command", statements.join("; "))).map(({ results }) => results),
    write: async (statements) => {
      // Wrangler sends a file as one import, which D1 takes back as a whole when it fails.
      const folder = mkdtempSync(join(tmpdir(), "tarcare-"));
      try {
        writeFileSync(join(folder, "changes.sql"), statements);
        await execute("--file", join(folder, "changes.sql"));
      } finally {
        rmSync(folder, { recursive: true });
      }
    },
    // Here wrangler can ask the person to sign in, and to say yes.
    migrate: () => {
      execFileSync(wrangler, ["d1", "migrations", "apply", "DB", ...database], {
        cwd: root,
        stdio: "inherit",
      });
    },
  };
}
