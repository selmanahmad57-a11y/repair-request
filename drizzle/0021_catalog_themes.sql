ALTER TABLE "catalog_translations" ADD COLUMN "examples" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "repair_systems" ADD COLUMN "icon" varchar(32) DEFAULT 'wrench' NOT NULL;--> statement-breakpoint
ALTER TABLE "symptoms" ADD COLUMN "urgent" boolean DEFAULT false NOT NULL;