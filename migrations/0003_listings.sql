-- Which places list which HMO. `place` is the number in data/places.json. It is not a foreign key,
-- because the places are written again on each load.
CREATE TABLE listings (
  place INTEGER NOT NULL,
  hmo TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('website', 'hmo', 'call', 'report')),
  page TEXT CHECK ((source = 'website') = (page IS NOT NULL)),
  checked TEXT NOT NULL CHECK (checked GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  PRIMARY KEY (place, hmo)
) STRICT, WITHOUT ROWID;
