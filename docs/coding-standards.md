# Coding standards

How TarCare's code is shaped, written and tested. [GLOSSARY.md](../GLOSSARY.md) has the names to use.

A rule that a tool can check belongs in the tool, not here. Prefer a lint rule or a test over another paragraph.

## What the tools enforce

`pnpm check` runs all of these and must pass before anything is called done. The commit hook lints and formats staged files.

| Guardrail     | What it stops                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| Prettier      | Arguments about formatting                                                                                       |
| TypeScript    | Type errors, unchecked array reads, missing returns, confusing "absent" with "undefined"                         |
| ESLint        | `any` leaking in, `!` assertions, forgotten promises, unhandled cases, TODOs without an issue, `/** */` comments |
| Copies        | Code of 8 lines or more that is in two places                                                                    |
| knip          | Unused files, exports and packages                                                                               |
| Vitest        | Broken rules                                                                                                     |
| Astro check   | Type errors in pages, and ESLint's accessibility rules cover their HTML                                          |
| Stylelint     | Colours and text sizes that do not come from `tokens.css`                                                        |
| Import limits | A folder that imports from one the table below does not allow                                                    |
| Budget        | A first load over 60 KB compressed                                                                               |

- Switching a lint rule off needs a reason beside it. One that silences nothing fails.
- Never loosen a rule, a type setting or a budget to make a change pass. Ask first.

`pnpm e2e` runs Playwright with axe at 360px and 1280px, against the built site and the real API. The tests of the map, of the addresses, of Enter in the place search, of the link to a hospital, of its page and of the page of a town run in WebKit too, which every iPhone has.

## Where code goes

One package. No monorepo until there is a second app to share with.

| Folder            | Holds                                                    | May import                               |
| ----------------- | -------------------------------------------------------- | ---------------------------------------- |
| `src/rules/`      | Plain functions: distance, nearest ER, matching, wording | Nothing else here                        |
| `src/data/`       | What the pages show, read from files at build time       | Rules. Reads the colours of the styles   |
| `src/pages/`      | One file per address, or per kind of address             | Components, browser, data, styles, rules |
| `src/components/` | Astro components                                         | Styles, rules                            |
| `src/browser/`    | The TypeScript that runs on the phone                    | Rules, and the map's styles              |
| `src/offline/`    | The service worker, which runs outside any page          | Nothing                                  |
| `src/styles/`     | Tokens, base styles                                      | Nothing                                  |
| `worker/`         | The API and its tests                                    | Rules                                    |
| `e2e/`            | Browser tests                                            | Nothing from the app                     |
| `tools/`          | Scripts run by hand or by GitHub, tests of built pages   | Rules, data                              |
| `migrations/`     | Changes to the database, in order                        | Nothing                                  |

The website reaches data through the API, or at build time through `src/data/`. The phone never gets that folder, because it holds every listing. A new folder needs a reason.

## Code

- **Keep each fact once.** Two places that must stay in step will not. Put the fact in one module that both call.
- **Extract on the second copy**, in the same change, with one test.
- **Fix it where it first went wrong.** A guard where the problem showed up leaves the fault in.
- **Check data where it enters**: a request, a response, saved data from the phone, a file. After that, trust the types.
- **Comments say why**, never what. Good reasons are a decision, an outside limit or an order that must hold. A better name or a test beats a comment.
- **Delete what nothing calls.** Do not build for a need nobody has yet.
- **No package without a reason.** Say in the pull request what it adds to the first load and why the platform cannot do it.
- **Tests come first for rules.** Test each behaviour once, at the lowest level that proves it.

## Pages

**HTML**

- The real content is in the HTML. JavaScript adds to it and is never needed to read it.
- A link goes somewhere. A button does something. Use `dialog`, `details`, `select` and labelled inputs before writing your own, and ARIA only when no element fits.
- One `h1` for each page, headings in order, and landmarks: `header`, `nav`, `main`, `footer`.
- Each hospital has one page, built ahead of time, with its HMOs, their sources and the dates checked. A town has a page of its own only where we have enough to say, with every HMO on it. Each of the 8 main HMOs has one page, with every place that lists it. There are no pages for HMO and city pairs.
- A page says its language, and so does each part of it in another one. The results, sheets and messages are in English on every page.
- Anything a person may share or come back to has its own address. The exact location never goes in it.
- In every link of ours, what someone chose goes after a `#`, which never reaches a server. The page also takes it after a `?`, as in `/?hmo=…&near=…`, which only people type. That does reach the server, once, and the page changes it to a `#` at once. Only `src/rules/address.ts` writes and reads that part. It checks everything, because anyone can type it. `e2e/addresses.spec.ts` has one address of each kind, and none is ever taken away.

**CSS**

- Colours, spacing, type sizes and shadows come from tokens.
- Text is sized in `rem`, so it follows the size the person chose in their browser.
- Start from the phone and add room. Prefer grid, flex and container queries over many breakpoints.
- Animate only `transform` and `opacity`, and respect `prefers-reduced-motion`. The drawer over the map is the one exception: its height follows the finger, so that its lower edge stays in place, and nothing outside it has to move.
- Colour is never the only sign of anything.

**JavaScript**

- Plain TypeScript. No React and no other UI framework.
- Build elements or set `textContent`. Never pass outside text to `innerHTML`.
- `drawer.ts` alone says how the drawer over the map stands. It works before the map has loaded.
- The list never waits for the map, and the map library loads only when the map is wanted. Only `src/browser/drawn-map.ts` imports it, and only `map.ts` imports that, once the map opens: after a tap, or a link that asks for it.
- Saved data can be missing or old. The page still works without it.
- `src/browser/home.ts` runs in `/`, `/er/` and its page in Filipino. The path of a step says which of them it is, and also gives the tab its title and canonical address. A step that needs the first screen of the other page loads that page.
- `src/browser/steps.ts` alone writes the history of those pages. The rest tells it what the person did, and shows the step it is given. It takes the browser's history and location from outside, so its tests have their own and need no browser. What only a real browser does, such as Safari leaving out a state, is tested in `e2e/`.
- `src/browser/report-steps.ts` does the same for the report form: it alone writes the history of that page, keeps what is filled in there, and says when the sheet is open. Its tests share the made-up tab in `src/browser/made-up-tab.ts` with those of `steps.ts`.
- `src/browser/list.ts` alone changes the list of results: its rows, which one is chosen, the infirmary that is closer, and the way to the map. `src/browser/card.ts` fills in one place, for a row and for the card on the map. `drawer.ts` alone says how the drawer over the map stands.
- `src/browser/search.ts` alone decides what someone gets from a search: what it says while they wait and when that takes long, what to do without a signal or a location, and when the last results are of more use. It tells the page through `show`, and the page only shows it. It gets the location and what is saved from outside, so its tests need no browser.
- `src/rules/wording.ts` alone has the words for what was asked and found: the title, the notices, the last results and what a link asks for. It gets the facts, and the page only puts the words in place.
- When a page's script does not start, the page says so without it. See `Unstarted.astro`.

**Speed**

- Fonts, scripts and styles come from our own address. Preload only the one font the first screen needs, and give it a fallback of the same size.
- Every image, map and late piece has its space reserved, so nothing jumps.
- A page of a hospital may have its own small script, and works without it. That script takes nothing from `page.ts`. A page of a province or a town has no script.
- Built files and the pictures of the map have a hash in their name, and are cached for a year. HTML is checked each time. A missing file is never cached.
- The service worker never mixes two versions, and never keeps an answer of the API. [plan.md](plan.md#offline) says how to switch it off.

**Safety and privacy**

- A strict content security policy, with no inline script. The data for search engines in a page is not a script. The only outside addresses are the map's tile server, Cloudflare Web Analytics and, on the report page alone, Cloudflare Turnstile. Turnstile never goes on the way to a hospital: a failed check could cost someone time in an emergency.
- The site is only used over HTTPS. A page with a script moves there by itself, and after one visit the browser asks for nothing else for a year.
- The page of a hospital uses a location only when the browser already allows it, for the distance. It never asks, and sends it nowhere.
- A location is used for one request and dropped. Only the town of the nearest ER goes in a total. A location is sent in the body, not in the address, because addresses end up in logs. The same goes for what someone types in the page.
- A report holds only the fields of its form and the time it came. Until it is sent, it stays in that tab's history. An IP address is used only to count requests, and is never stored or logged.
- Every address of the API has a limit, set in `wrangler.jsonc`. The nearest ER has its own count, so nothing else can use it up. Place searches also have one count for everyone together, because each reads many rows. So has each kind of total (searches, taps, an opened form, a report sent, a report refused), because each 1 writes to the database. Taps and opened forms also have a low limit for each network. All reports together stop at 200 a day. Every address takes only JSON, which another website cannot send, and checks that before it counts, so that no website uses up the limits of its visitors.
- The HMO someone picked is kept on the phone. It goes in the body of a request, and after the `#` of the address. Only an address that someone types with a `?` sends it, and the place, to the server in the address itself. The HMO of a link does not become the one they picked, but the last results do name it.
- The last results are kept on the phone too, with the name of the place but not its position. For a position from the phone, the distances and the order are worked out from a point on a grid of about 1 km, because exact distances to a few hospitals give the position away. The nearest ER is still the true one. The terms page lists what is kept and clears it.
- The address of results has the HMO and the name of the place, and so does the state of each step, so that Back and refresh work. The browser keeps both in its own history, also after the tab is closed. So neither ever has a position, also not that of a place that was typed. For the phone they say "here", and where a place is gets looked up again.
- We count three things ourselves, only as totals of a day: searches, by HMO, the town of the nearest ER and whether a hospital for the HMO is near, far or not in reach; taps on Directions, Call and Share, by kind and the kind of page (`data-tap-page`, one of four words, never an address); and the form for a report, by step (opened, sent, refused). [plan.md](plan.md#totals) has all of it. Never add what could point to a person or tie two of them together, such as a time, an id, a position, typed words or the number of a hospital. A new total goes on the terms page in the same pull request. Counting always comes after the answer and never changes it.
- Cloudflare Web Analytics is the only tracker, and the only counter that is not ours. It counts visits and page speed. It never gets a location, an HMO choice or what someone typed: its script leaves out what comes after the `#`.

## Browser support

This project's Baseline target is Baseline Widely available.

[Baseline](https://web.dev/baseline) calls a feature widely available when every main browser has had it for 30 months. A newer feature is fine when the page still works without it.

## Modern Web Guidance

Chrome's [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) is a set of short guides with tested patterns and fallbacks. It needs no install. Look up the guide before building a new kind of part:

```sh
npx modern-web-guidance@latest search "bottom sheet dialog"
npx modern-web-guidance@latest retrieve dialog
```

It sends anonymous usage data unless told not to. `.mwgrc` turns that off here.

| When you work on         | Read                                                                   |
| ------------------------ | ---------------------------------------------------------------------- |
| Any page                 | `html`, `accessibility`, `performance`                                 |
| Styles and layout        | `css`, `css-layout`, `form-factor-adaptation`, `respect-os-text-scale` |
| Fonts                    | `typography`, `visually-stable-font-fallbacks`                         |
| The HMO and place sheets | `dialog`, `light-dismiss-a-dialog`, `forms`                            |
| Icons                    | `icons`                                                                |
| Slow taps                | `identify-inp-causes`, `break-up-long-tasks`                           |
| Moving between pages     | `improve-next-page-load-performance`                                   |
| Headers and location     | `security`, `privacy`                                                  |

It had no guide on service workers in December 2026.

When a guide and this file disagree, this file wins. If the guide is right, change this file.
