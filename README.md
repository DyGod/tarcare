# TarCare

Locate your nearest ER now, and find the hospitals that list your HMO, anywhere in the Philippines.

TarCare is for someone who needs a hospital soon and has an HMO card in their hand. They pick the HMO, share or type a location, and get a list sorted by distance with buttons for directions and calling.

The project has its first page. You pick an HMO and share or type a place, and it lists the nearest hospitals that list the HMO. The nearest ER is always shown too, whatever the HMO, and has its own page at `/er/`, also [in Filipino](docs/plan.md#in-filipino). The address of any results can be saved or sent to someone. A map with the same numbers as the list opens when you ask for it. Without a signal, the site still opens and shows the last results saved on the phone. Each hospital has a page with the HMOs it lists, where we saw that and when. You can suggest an update when a listing is new or wrong, and a person checks each one. The version being built is at https://dev.tarcare.com. [docs/plan.md](docs/plan.md) says what gets built and in what order. [docs/data-test.md](docs/data-test.md) says how good the data is so far.

TarCare is not an HMO, a hospital or a government service. A hospital can stop accepting an HMO at any time, and a plan can exclude a hospital, so call before you go. If a life is at risk, go to the nearest emergency room.

## Run it

```sh
pnpm install
pnpm dev      # builds the page and starts it with the API on a local database
pnpm check    # formatting, types, lint, a build, tests and the size of the first load
pnpm e2e      # browser tests. The first time, run `pnpm exec playwright install chromium`
```

## What is open

- The code is under the [MIT licence](LICENSE).
- The font is [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk), under the [SIL Open Font License](src/styles/hanken-grotesk-LICENSE.txt).
- The map is drawn with [MapLibre](https://maplibre.org/), under the [BSD licence](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt), and comes from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/). The pictures of it are made with [Planetiler](https://github.com/onthegomap/planetiler), as [tools/pictures/README.md](tools/pictures/README.md) says.
- Hospital locations and the places people can type come from OpenStreetMap and are shared under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Some hospital locations come from [Overture Maps](https://docs.overturemaps.org/attribution/), under [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/). The websites of hospitals come from both and from our own search, as [data/README.md](data/README.md) says.
- The HMO data is not in this repo. [data/sample-listings.json](data/sample-listings.json) is made up, so that anyone can run the site. Do not use it to choose a hospital.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for commit and pull request rules, and [GLOSSARY.md](GLOSSARY.md) for the words the project uses.
