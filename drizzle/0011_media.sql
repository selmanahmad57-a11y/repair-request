CREATE TYPE "public"."media_kind" AS ENUM('photo', 'audio');--> statement-breakpoint
CREATE TABLE "request_media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"analysis_id" integer,
	"kind" "media_kind" NOT NULL,
	"position" smallint NOT NULL,
	"storage_key" varchar(160) NOT NULL,
	"content_type" varchar(64) NOT NULL,
	"byte_size" integer NOT NULL,
	"width" integer,
	"height" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_media_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "request_ai_analyses" ADD COLUMN "transcript" text;--> statement-breakpoint
ALTER TABLE "request_ai_analyses" ADD COLUMN "transcript_failure" varchar(32);--> statement-breakpoint
ALTER TABLE "request_media" ADD CONSTRAINT "request_media_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_media" ADD CONSTRAINT "request_media_analysis_id_request_ai_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."request_ai_analyses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_media_request_idx" ON "request_media" USING btree ("request_id","created_at");