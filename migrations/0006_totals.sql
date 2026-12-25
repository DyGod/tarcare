-- How many searches we answered, and how many taps, on each day in Manila. Only these columns: never a
-- time, a person, a phone, a position, what someone typed, or anything that ties two of them together.
-- Without a rowid, adding 1 writes one row.
CREATE TABLE searches (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- 'none' when nobody picked one.
  hmo TEXT NOT NULL,
  -- That of the nearest ER, never of the person. 'none' outside the area we list.
  town TEXT NOT NULL,
  number INTEGER NOT NULL,
  PRIMARY KEY (day, hmo, town)
) STRICT, WITHOUT ROWID;
CREATE TABLE taps (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind TEXT NOT NULL CHECK (kind IN ('directions', 'call', 'share')),
  number INTEGER NOT NULL,
  PRIMARY KEY (day, kind)
) STRICT, WITHOUT ROWID;
-- The town with its province, because some towns share a name. The totals use it.
ALTER TABLE places ADD COLUMN area TEXT NOT NULL DEFAULT '';
