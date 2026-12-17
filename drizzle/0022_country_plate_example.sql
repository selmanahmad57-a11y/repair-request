ALTER TABLE "countries" ADD COLUMN "plate_example" text;--> statement-breakpoint
-- L'exemple de plaque était un paramètre par pays (plate.example) : repris dans la fiche du pays. Le paramètre n'est plus
-- lu ; sa ligne est conservée pour qu'une version précédente encore en service continue de fonctionner (à supprimer
-- par une migration ultérieure).
UPDATE "countries" SET "plate_example" = "settings"."value" #>> '{}' FROM "settings" WHERE "settings"."key" = 'plate.example' AND "settings"."country_code" = "countries"."code";
