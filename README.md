# TarCare

Find the nearest hospital that lists your HMO, in Luzon, Cebu and Davao.

TarCare is for someone who needs a hospital soon and has an HMO card in their hand. They pick the HMO, share or type a location, and get a list sorted by distance with buttons for directions and calling.

The project has its first page, which lists the hospitals nearest to you or to a place you type. The version being built is at https://dev.tarcare.com. [docs/plan.md](docs/plan.md) says what gets built and in what order. [docs/data-test.md](docs/data-test.md) says how good the data is so far.

TarCare is not an HMO, a hospital or a government service. A hospital can stop accepting an HMO at any time, and a plan can exclude a hospital, so call before you go. If a life is at risk, go to the nearest emergency room.

## Run it

```sh
pnpm install
pnpm dev      # builds the page and starts it with the API on a local database
pnpm check    # formatting, types, lint, tests and the size of the first load
pnpm e2e      # browser tests. The first time, run `pnpm exec playwright install chromium`
```

## What is open

- The code is under the [MIT licence](LICENSE).
- Hospital locations and the places people can type come from OpenStreetMap and are shared under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- The HMO data is not in this repo. The repo has made-up sample data, so anyone can run the site without it.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for commit and pull request rules, and [GLOSSARY.md](GLOSSARY.md) for the words the project uses.
