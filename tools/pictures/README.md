# Drawing the pictures of the map

The page of each checked place shows one picture of the map around it. We draw them ourselves and keep them in `pictures/`, outside Git. A build without them works, and its pages show none.

They do not come from OpenFreeMap, which draws the map on the site, because [its terms](https://openfreemap.org/tos/) forbid automated collection. We make the map from OpenStreetMap data, and nothing here asks their server for anything.

1. Download the [Philippines extract](https://download.geofabrik.de/asia/philippines.html) from Geofabrik, about 620 MB. It is the same file that [the lists of places](../places/README.md) use.
2. Download [Planetiler](https://github.com/onthegomap/planetiler/releases) 0.11.2, one `.jar` of about 90 MB. It needs Java 25 or newer. Check both downloads against the checksums beside them.
3. Make the map. This downloads about 80 MB more into `data/` of the folder you are in, so run it outside this repo. It took 32 seconds, with 4 GB of memory, and writes about 300 MB:

   ```sh
   java -Xmx4g -jar planetiler.jar openmaptiles --osm-path=philippines-latest.osm.pbf \
     --only-layers=water,waterway,landcover,park,transportation,place \
     --minzoom=12 --maxzoom=14 --output=philippines.mbtiles
   ```

4. Move `philippines.mbtiles` to `.cache/`, or name it with `--map`. Then draw. The first time, run `pnpm exec playwright install chromium`.

   ```sh
   pnpm pictures                          # every picture that is missing
   pnpm pictures 607 58                   # only those of these places
   pnpm pictures --map somewhere/else.mbtiles
   ```

   A picture takes about 0.2 seconds, so all of them take two to three minutes.

## When something changes

The name of a picture is the number of the place and a hash of what it was made from: the position of the place and `LOOK` in [`src/data/pictures.ts`](../../src/data/pictures.ts), which has the size, the pin, the day of the map, and the layers and colours that the map on the site has too. After a change of any of these, the picture has another name. The old one never shows, and `pnpm pictures` draws only what is missing now. So:

- After a corrected position, run `pnpm pictures`. It draws that one.
- After a change of the look, run `pnpm pictures`. It draws all of them.
- For a newer map, repeat the steps above and set `mapDay` to its day. The script stops when the two differ.
- After a change of the font, of MapLibre or of `draw.ts`, the names stay the same. If the pictures should change, delete `pictures/` and run `pnpm pictures`. Phones that have an old one keep it.

`pnpm deploy:dev` and `pnpm deploy:live` run `pnpm pictures` first, which needs no map when none is missing. A deploy is refused when a checked place has no picture as it should look now.

## What is on a picture

- It is at most 15 KB. A picture of a dense city gets there with a lower quality.
- It goes further out until the name of a town or of a part of a city shows, up to zoom 12. If none does, it stays close.
- A name gives way to the pin and to the edges, so none is cut in half.
- Only a place whose position is `sure` gets one, because a pin looks certain.

`made-up.webp` is not a real map. `made-up.ts` gives it to every checked place but one, so that `pnpm check` and `pnpm e2e` see pages with and without a picture on any computer. It is as heavy as a picture may be, for `pnpm budget`. A build with it cannot be deployed.
