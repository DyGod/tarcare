-- A search now says what it found, and a tap says on what kind of page it was, and the form of a report
-- is counted in steps. Still only totals for a day: never a time, a person, a position, typed words,
-- which hospital, or anything that ties two of them together.
-- A table with a new primary key is made again. The rows from before keep their numbers under
-- 'unknown', which says that nobody knew it when they were counted. The old columns keep their names,
-- so a total over `hmo, town` or over `kind` is the same as before. Without a rowid, adding 1 writes
-- one row.
CREATE TABLE searches_again (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- 'none' when nobody picked one.
  hmo TEXT NOT NULL,
  -- That of the nearest ER, never of the person. 'none' outside the area we list.
  town TEXT NOT NULL,
  -- near: a hospital that lists the HMO is within 5 km. far: the closest is from 5 to 50 km. none: none in
  -- reach. no-hmo: no HMO was picked.
  found TEXT NOT NULL CHECK (found IN ('near', 'far', 'none', 'no-hmo', 'unknown')),
  number INTEGER NOT NULL,
  PRIMARY KEY (day, hmo, town, found)
) STRICT, WITHOUT ROWID;
INSERT INTO searches_again (day, hmo, town, found, number)
  SELECT day, hmo, town, 'unknown', number FROM searches;
DROP TABLE searches;
ALTER TABLE searches_again RENAME TO searches;

CREATE TABLE taps_again (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind TEXT NOT NULL CHECK (kind IN ('directions', 'call', 'share')),
  -- The kind of page, never its address or a hospital.
  page TEXT NOT NULL CHECK (page IN ('home', 'er', 'er-tl', 'hospital', 'unknown')),
  number INTEGER NOT NULL,
  PRIMARY KEY (day, kind, page)
) STRICT, WITHOUT ROWID;
INSERT INTO taps_again (day, kind, page, number)
  SELECT day, kind, 'unknown', number FROM taps;
DROP TABLE taps;
ALTER TABLE taps_again RENAME TO taps;

-- How far people get with the form of a report. 'opened' is one visit of the page. 'sent' is a report that
-- the server took, also one that it dropped as a double. 'refused' is one that the robot check, Turnstile
-- or the limit for a day stopped.
CREATE TABLE report_steps (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  step TEXT NOT NULL CHECK (step IN ('opened', 'sent', 'refused')),
  number INTEGER NOT NULL,
  PRIMARY KEY (day, step)
) STRICT, WITHOUT ROWID;
