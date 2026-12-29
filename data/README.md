# Data

`places.json` lists 1,288 hospitals and infirmaries in Luzon, Cebu and the Davao Region.

- Names, levels, addresses and phone numbers come from [PhilHealth's list of accredited hospitals and infirmaries](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/), updated 30 September 2026. The list also has email addresses. We leave them out.
- Coordinates come from OpenStreetMap, extracted on 22 December 2026. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Pins in `place-edits.json` with `"from": "overture"` come from the places of [Overture Maps](https://docs.overturemaps.org/attribution/), release 2026-12-16.0, under [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/). Most began as the Facebook page of the hospital, and one came from Foursquare, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). They have no `osm`.
- The file is shared under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

`number` is ours, and it is in the address of the page. It began as the one in PhilHealth's list, which counts anew each time. `pnpm places` keeps the number that a place already has, and gives a new place a number that was never used.

`place-numbers.json` is written by hand. When a place is no longer in PhilHealth's list as it was, `pnpm places` names it, writes nothing, and stops until this file says what became of its number:

```json
{ "number": 12, "listed": "OLD NAME", "now": "NEW NAME | STREET | TOWN | PROVINCE" }
```

- `now` is the same place under its new name, copied from what `pnpm places` printed after "New:". The page and the listings then go on with it.
- `"now": null` says that the place is gone. Never delete such a line, or its number could be used again and an old link would show another hospital.

`other-places.json` has the places that are not in PhilHealth's list of hospitals and infirmaries. It is written by hand, `pnpm places` never writes it, and the page of each place says that it is not in that list. It is under the same licence.

- Add a place only when public sources show that it is open now, and only after a check that we do not have it under another name. `sources` has the addresses of what we read, and `checked` the day. HMOs' lists are not enough, because they keep places that closed. Look first in the [lists of licences of the Department of Health](https://hfsrb.doh.gov.ph/list-of-licensed-health-facilities/), which also have the level. A place that is not in this year's lists is not added. PhilHealth's list of YAKAP clinics is not enough either, because a hospital that became a clinic is there under its old name.
- Only an infirmary can be there, so `level` is always null and the place is never the nearest ER. A hospital needs more first: its level in the Department of Health's list, and a source that says it has an ER.
- `number` is the next one that was never used, here, in `places.json` or in `place-numbers.json`. `pnpm places` skips the numbers used here.
- When PhilHealth lists the place later, `pnpm places` keeps its number and says so. Then take it out of this file, and move a pin that is better than the new one to `place-edits.json`. Until you do, everything stops, because two places have that number.
- PhilHealth may list it under another name or in another town. Then `pnpm places` only prints it after "New:" and gives it a second number, so compare those lines with this file. For one that is the same place, undo the change to `places.json`, give it its number in `place-numbers.json` and run `pnpm places` again.
- When a place closes, take it out and add its number to `place-numbers.json` with `"now": null`.
- `pin` is as in `place-edits.json`. A correction can go here or there, but a level stops everything.

`position` says how far to trust the coordinates:

| Value     | Meaning                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| `sure`    | The name matches one mapped hospital near the listed town                                                  |
| `check`   | There is a likely match. A person must confirm it before tarcare.com uses it. The dev site uses it already |
| `missing` | No likely match on the map                                                                                 |
| `no town` | The listed town was not found, so there was nowhere to look                                                |

`place-edits.json` holds what a person changed, laid over `places.json` by [`src/rules/listed.ts`](../src/rules/listed.ts). `pnpm places` never writes it, so making `places.json` again loses no edit. It is under the same licence.

- An edit has the number and the listed name of the place, and only the fields that changed. If the number and the name are no longer together in `places.json`, everything stops until someone looks.
- `pin` is a position that was placed, moved or taken away by hand. A wrong pin is worse than none. `from` says what it came from, and never who. Take points from OpenStreetMap or Overture Maps, and not from Google Maps, which does not allow it.
- The first edits came from a search of the map extract on 23 December 2026. A pin found that way stays `check` until a person looks, and a pin on the wrong place is taken away. The admin counts what is left to do.

`websites.json` has the hospital's own website, where we know one. The page of a place links to it. Without one, the page offers a search on Google Maps.

- `number` and `listed` belong together as in `place-edits.json`, and everything stops when they no longer do. [`src/rules/websites.ts`](../src/rules/websites.ts) checks the rest: no number is there twice, and each address starts with `http://` or `https://`.
- `from` says where the address was found: `overture` and `openstreetmap` are the sources above, under the same licences, and `search` is a search of the web. `checked` is the day we looked at the site.
- Only the site of the hospital itself belongs here. That of its province, city or university does not.
- Take a site out when it has spam or another owner. On 28 December 2026 we took out that of place 568, because someone had hidden links to casinos in it.

`town-pages.json` names the towns with a page of their own. Only `pnpm town` writes it, after it has looked at the real listings, and the owner confirms each town first. [plan.md](../docs/plan.md#town-pages) has the rule. Never edit it by hand, and never delete a line.

`spots.json` lists about 37,000 cities, towns, barangays and landmarks that people can type to say where they are. Cities and towns are from the whole country, so that we can say when we do not cover one. The rest are only from the area we cover. Hospitals are added from `places.json` when the database is filled.

- Everything in it comes from the same OpenStreetMap extract, under the same licence.
- Each row is the name, the area, the tier, the latitude and longitude, then any other names. The most important come first.
- The tier is 1 for a city, 2 for a town, 3 for a well-known landmark or district, 4 for a barangay and 5 for the rest. [`src/rules/find-spots.ts`](../src/rules/find-spots.ts) says how it is used.
- [`tools/database/spots.ts`](../tools/database/spots.ts) gives each row its slug, which is what an address calls it. When the names change here, some slugs can change too, and an old link then asks which place is meant.
- About a third of towns have no border on the map. There the town comes from the map's own labels or the nearest barangays. When those do not agree, the area is only the province.

`sample-listings.json` is **made up**. It says which place lists which HMO, so that the site can run and be tested without the real data, which is private.

- The pairs were drawn at random among places around Pasig, Metro Manila, Cebu City, Davao City and Baguio. The real data was not looked at. A pair can still be true by chance.
- Every source is `https://example.com/made-up`, but place 659 has one listing of each other kind. No place around Baguio lists ValuCare, so that the page for "none near" can be tested.
- `place` is the `number` in `places.json`, and `hmo` is an id in [`src/rules/hmos.ts`](../src/rules/hmos.ts). [`src/rules/listings.ts`](../src/rules/listings.ts) says what else a listing has. The real file has the same shape.
- `pnpm db:local` and `pnpm build` use this file. `pnpm db:dev` and `pnpm build:real` use a real one from `admin/`, and stop when it is not there. [`src/data/site.ts`](../src/data/site.ts) says which. A build with this file cannot be deployed.
