-- What visitors sent, waiting for a person to check it. Only the fields of the form and the time it
-- came: never a name, an IP address, a browser or a location. The numbers are never used again, so
-- the admin can tell which reports it has seen.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  came TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ')),
  place INTEGER NOT NULL,
  hmo TEXT NOT NULL,
  -- 0 is only a reason to remove a listing. It is never published as "refused".
  accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  how TEXT NOT NULL CHECK (how IN ('told', 'called', 'hmo', 'saw')),
  link TEXT CHECK (link GLOB 'http://*' OR link GLOB 'https://*')
) STRICT;

CREATE INDEX reports_by_listing ON reports (place, hmo);
