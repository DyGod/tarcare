CREATE TABLE places (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hospital', 'infirmary')),
  level INTEGER CHECK ((kind = 'hospital') = (level IS NOT NULL)),
  town TEXT NOT NULL,
  phone_show TEXT,
  phone_dial TEXT CHECK ((phone_show IS NULL) = (phone_dial IS NULL)),
  lat REAL NOT NULL,
  lon REAL NOT NULL
) STRICT;

CREATE INDEX places_by_lat ON places (lat, lon);
