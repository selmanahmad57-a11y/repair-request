CREATE TYPE "public"."garage_location_source" AS ENUM('geocoder', 'registry');--> statement-breakpoint
CREATE TABLE "garage_hours" (
	"garage_id" integer NOT NULL,
	"weekday" smallint NOT NULL,
	"slot" smallint NOT NULL,
	"opens_at" time NOT NULL,
	"closes_at" time NOT NULL,
	CONSTRAINT "garage_hours_garage_id_weekday_slot_pk" PRIMARY KEY("garage_id","weekday","slot")
);
--> statement-breakpoint
CREATE TABLE "garage_languages" (
	"garage_id" integer NOT NULL,
	"language" varchar(16) NOT NULL,
	CONSTRAINT "garage_languages_garage_id_language_pk" PRIMARY KEY("garage_id","language")
);
--> statement-breakpoint
CREATE TABLE "garage_services" (
	"garage_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	CONSTRAINT "garage_services_garage_id_item_id_pk" PRIMARY KEY("garage_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "geocode_lookups" (
	"country_code" char(2) NOT NULL,
	"query_key" text NOT NULL,
	"result" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "geocode_lookups_country_code_query_key_pk" PRIMARY KEY("country_code","query_key")
);
--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "preferred_garage_id" integer;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "location_source" "garage_location_source";--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "geocoded_at" timestamp with time zone;--> statement-breakpoint
-- Garages déjà inscrits (S8) : adresse publique provisoire unique, avant la contrainte NOT NULL.
ALTER TABLE "garages" ADD COLUMN "slug" varchar(80);--> statement-breakpoint
UPDATE "garages" SET "slug" = 'garage-' || "id";--> statement-breakpoint
ALTER TABLE "garages" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "radius_km" smallint;--> statement-breakpoint
ALTER TABLE "garage_hours" ADD CONSTRAINT "garage_hours_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_languages" ADD CONSTRAINT "garage_languages_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_services" ADD CONSTRAINT "garage_services_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_services" ADD CONSTRAINT "garage_services_item_id_repair_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."repair_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geocode_lookups" ADD CONSTRAINT "geocode_lookups_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garage_services_item_idx" ON "garage_services" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_preferred_garage_id_garages_id_fk" FOREIGN KEY ("preferred_garage_id") REFERENCES "public"."garages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garages" ADD CONSTRAINT "garages_slug_unique" UNIQUE("slug");