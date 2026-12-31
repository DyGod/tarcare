import { GIVE_UP_MS } from "./waits.ts";

// We were reached but could not answer, so the person's signal is not the problem.
export class ServerFault extends Error {}

class TooMany extends Error {}

export function faultOf(error: unknown, elsewhere = "search Google Maps") {
  if (error instanceof TooMany)
    return {
      title: "Too busy right now",
      text: `We get too many requests right now. Wait a minute, then try again, or ${elsewhere}.`,
    };
  if (error instanceof ServerFault)
    return {
      title: "Something went wrong",
      text: `The problem is ours. Try again, or ${elsewhere}.`,
    };
  return { title: "No connection", text: "Check your signal, then try again." };
}

const PROBE_MS = 3_000;

// Returns what stops us from reaching the site, if anything. Only a request can tell.
export async function cutOff(): Promise<unknown> {
  try {
    await fetch("/", {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_MS),
    });
  } catch (error) {
    // A slow answer may still come, so it does not count.
    if (error instanceof TypeError) return error;
  }
  return null;
}

// Asks the API. What is sent goes in the body, because addresses end up in logs.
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
  if (response.status === 429) throw new TooMany();
  const answer: unknown = await response.json().catch((error: unknown) => {
    // A dropped or timed out connection also lands here. Only unreadable text is our fault.
    throw error instanceof SyntaxError ? new ServerFault() : error;
  });
  // A refusal is also an answer when it says what to change.
  if (!isAnswer(answer)) throw new ServerFault();
  return answer;
}
