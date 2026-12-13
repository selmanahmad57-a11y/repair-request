CREATE TYPE "public"."vehicle_data_source" AS ENUM('wikidata', 'ademe', 'manual');--> statement-breakpoint
CREATE TYPE "public"."vehicle_energy" AS ENUM('petrol', 'diesel', 'hybrid', 'electric', 'lpg');--> statement-breakpoint
CREATE TABLE "data_sources" (
	"key" varchar(32) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"license" text NOT NULL,
	"license_url" text NOT NULL,
	"url" text NOT NULL,
	"source_updated_at" timestamp with time zone,
	"retrieved_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_generations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vehicle_generations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"model_id" integer NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"source" "vehicle_data_source" NOT NULL,
	"name" text NOT NULL,
	"year_start" smallint,
	"year_end" smallint,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "vehicle_generations_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "vehicle_makes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vehicle_makes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "vehicle_makes_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "vehicle_models" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vehicle_models_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"make_id" integer NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"source" "vehicle_data_source" NOT NULL,
	"name" text NOT NULL,
	"year_start" smallint,
	"year_end" smallint,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "vehicle_models_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "vehicle_variants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vehicle_variants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"model_id" integer NOT NULL,
	"generation_id" integer,
	"external_id" varchar(128) NOT NULL,
	"source" "vehicle_data_source" NOT NULL,
	"label" text NOT NULL,
	"energy" "vehicle_energy" NOT NULL,
	"displacement_cc" integer,
	"power_kw" integer,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "vehicle_variants_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
ALTER TABLE "vehicle_generations" ADD CONSTRAINT "vehicle_generations_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_variants" ADD CONSTRAINT "vehicle_variants_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_variants" ADD CONSTRAINT "vehicle_variants_generation_id_vehicle_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."vehicle_generations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_generations_model_idx" ON "vehicle_generations" USING btree ("model_id");--> statement-breakpoint
CREATE INDEX "vehicle_models_make_idx" ON "vehicle_models" USING btree ("make_id");--> statement-breakpoint
CREATE INDEX "vehicle_variants_model_idx" ON "vehicle_variants" USING btree ("model_id","generation_id");