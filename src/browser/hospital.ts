import { distanceKm, formatKm, type Point } from "../rules/distance.ts";
import { isLocationAllowed, locate } from "./here.ts";
import "./taps.ts";

// Someone with a link may wait for this page on a bad signal, so it takes nothing from page.ts.
const main = document.querySelector("main");
const { name, lat, lon } = JSON.parse(main?.dataset.spot ?? "{}") as {
  name: string;
} & Partial<Point>;

async function showDistance(line: HTMLElement, to: Point) {
  // Nobody asked for it, so the browser must never ask them.
  if (!(await isLocationAllowed())) return;
  try {
    const km = distanceKm(await locate(), to);
    const how = document.createElement("span");
    how.className = "unseen";
    how.textContent = " in a straight line";
    line.title = "In a straight line";
    line.replaceChildren(formatKm(km), how);
  } catch {
    // The phone cannot tell where it is. The page has all else.
  }
}

const away = document.querySelector<HTMLElement>("[data-away]");
if (away && lat !== undefined && lon !== undefined) void showDistance(away, { lat, lon });

// They closed the share menu, or tapped twice and it is still open.
const isTheirChoice = (error: unknown) =>
  error instanceof DOMException && ["AbortError", "InvalidStateError"].includes(error.name);

async function share(url: string, said: Element) {
  said.replaceChildren();
  if ("share" in navigator) {
    try {
      await navigator.share({ title: name, url });
      return;
    } catch (error) {
      if (isTheirChoice(error)) return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    said.textContent = "Link copied. Paste it in a message.";
  } catch {
    // A link, because holding a finger on it offers to copy it.
    const link = document.createElement("a");
    link.href = url;
    link.textContent = url;
    said.replaceChildren("Copy this link to send it: ", link);
  }
}

const button = document.querySelector<HTMLElement>("[data-share]");
const said = document.querySelector("[data-shared]");
if (button && said) {
  const { href } = new URL(button.dataset.share ?? "", location.href);
  button.addEventListener("click", () => void share(href, said));
  button.classList.add("ready");
}
