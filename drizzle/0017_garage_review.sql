CREATE TYPE "public"."garage_rejection_reason" AS ENUM('company_inactive', 'activity_not_eligible', 'identity_not_proven', 'proof_not_received', 'other');--> statement-breakpoint
CREATE TABLE "garage_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"garage_id" integer NOT NULL,
	"storage_key" varchar(160) NOT NULL,
	"content_type" varchar(64) NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_documents_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "proof_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "reviewed_by" integer;--> statement-breakpoint
ALTER TABLE "garages" ADD COLUMN "rejection_reason" "garage_rejection_reason";--> statement-breakpoint
ALTER TABLE "garage_documents" ADD CONSTRAINT "garage_documents_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garage_documents_garage_idx" ON "garage_documents" USING btree ("garage_id");--> statement-breakpoint
ALTER TABLE "garages" ADD CONSTRAINT "garages_reviewed_by_admin_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;