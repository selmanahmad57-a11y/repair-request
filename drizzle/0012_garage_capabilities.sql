CREATE TYPE "public"."garage_kind" AS ENUM('general', 'specialist');--> statement-breakpoint
CREATE TABLE "garage_brands" (
	"garage_id" integer NOT NULL,
	"make_id" integer NOT NULL,
	CONSTRAINT "garage_brands_garage_id_make_id_pk" PRIMARY KEY("garage_id","make_id")
);
--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "vehicle_type" varchar(32);--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "kind" "garage_kind" DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "specialties" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "accepted_energies" "vehicle_energy"[];--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "accepted_vehicle_types" text[];--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "certifications" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "garage_brands" ADD CONSTRAINT "garage_brands_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_brands" ADD CONSTRAINT "garage_brands_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE no action ON UPDATE no action;