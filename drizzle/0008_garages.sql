CREATE TYPE "public"."garage_review_reason" AS ENUM('establishment_inactive', 'legal_unit_inactive', 'activity_not_allowed', 'not_in_registry', 'partial_diffusion');--> statement-breakpoint
CREATE TYPE "public"."garage_status" AS ENUM('validated', 'pending_review', 'rejected', 'suspended');--> statement-breakpoint
CREATE TABLE "company_lookups" (
	"country_code" char(2) NOT NULL,
	"registry_id" varchar(32) NOT NULL,
	"record" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_lookups_country_code_registry_id_pk" PRIMARY KEY("country_code","registry_id")
);
--> statement-breakpoint
CREATE TABLE "garage_login_tokens" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "garage_login_tokens_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"token_hash" varchar(64) NOT NULL,
	"garage_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "garage_login_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "garage_sessions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "garage_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"token_hash" varchar(64) NOT NULL,
	"garage_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "garage_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "garages" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "garages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"country_code" char(2) NOT NULL,
	"registry_id" varchar(32) NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"address" text NOT NULL,
	"postal_code" varchar(16),
	"city" text,
	"latitude" double precision,
	"longitude" double precision,
	"activity_codes" text[] DEFAULT '{}' NOT NULL,
	"from_registry" boolean NOT NULL,
	"verified_at" timestamp with time zone,
	"status" "garage_status" NOT NULL,
	"review_reasons" "garage_review_reason"[] DEFAULT '{}' NOT NULL,
	"email" varchar(254) NOT NULL,
	"language" varchar(16) NOT NULL,
	"terms_version" varchar(32) NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "garages_email_unique" UNIQUE("email"),
	CONSTRAINT "garages_country_registry_unique" UNIQUE("country_code","registry_id")
);
--> statement-breakpoint
ALTER TABLE "company_lookups" ADD CONSTRAINT "company_lookups_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_login_tokens" ADD CONSTRAINT "garage_login_tokens_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_sessions" ADD CONSTRAINT "garage_sessions_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garages" ADD CONSTRAINT "garages_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garages" ADD CONSTRAINT "garages_language_languages_code_fk" FOREIGN KEY ("language") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garage_login_tokens_expires_idx" ON "garage_login_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "garage_sessions_expires_idx" ON "garage_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "garages_status_idx" ON "garages" USING btree ("status");