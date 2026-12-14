CREATE TYPE "public"."ai_analysis_status" AS ENUM('analyzed', 'to_clarify', 'degraded');--> statement-breakpoint
CREATE TABLE "request_ai_analyses" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "request_ai_analyses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"status" "ai_analysis_status" NOT NULL,
	"description" text NOT NULL,
	"detected_language" varchar(16),
	"garage_language" varchar(16) NOT NULL,
	"garage_translation" text,
	"proposals" jsonb NOT NULL,
	"garage_sheet" jsonb,
	"customer_estimate" jsonb,
	"currency" char(3) NOT NULL,
	"failure_reason" varchar(32),
	"provider" varchar(32) NOT NULL,
	"model" varchar(64) NOT NULL,
	"prompt_name" varchar(64),
	"prompt_version" smallint,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost" numeric(12, 6) NOT NULL,
	"cost_currency" char(3) NOT NULL,
	"duration_ms" integer NOT NULL,
	"confirmed_keys" jsonb,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "request_ai_analyses" ADD CONSTRAINT "request_ai_analyses_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_ai_analyses_request_idx" ON "request_ai_analyses" USING btree ("request_id","created_at");