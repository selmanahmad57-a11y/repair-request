CREATE TYPE "public"."decline_reason" AS ENUM('no_capacity', 'outside_expertise', 'parts_unavailable', 'too_far', 'other');--> statement-breakpoint
CREATE TYPE "public"."parts_availability" AS ENUM('available', 'to_order', 'unavailable');--> statement-breakpoint
CREATE TABLE "quote_slots" (
	"quote_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	CONSTRAINT "quote_slots_quote_id_position_pk" PRIMARY KEY("quote_id","position")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"garage_id" integer NOT NULL,
	"price_minor" integer NOT NULL,
	"currency" char(3) NOT NULL,
	"vat_rate_percent" numeric(5, 2) NOT NULL,
	"parts_minor" integer,
	"labor_minor" integer,
	"parts_availability" "parts_availability" NOT NULL,
	"parts_delay_days" smallint,
	"comment" text,
	"comment_language" varchar(16),
	"comment_translation" text,
	"translation_language" varchar(16),
	"translation_failure" varchar(32),
	"translation_provider" varchar(32),
	"translation_model" varchar(64),
	"translation_prompt_version" smallint,
	"translation_cost" numeric(12, 6),
	"translation_cost_currency" char(3),
	"translation_duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "request_recipients" ADD COLUMN "responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "request_recipients" ADD COLUMN "decline_reason" "decline_reason";--> statement-breakpoint
ALTER TABLE "quote_slots" ADD CONSTRAINT "quote_slots_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_request_garage_idx" ON "quotes" USING btree ("request_id","garage_id");