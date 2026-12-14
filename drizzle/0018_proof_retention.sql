ALTER TABLE "garage_documents" DROP CONSTRAINT "garage_documents_garage_id_garages_id_fk";
--> statement-breakpoint
ALTER TABLE "garage_documents" ALTER COLUMN "garage_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "garage_documents" ADD CONSTRAINT "garage_documents_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE set null ON UPDATE no action;