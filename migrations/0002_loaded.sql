-- Which version of a list the database holds, so an unchanged list is not written again.
-- The spots people can type are a whole new table each time, made by tools/database/spots.ts.
CREATE TABLE loaded (
  list TEXT PRIMARY KEY,
  version TEXT NOT NULL
) STRICT;
