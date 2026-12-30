import { memberOf } from "../rules/hmos.ts";
import { directionsTo, pageOf } from "../rules/hospital.ts";
import { kindLabel, shortKind, type NearbyPlace } from "../rules/nearby.ts";
import type { Results, sayResults } from "../rules/wording.ts";
import { find } from "./page.ts";
import { passDraft } from "./saved.ts";

const template = find("#place", HTMLTemplateElement);

// The results on the screen, with what the page says about them.
export interface Shown extends Results {
  said: ReturnType<typeof sayResults>;
}

export function fillWays(within: ParentNode, place: NearbyPlace) {
  const directions = find("[data-directions]", HTMLAnchorElement, within);
  directions.href = directionsTo(place);
  directions.ariaLabel = `Directions to ${place.name}`;
  const call = find("[data-call]", HTMLAnchorElement, within);
  call.hidden = !place.phone;
  if (!place.phone) return;
  call.href = `tel:${place.phone.dial}`;
  call.ariaLabel = `Call ${place.name}, ${place.phone.show}`;
}

// Also where it says the number, or that we have none.
export function fillAllWays(within: ParentNode, place: NearbyPlace) {
  fillWays(within, place);
  find("[data-phone]", HTMLElement, within).textContent = place.phone?.show ?? "";
  find("[data-no-phone]", HTMLElement, within).hidden = Boolean(place.phone);
}

// One place of the results, for the list and for the map.
export function cardFor(place: NearbyPlace, { hmo, answer, said }: Shown) {
  const card = document.importNode(template.content, true);
  const page = find("[data-page]", HTMLAnchorElement, card);
  page.href = page.dataset.page = pageOf(place.id);
  page.textContent = place.name;
  find("[data-er]", HTMLElement, card).hidden = place.id !== answer.er.id;
  find("[data-km]", HTMLElement, card).textContent = said.km(place);
  find("[data-kind]", HTMLElement, card).textContent = shortKind(place);
  find("[data-kind-whole]", HTMLElement, card).textContent = kindLabel(place);
  find("[data-town]", HTMLElement, card).textContent = place.town;
  const checked = find("[data-checked]", HTMLElement, card);
  const day = said.checked(place);
  if (day) {
    checked.title = `Checked ${day}`;
    find("[data-day]", HTMLElement, checked).textContent = day;
  } else checked.remove();
  const report = find("[data-report]", HTMLAnchorElement, card);
  report.ariaLabel = `Suggest an update for ${place.name}`;
  report.addEventListener("click", (event) => {
    // A new tab cannot read it, so it would wait here for the next form.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { id, name, town: area } = place;
    const member = memberOf(hmo);
    passDraft({
      hospital: { place: id, name, area },
      fields: member ? { hmo: member.id } : {},
    });
  });
  fillAllWays(card, place);
  return card;
}
