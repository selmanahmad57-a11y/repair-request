ALTER TABLE "request_media" DROP CONSTRAINT "request_media_request_id_requests_id_fk";
--> statement-breakpoint
ALTER TABLE "request_media" ALTER COLUMN "request_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "request_media" ADD CONSTRAINT "request_media_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE set null ON UPDATE no action;