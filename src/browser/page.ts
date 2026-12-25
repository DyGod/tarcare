export const SLOW_MS = 5_000;
export const GIVE_UP_MS = 15_000;

const SETTLE_MS = 500;
let settled: ReturnType<typeof setTimeout> | undefined;

/**
 * Call it when a sheet or a screen appears. The second tap of a double tap would land on something
 * the person has not seen yet, so for a moment nothing takes a tap. The keyboard still works.
 */
export function settle() {
  clearTimeout(settled);
  document.documentElement.classList.add("settling");
  settled = setTimeout(() => {
    document.documentElement.classList.remove("settling");
  }, SETTLE_MS);
}

// Such a tap must not take the focus from the title either.
document.addEventListener("mousedown", (event) => {
  if (document.documentElement.classList.contains("settling")) event.preventDefault();
});

export function find<T extends Element>(
  selector: string,
  kind: new () => T,
  within: ParentNode = document,
) {
  const found = within.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`The page has no ${selector}`);
  return found;
}

/** We were reached but could not answer, so the person's signal is not the problem. */
export class ServerFault extends Error {}

/** Asks the API. What is sent goes in the body, because addresses end up in logs. */
export async function ask<T>(
  address: string,
  body: object,
  isAnswer: (value: unknown) => value is T,
): Promise<T> {
  const response = await fetch(address, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GIVE_UP_MS),
  });
  const answer: unknown = await response.json().catch((error: unknown) => {
    // A dropped or timed out connection also lands here. Only unreadable text is our fault.
    throw error instanceof SyntaxError ? new ServerFault() : error;
  });
  if (!response.ok || !isAnswer(answer)) throw new ServerFault();
  return answer;
}
