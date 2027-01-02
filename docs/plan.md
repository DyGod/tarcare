# Plan

## Who it is for

Someone who needs a hospital soon but whose life is not at risk: a high fever, a bad cut, a sick child at night. They have time to choose a hospital that lists their HMO, and little patience for a slow page.

## What people see

1. Eight HMO buttons, "No HMO" and a list of the rest. The phone remembers the choice. "No HMO" lists all the nearest hospitals and infirmaries.
2. "Use my location", or a box to type a city, town, barangay, hospital or landmark. For someone who comes back, both answers may be there already. The start still waits for "Show hospitals", and so it does when an answer is changed there. A link to results opens them at once. Both questions open as a sheet at the bottom of a phone, and in the middle of a larger screen. The sheet with the box stands above the keyboard, and once someone types it takes all the height there is, so that the box stays put while the list under it changes.
3. A list of the nearest matches. Each card shows the name, the straight-line distance beside the city, the phone number beside the level as a small hospital with "L3" or "Inf", a check mark with the date we checked, a speech bubble that suggests an update, Call and Directions. The name leads to the page of the hospital. When nothing matches, the tarsier sits on the list, and the list has the nearest hospitals of any kind.
4. The nearest ER, pinned on top unless it is the first card, and marked "ER" in the list. When it is more than 25 km away and an infirmary is closer, that shows too. "Nearest ER now" shows this without asking for an HMO. So does `/er/`, a page of its own that someone can save or send. It needs one tap, and none when the phone already allows the location. It also says what the levels mean. The same page is there in Filipino, at `/pinakamalapit-na-er/`. What was asked and the nearest ER stay on screen while the list goes by, unless the screen is too low for that.
5. A form to report a change, called "Suggest an update" on the site. It does not ask for a name.
6. A map, loaded only when tapped. It fills the window, and everything else lies on it. On a phone, the list is a drawer that a tap or a drag pulls up over the map. With room, it is a column on the left. Its pins have the numbers of the list, and the nearest ER is a red square. A tap on a pin or a row shows that hospital on a card, with its number, and draws a straight line to it from the person. The credit of the map stays along the lower edge, and nothing covers it. The nearest ER stays in view all the time.
7. A page for each hospital. One card has its name with Share, a low picture of the map with the tarsier, a row for each fact with its icon, and Call and Directions. The facts are the town and street, the phone number, its own website, and its level with who owns it, the government or not. On a phone all of that is on the first screen, because people send each other this page. Under it, a red line leads to the nearest ER, and a second card is the Accredited HMO List, with how many there are. Each HMO shows its card and a check mark with the date we checked. Under the list, a short line says where all of them come from, and there is one button for each page that we have them from. The owner decided on 28 December 2026 that this is there once, and not at each HMO. Search engines can find these pages. Share sends the short link of the page. Someone who already allows their location also sees how far it is, in a straight line.
8. Lists of all hospitals, by province and by town. For some towns, a page says which of its hospitals list which HMO, and which ERs are nearest just outside it. They work without JavaScript. All of them have the same parts: a card that says what the page is about, the red line to the nearest ER, a card for each group with its name in a green band, and a link to suggest an update.

When a request fails, the page shows the last results saved on the phone, with when they were saved and what they are for, and a link that searches Google Maps for hospitals nearby. The site itself opens without a signal after a first visit.

## Rules

- The terms page says that a missing HMO means we do not know. No page ever says a hospital refuses an HMO.
- The nearest ER is always a Level 1 to 3 hospital, however far it is. Hospitals for mental health only are left out, by number in `src/rules/nearby.ts`. The owner decided that on 2 January 2027.
- The server uses a location to answer one request. It does not store or log it. We keep only [totals](#totals), which say nothing about a person.
- Nobody can pay for a higher position.
- There is one page for each hospital, and one for each town where we know enough. See [Town pages](#town-pages). Each of the 8 main HMOs has one too, as in [HMO pages](#hmo-pages). There is none for HMO and city pairs. Those would be near copies of each other, which search engines treat as spam.

## How it is built

| Part            | Choice                                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Page            | Astro, static, with plain TypeScript                                                                                                  |
| API             | One Cloudflare Worker with Hono: nearby, place search, report, tap                                                                    |
| Data            | Cloudflare D1. A published change can take 5 minutes to show, because the API keeps the places and listings in memory                 |
| Hospital pages  | Built ahead of time from the same files that fill the database. See [Hospital pages](#hospital-pages)                                 |
| Map             | MapLibre with OpenFreeMap, about 420 KB, loaded only after a tap. The page of a hospital has a picture of it, which we draw ourselves |
| Offline         | A small service worker keeps the site's own files on the phone. See [Offline](#offline)                                               |
| Spam protection | Rate limits, quiet checks, and Turnstile on the report form                                                                           |

First load budget: 60 KB compressed, page painted within 1.5 seconds and results within 2.5 seconds on a throttled phone. We confirm these numbers when the first page is measured.

## Order of work

| #   | What someone can do once it lands                                                      | State |
| --- | -------------------------------------------------------------------------------------- | ----- |
| 0   | See how many places we can put on a map, and how many hospitals list their HMOs online | Done  |
| 1   | Compare five phone prototypes                                                          | Done  |
| 2   | Allow GPS and see the nearest places, at dev.tarcare.com                               | Done  |
| 3   | Type a place instead of using GPS                                                      | Done  |
| 4   | Pick an HMO and see matches with dates, Directions and Call                            | Done  |
| 5   | See the nearest ER whatever the HMO                                                    | Done  |
| 6   | Edit and publish listings from the admin                                               | Done  |
| 7   | Report a change                                                                        | Done  |
| 8   | Still get help when the signal drops                                                   | Done  |
| 9   | Open the map                                                                           | Done  |
| 10  | Find a hospital's own page from a search engine, with the HMOs it lists                | Done  |
| 11  | Save or send the address of any results, and open the same again                       | Done  |
| 12  | Open `/er/`, and see the nearest ER after one tap                                      | Done  |
| 13  | Send the page of a hospital, with Directions on top                                    | Done  |
| 14  | See on a picture of the map where a hospital is                                        | Done  |
| 15  | See our name and a picture with a link, on Google and in a chat                        | Done  |
| 16  | Find which hospitals in one town list an HMO, on one page                              | Done  |
| 17  | Read the page for the nearest ER in Filipino                                           | Done  |
| 18  | Know which HMOs and towns people look for, from totals that say nothing about a person | Done  |
| 19  | Use the site at its own address                                                        | Done  |

On 26 December 2026 the owner approved the words of 17, in `src/pages/pinakamalapit-na-er.astro`, and for 18 [what we count](#totals) and the terms page.

Update the state in the pull request that changes it. Steps 3 to 18 can be built without the owner. Before they land, the owner agrees to the look of the pictures of 14, the towns of 16, the words of 17 and the counting of 18. Step 6 comes after 7, because the admin reads reports.

## Since the launch

The owner had tarcare.com put online on 29 December 2026, with [`pnpm deploy:live`](#what-each-site-shows), and its Worker got the secret of [Turnstile](#turnstile) right after. Still to do:

- Check the map positions marked `check`. tarcare.com leaves out those that are left: the search does not find these places, and their pages give no directions. When one of them is the nearest ER, it shows one farther away and does not say so. Place the hospitals that have none. The admin lists and counts both.
- Know what a flood can use. The Cloudflare account is on the paid Workers plan, which has 25 billion row reads and 50 million row writes a month. A place search reads about 200 rows. `ALL_PLACES` in `wrangler.jsonc` stops them at 1,200 a minute at one location of Cloudflare, which is at most about 10 billion rows a month. When it is reached, only the place search says to wait, and the nearest ER goes on. dev and live share the account.
- Have the terms and the emergency wording checked by someone qualified, in Filipino too.
- Test on a real iPhone and Android phone, with a screen reader.

## When the site is down

`.github/workflows/up.yml` runs [`tools/up/check.ts`](../tools/up/check.ts) twice an hour. It asks tarcare.com for the start, the page of a hospital, `/robots.txt`, and one town and that hospital from the database, without adding to the totals. When something is still wrong after 4 tries in about 2 minutes, the run fails, and GitHub sends an email to whoever last changed its schedule, if their notifications for Actions are on.

GitHub starts it only from `main`, sometimes late or not at all, and turns it off after 60 days without activity in the repo. So no email does not prove that the site is up. The Actions tab has the last run, and the button to turn it on again.

## Hospital pages

- `/hospitals/652/` is the page of place 652. A corrected name does not change it. Neither does a new list from PhilHealth, because `pnpm places` keeps the number that a place has and never uses one again.
- Every place has a page, also one that is not on the map yet. That page says so, and offers a search on Google Maps in place of directions. A place whose position nobody has checked gets directions, and the page says that nobody checked it. Both say so where the others have their picture.
- A place from `data/other-places.json` is not in PhilHealth's list, and its page says so above the address. The owner allowed such places on 29 December 2026, once we know that each is open. [data/README.md](../data/README.md) has the rules.
- The words are few, but the page always says that a plan can still exclude the hospital, that we do not know about an HMO that is not there, and that an infirmary may not have an ER. The first stands above the list, because whoever finds their HMO stops reading there.
- `data/websites.json` has the websites of the hospitals. Without one, the same row searches Google Maps for the hospital, but not when the large button does that already. [data/README.md](../data/README.md) says which websites belong there.
- A picture shows where the place is. In a circle is our map, with a pin at the place, one at the nearest hospital that we are sure of within 4 km, and a dot with a dotted line to the place. The tarsier looks over it. Around it is a map in the greys and blues that people know. The dot is only an example of where someone could be, because the picture is the same for everyone, and its text for screen readers says so. The owner chose this look on 31 December 2026. A page cuts off its sides where it needs to, and never the circle. On a very low screen the picture is narrower. It leads to directions too. Only a place whose position is checked has one, because a pin looks certain. `src/rules/picture.ts` says where everything on it stands. `src/browser/drawn-map.ts` and the pictures share their layers, in `src/rules/map-layers.ts`. [tools/pictures/README.md](../tools/pictures/README.md) says how to draw them. They are not in Git, and a build without them has pages without a picture.
- The name of a picture has a hash of the two positions and the look it was drawn from. So a page never shows an old one, and phones can keep it for a year. The service worker keeps none.
- `/hospitals/` lists the provinces, and each province has a page with its places by town. Metro Manila counts as one province, and so does each city that is in none. Each town is a card of its own there, and its name stays in view while its places go by. Every name of a province, town or HMO in these lists has the number of places behind it. For each place these pages show the cards of at most 4 of the HMOs it lists, and how many more there are. The owner decided that on 28 December 2026. Before that they named no HMO. A place without a listing says "HMOs not known yet" there. All places in a list have the same height, that of the longest name. A tap anywhere on a place opens its page. The name is the only link to it, and covers the rest. The names of all its HMOs and the days are there, and on the [page of its town](#town-pages) when that has one.
- The last card of a place with a position lists the 5 nearest hospitals within 50 km (never infirmaries), with ordinary links to their pages, so people and search engines can go on. It says that distances are in a straight line and that the list is not for emergencies, and claims no HMO. Without a hospital in reach it is left out. A place without a position links to its province instead. `Search your HMO at other hospitals near here` still opens our search.
- `src/browser/hospital.ts` does two things on the page of a place: Share and the distance. Share opens the share menu of the phone with the short link. Without such a menu it copies the link, and when that fails too, it shows the link. The distance has its room from the start and stays empty when we may not look, so nothing moves.

The pages change only with a deploy, so publishing from the admin leaves them behind until then. `pnpm deploy:dev` checks everything with the sample, draws the pictures that are missing, makes the listings again from what the admin has, builds with those, tests those pages, fills the database from the same files, and deploys. `tools/deploy/steps.ts` has these steps for both sites. When one goes wrong, nothing after it runs. Before any deploy, also a plain `wrangler deploy`, wrangler runs `tools/built/deployable.ts`. The build says in `built-from.json` what it was made from, and the deploy is refused when that is:

- the sample
- pages for another site
- without the picture of a checked place, as its position and our look are now
- not what the listings and `data/` say now, down to a street and the list of town pages
- with the made-up list of town pages
- other code than what is here now, in the commit or not yet in one
- not the data of the database. This is worked out from what the pages show, so pages with a position that the database leaves out are refused too

To go back to an older version, check out its commit and run the deploy of that site. `wrangler rollback` is faster, but it skips these checks and brings back the old pages with the new database. Use it only until the real deploy is done.

## What each site shows

`src/data/site.ts` says it once, and the pages, the database and the check before a deploy all follow it. `FOR_SITE` names the site. Without it, that is `local`. Three files read that setting: `src/data/this-site.ts` for the pages, `tools/database/fill.ts` and `tools/built/deployable.ts`. Code that must know what another site shows, such as a tool or the admin, asks `shownOn` in `src/data/shown.ts` for it by name.

| `FOR_SITE` | Site               | Listings                                                                      | Positions nobody has checked | Command            |
| ---------- | ------------------ | ----------------------------------------------------------------------------- | ---------------------------- | ------------------ |
| `live`     | tarcare.com        | `admin/data/live-listings.json`, without the lists of HMOs that did not agree | Left out                     | `pnpm deploy:live` |
| `dev`      | dev.tarcare.com    | `admin/data/listings.json`                                                    | Shown, and the page says so  | `pnpm deploy:dev`  |
| `local`    | This Mac and tests | The made-up `data/sample-listings.json`                                       | Shown, and the page says so  | `pnpm dev`         |

- A position that a site may not show is taken out when the places are read, so nothing after that can show it.
- `pnpm deploy:live` is `pnpm deploy:dev` for tarcare.com. Both make their file of listings again, so that this is never older than a scrape, an edit or the permissions. Before `pnpm deploy:live`, run `pnpm listings:live` in `admin/` and read which HMOs agreed, and to what. Only the project owner runs it. At its end it [tells Bing which pages changed](#indexnow).

## Town pages

A town gets a page when at least 5 of its Level 1 to 3 hospitals list an HMO that we know of. Every listing that tarcare.com may show counts, and that includes an HMO's own list once that HMO has agreed. A list without that permission never counts. The page then stays, also when listings go later, so that its address keeps working. To add towns, make the listings of tarcare.com first, with `pnpm listings:live` in `admin/`:

```sh
pnpm town "Quezon City" "San Jose, Batangas"
```

- It always checks each town against the listings of tarcare.com, which are already without the lists that may not be shown, and never against those of dev. The tool asks for that site by name, so `FOR_SITE` changes nothing here. It writes all of them to `data/town-pages.json`, or none and why. Commit that file. The next deploy has the pages, the links to them and their lines in the sitemap.
- The build does not check the rule again, because it cannot tell a town that lost listings from one that never had them. Each line has a seal that only `pnpm town` writes. A line that is typed or changed by hand has a wrong one, and then every build and `pnpm check` stop. Never delete a line, because people and search engines keep its address.
- `/hospitals/metro-manila/quezon-city/` is the page of a town, and `#icare` its part for one HMO. A city that is in no province, such as Davao City, keeps the address that it has as a province, and that page then has all of this. `src/components/Town.astro` is the page of both.
- The page never counts an infirmary as a hospital, and has no part for an HMO that no place there lists. It says that we do not know about a missing HMO, and never that a list is complete.
- Each HMO has a card of its own there, with its places and the day we checked each. The list of all hospitals under it shows only a few cards for each, as on the page of a province. The owner decided that on 28 December 2026.
- The red line goes to `/er/`, because someone in a large city can be far from its center.
- The nearest ERs outside the town are measured from the point that the search uses for its name.
- `pnpm check` and `pnpm e2e` use a made-up list from `tools/towns/made-up.ts`, which `TOWNS` names. One town in it has no listings, as if they went later. A build with it cannot be deployed.

## On Google and in a chat

- `src/components/Layout.astro` puts the same words in the tags for a chat as in the title and description of the page, with a picture. A hospital with a picture of the map has the same one there, larger and with our mark and the credit in it, as a JPEG because not every chat app takes WebP. All other pages share one. These pictures are for robots only: no page shows them and no phone loads them. Every page allows Google to show its picture large. The page for a wrong address has no such tags.
- `src/components/logo.svg` is the logo, and `src/components/Brand.astro` puts it in the header of every page. `src/components/icon.svg` is its mark without the word, for the tab of a browser.
- `pnpm looks` draws the shared picture, `src/components/icon.png` and `public/apple-touch-icon.png` from the two, our tarsier, colours and font. After a change of any of these, run it, look at the files and commit them.
- The two icons for a tab are in each first load: `icon.svg`, and `icon.png` for a browser that shows no SVG there and for Google. `public/apple-touch-icon.png` is not: an iPhone asks for it by that name when someone puts the site on their home screen, so no page links to it. Only the data for search engines on `/about/` names it, as the `logo` of the organization.
- The tags always name tarcare.com, as the canonical address does, also at dev.tarcare.com. So until tarcare.com has the site, a chat app finds no picture, also for a link to dev.
- `src/pages/index.astro` tells search engines the name of the site. They read it only on the start. It names TarCare as its `publisher`, through the `@id` that `src/rules/organization.ts` gives to the `Organization` on `/about/`, which has the name, address, logo and support email, and nothing more.
- `/about/` is linked from the foot of every page, next to the terms. It says that a missing HMO means we do not know, and where each kind of information comes from. It says that TarCare runs the site, with the support email, and names no company or person. The owner decided that on 28 December 2026. The terms say the same. It is not kept for use without a signal, because the pages that are add to what every phone downloads.
- The data of a hospital has its point on the map only when its page shows the picture of the map. Its own website is there too, as `sameAs`, when the page links to it.
- `/sitemap.xml` names four sitemaps: `sitemap-hospitals.xml` has the page of each place, `sitemap-places.xml` has `/hospitals/` and the pages of provinces and towns, `sitemap-hmos.xml` has `/hmo/` and the pages of the HMOs, and `sitemap-pages.xml` has the rest. Each page is in exactly one. Give only `/sitemap.xml` to Google Search Console, which then says for each of the four how many pages Google keeps. It gives no day for the four, because we do not know one.
- `robots.txt` keeps every robot out of `/api/`, because each search there adds to the [totals](#totals). All pages are open to all of them, also for AI search, agents and training. The owner decided that, so it has no rule for a single robot.
- The sitemap gives a day only for a page with listings, of a hospital, a town or an HMO: the newest day that one of them was checked. A deploy that changes other things on a page does not change that day.

## IndexNow

[IndexNow](https://www.indexnow.org/documentation) tells Bing and some other search engines that a page changed, so that they read it again sooner. Google does not use it. `pnpm deploy:live` sends the addresses that are new, changed or gone, and no others. `tools/indexnow/` does it, and no other command runs it.

- Each build has `page-marks.json`, with every address and a mark of what its page says: the title, the description, the data for search engines, the words, the days and where the links go. A new style, script, picture or foot of the page changes no mark, because IndexNow asks for real changes only.
- Before the deploy, `pnpm indexnow before` keeps the marks that tarcare.com has then, in `.cache/`. It runs before the database is filled, so that a slow answer never keeps the new database with the old pages. Right after the deploy, `pnpm indexnow send` compares them with those of the build. What to compare with comes from the site itself, so it works from any computer.
- When tarcare.com has no such file yet, every page counts as new. That is so at the first deploy with this, and after a return to older code.
- It sends nothing when the build is not for tarcare.com, or when tarcare.com does not show that build within about half a minute.
- It never fails a deploy. When it cannot go on, it prints one line that starts with "IndexNow was not told". Run `pnpm indexnow send` to try again, on the same computer and before the next build. A page that is missed this way is still in the sitemap.
- To see what a deploy would send, run `FOR_SITE=live pnpm build:real` and then `pnpm indexnow dry-run`. It sends nothing.
- The key is in `tools/indexnow/tell.ts`, and the build puts it in a file with its name. The file proves that the site takes part. IndexNow says that only we and the search engines should know the key, but this repo is public, so anyone can read it here. With it, someone can ask search engines to read pages of tarcare.com again and use up how often we may ask, and nothing else.

## HMO pages

People search for "{HMO} accredited hospitals", so each of the 8 HMOs with `main: true` in `src/rules/hmos.ts` has `/hmo/{id}/`, and `/hmo/` lists them with how many places we know. The owner approved these on 28 December 2026. No other HMO has one, and none has a link. There are no pages for an HMO and a city together.

- A page has every hospital and infirmary that lists the HMO in the listings of the site being built, by province, and by city for Metro Manila. Cities come first, then provinces A to Z. Each group has an id and is in the list at the top. A row has the name as a link, the town, the phone, the level, the day we checked and, only where it differs from the rest of its group, where the listing is from. A source is said once for the page, or else once for each group. `src/rules/hmo-pages.ts` has the words.
- Infirmaries are marked as such, and counted apart from hospitals. An HMO with no place yet still has its page, which says that we do not know.
- When most places come from the HMO's own list, the page says so, and that TarCare is still not that HMO. It never says official, complete, partner or endorsed, and it links to no HMO's own website, because the repo has none.
- The button "Nearest {HMO} hospital to me" goes to `/#hmo={id}&near=here`. A link never makes the browser ask for the location: the start has both answers filled in and waits for "Show hospitals". When the phone already allows it, the results open at once.
- Linked from: the name of each main HMO on a hospital page, the HMO's card on a town page, a row of links on the start, the pages of provinces and `/hospitals/`, which also link `/hmo/`. The foot has no link, because "HMOs" makes it wrap to a second line at 1200px.
- The sitemap gives each HMO page the newest day that it shows. `/hmo/` has none. The page has no script and only a `BreadcrumbList`.
- With the real listings an HMO can have hundreds of places. `pnpm budget` covers these pages, and a row stays light: a phone number, a day and at most one line of words.

## In Filipino

- Only the page for the nearest ER is there in Filipino. `/er/` and `/pinakamalapit-na-er/` are one component, `src/components/NearestEr.astro`, and each page holds only its words. So both have the same parts, except the line in Filipino that says what is in English. A change to the words of one also belongs in the other, and the project owner checks each Filipino sentence.
- The words are those of everyday talk in Metro Manila, also when they are English: ER, HMO, directions. They say "kayo" and "ninyo", without "po", as the English page is polite but short.
- The results, the sheets and the messages stay in English, and the page says so. In the HTML they have `lang="en"`, so that a screen reader does not read them as Filipino.
- Each page is its own canonical, keeps its own path and title through Back and refresh, and links to the other one. "Nearest ER now" on the start goes to `/er/`.
- `ER_VERSIONS` in `src/rules/address.ts` tells search engines about both pages, on each of them. [Google](https://developers.google.com/search/docs/specialty/international/localized-versions) reads only codes of two letters there, so Filipino is `tl` for it, and `fil` everywhere else. `x-default` gives people with any other language the page in English.

## Totals

We count what people look for, so that we know which HMOs and towns to collect first, and whether they get help, and how far people get with the form for an update. This is all of it, in three tables:

| Table          | One row is                                                                               | Adds 1 for                                                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `searches`     | A day, an HMO or `none`, the town of the nearest ER or `none`, what it `found`, a number | Each search that we answer                                                                                                                                                                                   |
| `taps`         | A day, a kind, the kind of `page`, a number                                              | Each tap on Directions, Call or Share, in the results, on the map or on the page of a hospital. The picture of the map and the street there lead to directions and the number there calls, so they count too |
| `report_steps` | A day, a `step` (`opened`, `sent` or `refused`), a number                                | Each time the form of a report is opened, taken or refused. See below                                                                                                                                        |

- One search is one answer of `/api/nearby`: also after a refresh or Back, near a hospital that is left out, or for a robot that does not follow `robots.txt`, because to tell these apart we would have to know who asked. The last results on the phone count for nothing. A place search that found nothing is not counted, on purpose.
- `none` for the HMO is a search for the nearest ER, or for all hospitals by someone without an HMO.
- `found` says whether the HMO can be had near the person, from `src/rules/found.ts`: `near` when a hospital that lists the HMO is within 5 km, `far` when the closest one is from 5 to 50 km (`REACH_KM`), `none` when none is in reach, and `no-hmo` when no HMO was picked. Only a hospital counts, not an infirmary. The hospital in `except` does not count. A place outside our area has `none`. It looks at every hospital, and not at the 20 that an answer shows. A border belongs to the closer word.
- `page` says the kind of page that a tap was on: `home`, `er` (in English), `er-tl` (in Filipino) or `hospital`. The page sends only that word, which it has in `data-tap-page` of its `body`. It never sends its address or the number of a hospital, and the Worker takes no other word. A page that has `data-directions`, `data-call` or `data-share` and a script must have one, and `tools/built/pages.test.ts` checks that.
- The steps of the form: `opened` once for each visit of the page (not for a refresh or Back), by `POST /api/opened`. `sent` when the server took the report, also when it quietly dropped a double. `refused` when the robot check, Turnstile or the limit of 200 a day stopped it. A mistake that the person can correct (400, 413, 415) and the 429 of a limit count as none of these. When the call to Turnstile itself fails, the answer is a 500 and it counts as none: that says nothing about a robot, and a visitor then tries again. The words of a refusal are the same for every check, and counting comes after the answer, so a robot still learns nothing.
- The day is the one in Manila. The town is that of a hospital, with its province, and never that of the person or what they typed. Outside our area it is `none`.
- Nothing ties two rows together, or a tap to a search. We keep no time, IP address, browser, position, typed words or name of a hospital. The body of a tap is only its kind and the kind of page, and it is sent without cookies and without the address of the page.
- Rows from before `found` and `page` were counted have the word `unknown` there (migration 0007 made the tables again with the new primary keys, and kept every number). A total over `hmo` and `town`, or over `kind`, adds them up as before.
- Counting comes after the answer. When it fails, that 1 is lost, the log says only the kind of error, and nobody notices. When the limit is full, the log says only `Not counted: the limit for <kind> is full`, with `searches`, `taps`, `opened`, `sent` or `refused`.
- Each 1 is one row write. `TOTALS` in `wrangler.jsonc` stops at 120 a minute for each of those 5 kinds, for everyone at one location of Cloudflare together. A flood through one location then writes at most 5 × 120 × 60 × 24 = 864,000 rows a day, or 25.92 million in 30 days, of the 50 million in the paid plan. A second location would nearly use the rest. The reports themselves stop at 200 a day, about 12,000 rows in a month. In a busier minute the totals are too low. `TAPS` is a count for each network: 20 a minute for taps and for opening the form, each with its own key, so that one visitor cannot use up the 120.
- Anyone can send searches, so the totals are a hint and no proof.
- A page of a town has no script, so a tap on a phone number there is not counted. Nor is a link that someone opens with the middle button of a mouse, or from the menu of the browser.
- A small total can be one person. Whatever shows these totals leaves out those under 5 and names no day, as these do. The admin does the same.

```sh
pnpm exec wrangler d1 execute DB --remote --env dev --command "SELECT hmo, town, sum(number) AS total FROM searches WHERE day >= date('now', '-30 days') GROUP BY hmo, town HAVING total >= 5 ORDER BY total DESC LIMIT 50"
pnpm exec wrangler d1 execute DB --remote --env dev --command "SELECT kind, sum(number) AS total FROM taps WHERE day >= date('now', '-30 days') GROUP BY kind HAVING total >= 5"
pnpm exec wrangler d1 execute DB --remote --env dev --command "SELECT found, sum(number) AS total FROM searches WHERE day >= date('now', '-30 days') AND hmo <> 'none' GROUP BY found HAVING total >= 5"
pnpm exec wrangler d1 execute DB --remote --env dev --command "SELECT step, sum(number) AS total FROM report_steps WHERE day >= date('now', '-30 days') GROUP BY step HAVING total >= 5"
```

`pnpm town` takes a town as it is written there.

## Turnstile

Cloudflare Turnstile checks that a person sent a report. The owner agreed to it on 28 December 2026, for the report form only. dev.tarcare.com and tarcare.com share one widget. Its site key is in `src/data/site.ts`. A site with a key has the widget and a wider content security policy on the report page only, and the terms page says so. This Mac and the tests have none, so they load nothing from another site.

The Worker takes only an answer from our own form, on the address that the report was sent to. It checks this only when it has the secret, so do both, in this order:

1. Deploy, so that the form has the widget.
2. Right after, give that Worker the secret, `TURNSTILE_SECRET`. It stays there through later deploys.

With the secret and no widget, every report is refused. With the widget and no secret, every report is taken. So never deploy older code, from before the site key, without `wrangler secret delete TURNSTILE_SECRET` first. Each Worker has its own secret: `wrangler secret list --env=` shows if that of tarcare.com is there.

## Addresses

| Address                                  | Opens                                                                |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `/#hmo=icare&near=here`                  | Results near the person                                              |
| `/#hmo=icare&near=pasig`                 | Results near a city or town                                          |
| `/#hmo=icare&near=san-fernando,pampanga` | The same, for a name that several share                              |
| `/#hmo=none&near=here`                   | All hospitals near the person, for someone without an HMO            |
| `/#hmo=icare&near=cubao,quezon-city`     | Results near a smaller place                                         |
| `/#hmo=icare&near=652`                   | Results near hospital 652. `&others=1` leaves that one out           |
| `/#hmo=icare&near=pasig&map=1&at=652`    | The same results on the map, with hospital 652 chosen                |
| `/er/`                                   | The first screen for the nearest ER, or that ER when we may look     |
| `/er/#near=here`                         | Only the nearest ER. Also takes a place, and `map=1`                 |
| `/pinakamalapit-na-er/`                  | `/er/` in Filipino. Takes the same after the `#`                     |
| `/map/`                                  | Sends to `/#near=here&map=1`                                         |
| `/h/652`                                 | Sends to `/hospitals/652/`                                           |
| `/?hmo=icare&near=pasig`                 | The same as with a `#`, for people who type it. It then gets the `#` |
| `/report/#at=652`                        | The form, for hospital 652                                           |
| `/hospitals/metro-manila/quezon-city/`   | A town, when it has a page. `#icare` goes to one HMO                 |
| `/about/`                                | Where the information comes from, how we check it, who to tell       |
| `/hmo/`, `/hmo/maxicare/`                | The 8 main HMOs, and every place we know that lists one              |

- `tools/database/spots.ts` works out the slug of each spot, which is what an address calls it. No two are the same. To look one up, the API searches for the words in it and returns only the spot that has exactly this slug, or the only city or town with that full name, as in `pasig-city`.
- `/`, `/er/` and `/pinakamalapit-na-er/` are one component, `Finder.astro`, with one script. Each has its own first screen, and shows the results of the HMO and of the ER. So "Nearest ER now" goes to `/er/#near=here` without loading a page. After a refresh there, Back loads the start.
- `public/_redirects` has the short links. `/h/652` is a 301, which phones and search engines may remember, because a hospital keeps its number. `/map/` is a 302, because what it opens can change.
- A name that several spots share opens the sheet to pick one. Once one is chosen, the start says its area too, as in "San Juan, La Union". A city does so only when another city or town has its name, and a hospital never does, because its row in the database does not depend on the others. An HMO or a place that we do not know stays empty, and the page says so. It is never turned into another one. The start never shows the words of a link as the name of a place.
- What comes after a `?` does reach the server. Only people type that, and none of our links has it. The page changes it to a `#` at once.
- The HMO of a link is used, but does not become the one someone picked. Only the last results name it. Someone who picked another one can take that with one tap.
- A link never makes the browser ask for the location. The start then shows what the link says, and one tap goes on.
- A link that is opened, or an address that is changed by hand, is a new visit. The start comes before it, so that Back leads there.

## Offline

`src/offline/on.ts` is the service worker. It keeps the start, `/er/` in both languages, report and terms pages with their files, as one version. The page in Filipino adds about 7 KB to the 65 KB that each phone gets after its first page. Without it, those who read Filipino would be the only ones whose page for an emergency does not open. The build puts a mark in each page, so that a page from another version is never saved as part of it. A page comes from the network first, and from the phone when that fails or takes longer than 3 seconds. The API always needs the network, and so do the pages of hospitals and towns and the short links, which the service worker leaves to the browser. The page itself keeps the last results (`src/rules/last.ts`). A place in a link cannot be looked up without a signal, so the page then shows the last results too, and what they are for.

To switch it off for everyone:

1. Deploy each site with it: `OFFLINE=off pnpm deploy:live`, and the same with `deploy:dev`. Then `/sw.js` is `src/offline/off.ts`, which deletes the saved files and removes itself the next time someone opens the site with a signal.
2. Every later deploy needs `OFFLINE=off` too, or it is on again.

Never remove `/sw.js` from the site. Phones that have it would then keep the old one.

Safari deletes all of this when someone uses it for 7 days without opening the site.

## Not in the first version

Doctors, clinics, dentists, coverage by plan, accounts, live votes, HMO logos, ads and exact street addresses. The rest of the Visayas and Mindanao comes later.
