CREATE TYPE "public"."catalog_entity" AS ENUM('system', 'item', 'symptom');--> statement-breakpoint
CREATE TABLE "catalog_synonyms" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog_synonyms_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"entity_type" "catalog_entity" NOT NULL,
	"entity_id" integer NOT NULL,
	"language" varchar(16) NOT NULL,
	"term" text NOT NULL,
	CONSTRAINT "catalog_synonyms_entry_term_unique" UNIQUE("entity_type","entity_id","language","term")
);
--> statement-breakpoint
CREATE TABLE "catalog_translations" (
	"entity_type" "catalog_entity" NOT NULL,
	"entity_id" integer NOT NULL,
	"language" varchar(16) NOT NULL,
	"label" text NOT NULL,
	CONSTRAINT "catalog_translations_entity_type_entity_id_language_pk" PRIMARY KEY("entity_type","entity_id","language")
);
--> statement-breakpoint
CREATE TABLE "item_vehicle_rules" (
	"item_id" integer NOT NULL,
	"energy" "vehicle_energy" NOT NULL,
	CONSTRAINT "item_vehicle_rules_item_id_energy_pk" PRIMARY KEY("item_id","energy")
);
--> statement-breakpoint
CREATE TABLE "repair_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "repair_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" varchar(64) NOT NULL,
	"system_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "repair_items_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "repair_systems" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "repair_systems_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" varchar(64) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "repair_systems_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "symptom_items" (
	"symptom_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"rank" smallint NOT NULL,
	CONSTRAINT "symptom_items_symptom_id_item_id_pk" PRIMARY KEY("symptom_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "symptom_vehicle_rules" (
	"symptom_id" integer NOT NULL,
	"energy" "vehicle_energy" NOT NULL,
	CONSTRAINT "symptom_vehicle_rules_symptom_id_energy_pk" PRIMARY KEY("symptom_id","energy")
);
--> statement-breakpoint
CREATE TABLE "symptoms" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "symptoms_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" varchar(64) NOT NULL,
	"system_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "symptoms_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "catalog_synonyms" ADD CONSTRAINT "catalog_synonyms_language_languages_code_fk" FOREIGN KEY ("language") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_translations" ADD CONSTRAINT "catalog_translations_language_languages_code_fk" FOREIGN KEY ("language") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_vehicle_rules" ADD CONSTRAINT "item_vehicle_rules_item_id_repair_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."repair_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_items" ADD CONSTRAINT "repair_items_system_id_repair_systems_id_fk" FOREIGN KEY ("system_id") REFERENCES "public"."repair_systems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_items" ADD CONSTRAINT "symptom_items_symptom_id_symptoms_id_fk" FOREIGN KEY ("symptom_id") REFERENCES "public"."symptoms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_items" ADD CONSTRAINT "symptom_items_item_id_repair_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."repair_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_vehicle_rules" ADD CONSTRAINT "symptom_vehicle_rules_symptom_id_symptoms_id_fk" FOREIGN KEY ("symptom_id") REFERENCES "public"."symptoms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptoms" ADD CONSTRAINT "symptoms_system_id_repair_systems_id_fk" FOREIGN KEY ("system_id") REFERENCES "public"."repair_systems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_synonyms_language_idx" ON "catalog_synonyms" USING btree ("language");--> statement-breakpoint
CREATE INDEX "repair_items_system_idx" ON "repair_items" USING btree ("system_id");--> statement-breakpoint
CREATE INDEX "symptoms_system_idx" ON "symptoms" USING btree ("system_id");