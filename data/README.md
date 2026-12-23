# Data

`places.json` lists 1,288 hospitals and infirmaries in Luzon, Cebu and the Davao Region.

- Names, levels, addresses and phone numbers come from [PhilHealth's list of accredited hospitals and infirmaries](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/), updated 30 September 2026. The list also has email addresses. We leave them out.
- Coordinates come from OpenStreetMap, extracted on 22 December 2026. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- The file is shared under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

`position` says how far to trust the coordinates:

| Value     | Meaning                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| `sure`    | The name matches one mapped hospital near the listed town                                                  |
| `check`   | There is a likely match. A person must confirm it before tarcare.com uses it. The dev site uses it already |
| `missing` | No likely match on the map                                                                                 |
| `no town` | The listed town was not found, so there was nowhere to look                                                |

HMO data is not here. See the [README](../README.md#what-is-open).
