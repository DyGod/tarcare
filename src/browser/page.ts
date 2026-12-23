export const SLOW_MS = 5_000;
export const GIVE_UP_MS = 15_000;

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
