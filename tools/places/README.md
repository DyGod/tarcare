# Building the list of places

1. Download the hospital PDF from [PhilHealth](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/) and turn it into word positions with Poppler: `pdftotext -tsv hospitals.pdf .cache/hospitals.tsv`.
2. Download the [Philippines extract](https://download.geofabrik.de/asia/philippines.html) from Geofabrik. It is about 620 MB.
3. Pull out the health places and towns:

   ```sh
   python3 -m venv .venv && .venv/bin/pip install osmium==4.4.0
   .venv/bin/python tools/places/extract.py philippines-latest.osm.pbf .cache/osm.jsonl
   ```

4. Match the two: `pnpm places .cache/hospitals.tsv .cache/osm.jsonl`. This writes `data/places.json` and prints how many matched.

A match needs a similar name within 25 km of the listed town. Rare words count for more than common ones, so "Cardinal Santos" matters and "Medical Center" barely does.
