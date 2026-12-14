ALTER TABLE "garages" ALTER COLUMN "kind" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "garages" ALTER COLUMN "kind" DROP NOT NULL;--> statement-breakpoint
-- Profil jamais enregistré depuis l'ajout des capacités (énergies non renseignées) : type non choisi, garage incomplet.
UPDATE "garages" SET "kind" = NULL WHERE "accepted_energies" IS NULL;
