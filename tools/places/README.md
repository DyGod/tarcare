# Building the lists of places and spots

1. Download the hospital PDF from [PhilHealth](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/) and turn it into word positions with Poppler: `pdftotext -tsv hospitals.pdf .cache/hospitals.tsv`.
2. Download the [Philippines extract](https://download.geofabrik.de/asia/philippines.html) from Geofabrik. It is about 620 MB.
3. Pull out the health places, towns, barangays and landmarks. This takes about two minutes:

   ```sh
   python3 -m venv .venv && .venv/bin/pip install osmium==4.4.0 shapely==2.0.7
   .venv/bin/python tools/places/extract.py philippines-latest.osm.pbf .cache/osm.jsonl
   ```

4. Match the two: `pnpm places .cache/hospitals.tsv .cache/osm.jsonl`. This writes `data/places.json` and prints how many matched. A place keeps the number it had there, because its page has it in the address. When one is gone or has another name, it stops first and asks you to say so in `data/place-numbers.json`. What people changed by hand is in `data/place-edits.json`, and the places that PhilHealth does not list are in `data/other-places.json`. This leaves both alone, and says when PhilHealth lists one of those now.
5. Pick what people can type: `pnpm spots .cache/osm.jsonl`. This writes `data/spots.json` and prints how many of each kind there are. It needs only steps 2 and 3.

6. Only when the areas that we cover change: `.venv/bin/python tools/places/outline.py philippines-latest.osm.pbf src/rules/outline.ts` draws where people can search. `COVERED_REGION` and `COVERED_PROVINCE` in `build.ts` say which hospitals we take, so change both together.

A match needs a similar name within 25 km of the listed town. Rare words count for more than common ones, so "Cardinal Santos" matters and "Medical Center" barely does.

`choose.ts` decides which spots are worth finding. It drops what nobody would type, such as "Purok 2" or a barangay hall, and landmarks that one town has twice under the same name, because nobody could tell them apart.

Nicknames, short names and names spelled as they sound, such as "MOA" and "kyapo", are written by hand in [`called.ts`](../database/called.ts). Add one there when people type a name the map does not have.

`pnpm db:local` and `pnpm db:dev` put the spots in the database, then the places, the listings and the hospitals that people can type. They skip the spots when the database already has the same list, because writing it uses more than a third of the free plan's daily row writes.
