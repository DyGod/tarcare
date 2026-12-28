# Scorecard

How we score TarCare out of 100, and how we use the score to make it better. The first scores are at the end.

## Must pass

If any of these fails, the version is not kept, whatever its score.

- The nearest ER is never hidden, and is never an infirmary.
- The terms page says that a missing HMO means we do not know. No page ever says a hospital refuses an HMO.
- Nobody is blocked for refusing to share a location.
- No critical or serious accessibility failure on any screen.
- A location is never stored, logged or put in an address.

## Accessible: 25 points

The bar is [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA.

| Check                                                                                         | Points | How we measure it                      |
| --------------------------------------------------------------------------------------------- | ------ | -------------------------------------- |
| No axe failures on any screen or state                                                        | 8      | axe with the WCAG 2.2 AA rules         |
| The whole journey works by keyboard, with focus always visible                                | 5      | By hand                                |
| The whole journey makes sense in a screen reader                                              | 5      | By hand: VoiceOver on iPhone, TalkBack |
| Nothing is lost at 200% text size or 320px wide                                               | 4      | Browser test and by eye                |
| Main buttons are at least 44px. Everything else meets the 24px rule, or its spacing exception | 3      | Browser test                           |

axe cannot find every problem, so a clean scan alone earns only 8 of the 25.

## Fast: 25 points

| Check                                                | Points | Target              |
| ---------------------------------------------------- | ------ | ------------------- |
| Main content is visible (LCP)                        | 7      | 2.5 seconds or less |
| Nothing jumps while loading (CLS)                    | 5      | 0.1 or less         |
| A tap gets a response (INP)                          | 5      | 200 ms or less      |
| First load, compressed, without the map              | 5      | 60 KB or less       |
| Results appear after the person has given a location | 3      | 2.5 seconds or less |

- LCP and CLS come from Lighthouse on its default mobile settings, as the median of 5 runs. Scores move between runs, so one run proves nothing.
- INP needs real taps. Before launch we time the main taps in a browser test on a slowed-down processor. After launch we use real visits, at the 75th percentile, which is how [Core Web Vitals](https://web.dev/articles/vitals) are judged.
- The Lighthouse performance number is written down but earns no points, because it repeats these checks.

## Found by search: 20 points

| Check                                                                    | Points | How we measure it                          |
| ------------------------------------------------------------------------ | ------ | ------------------------------------------ |
| The main content of every public page is in the HTML, without JavaScript | 6      | Browser test with JavaScript off           |
| Every public page has its own address, title, description and canonical  | 4      | Test over the built pages                  |
| Every public page can be reached by links and is in the sitemap          | 4      | Test over the built pages                  |
| Hospital pages carry valid `Hospital` and `BreadcrumbList` data          | 3      | Schema.org validator and Rich Results Test |
| Every public page says something the others do not                       | 3      | By eye, on 10 random pages                 |

- Structured data only says what the page itself shows.
- Each hospital has one page. It names the HMOs it lists, with the source and the date checked for each.
- Some towns have a page with all their hospitals and HMOs, and each of the 8 main HMOs has a page with all its places. We do not make a page for every HMO and city pair. Google's [spam policies](https://developers.google.com/search/docs/essentials/spam-policies) name near-identical pages for each city as doorway abuse.
- A Lighthouse SEO score of 100 is not enough. It does not notice that a page is empty without JavaScript.

## Easy to use: 20 points

| Check                                                                       | Points | How we measure it                     |
| --------------------------------------------------------------------------- | ------ | ------------------------------------- |
| 5 of 5 people find a hospital for their HMO without help                    | 6      | Watch 5 people who have not seen it   |
| Few taps from opening the page to Directions                                | 4      | New visitor: 5 or fewer. Returning: 3 |
| Back, refresh and a shared link all land where the person expects           | 4      | Browser test                          |
| Every wait, empty result and failure says what happened and what to do next | 3      | Open each state                       |
| Phone, tablet and desktop each use their space well                         | 3      | By eye at 360, 768 and 1280px         |

The tap limits are a first guess. Settle them at the first scoring.

## Sound code: 10 points

| Check                                                                                                                               | Points | How we measure it |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------- |
| `pnpm check` passes                                                                                                                 | 4      | Run it            |
| Every rule about ERs, distance and listings has a test                                                                              | 3      | Read the tests    |
| A strict content security policy, and no script from another site except Cloudflare Web Analytics, and Turnstile on the report page | 3      | Response headers  |

## How to score

- A check that meets its target earns all its points. A check that is close and has a known fix earns half. Anything else earns 0.
- A check that nobody ran is "not measured" and earns 0. Do not guess.
- Measure the built site, never the development server, which is slower and heavier.
- Write down the date, the commit, the numbers and what was not measured.

## How to improve the score

1. Pick the check that loses the most points for the least work.
2. Change one thing.
3. Measure again in the same way.
4. Keep the change only if the score goes up and every "must pass" still holds. Otherwise undo it.

Stop when what is left costs more than it helps the person looking for a hospital. Targets and points are changed only by the project owner, never to make a version pass.

## Scores

| Date       | Commit  | Accessible | Fast | Search | Easy | Code | Total |
| ---------- | ------- | ---------- | ---- | ------ | ---- | ---- | ----- |
| 2026-12-23 | e61cadb | 20         | 25   | 17     | 12.5 | 10   | 84.5  |

2026-12-23, e61cadb:

- Not measured, so 0 points: a screen reader (5), watching 5 people (6), and the two validators for structured data (3).
- "Every wait, empty result and failure" got half (1.5 of 3). "Find other hospitals near here" said nothing while it looked up the hospital, and nothing when that failed. The commits right after this one fix it.
- Cloudflare adds its own script to each page, about 10.5 KB. `pnpm budget` does not count it. With it, the live home page transfers 59.5 KB of the 60 KB.
