CREATE TYPE "public"."notification_status" AS ENUM('sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."recipient_status" AS ENUM('selected', 'sent', 'answered', 'declined', 'expired');--> statement-breakpoint
CREATE TABLE "customers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "customers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"email" varchar(254),
	"phone" varchar(20),
	"whatsapp_opt_in" boolean DEFAULT false NOT NULL,
	"language" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_request_id_unique" UNIQUE("request_id")
);
--> statement-breakpoint
CREATE TABLE "notifications_log" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notifications_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"type" varchar(64) NOT NULL,
	"channel" varchar(16),
	"status" "notification_status" NOT NULL,
	"request_id" uuid,
	"garage_id" integer,
	"provider_message_id" varchar(128),
	"error_code" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_items" (
	"request_id" uuid NOT NULL,
	"key" varchar(96) NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "request_items_request_id_key_pk" PRIMARY KEY("request_id","key")
);
--> statement-breakpoint
CREATE TABLE "request_recipients" (
	"request_id" uuid NOT NULL,
	"garage_id" integer NOT NULL,
	"status" "recipient_status" DEFAULT 'selected' NOT NULL,
	"covered" smallint[] DEFAULT '{}' NOT NULL,
	"total" smallint NOT NULL,
	"distance_km" smallint,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_recipients_request_id_garage_id_pk" PRIMARY KEY("request_id","garage_id")
);
--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "access_token_encrypted" text;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "location_label" varchar(160);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "availability" text;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "terms_version" varchar(32);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_language_languages_code_fk" FOREIGN KEY ("language") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications_log" ADD CONSTRAINT "notifications_log_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications_log" ADD CONSTRAINT "notifications_log_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_recipients" ADD CONSTRAINT "request_recipients_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_recipients" ADD CONSTRAINT "request_recipients_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_log_request_idx" ON "notifications_log" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "request_recipients_garage_idx" ON "request_recipients" USING btree ("garage_id","status");