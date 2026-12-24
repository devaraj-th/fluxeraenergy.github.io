CREATE INDEX IF NOT EXISTS records_full_text ON records USING GIN (to_tsvector('simple',title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location));
