-- Recherche du catalogue (F2) : tolérance aux fautes (pg_trgm) et insensibilité aux accents (unaccent).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;
