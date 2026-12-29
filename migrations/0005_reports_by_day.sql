-- Finds the newest reports about a listing without reading the old ones.
DROP INDEX reports_by_listing;
CREATE INDEX reports_by_listing ON reports (place, hmo, came);
-- The Worker now reads every place at once, and keeps them for some minutes.
DROP INDEX places_by_lat;
