-- F1, F4, F8 — catégories de véhicule sans chevauchement (une par genre de la carte grise) : « 4x4 » disparaît,
-- un 4x4 est une voiture. Demandes et profils de garage existants rattachés à « car » ; liste du paramètre mise à jour
-- (le seed la recharge ensuite telle que dans scripts/seed/data/settings.json).
UPDATE "requests" SET "vehicle_type" = 'car' WHERE "vehicle_type" = 'four_by_four';
--> statement-breakpoint
UPDATE "garages"
SET "accepted_vehicle_types" = ARRAY(SELECT DISTINCT unnest(array_replace("accepted_vehicle_types", 'four_by_four', 'car')))
WHERE 'four_by_four' = ANY("accepted_vehicle_types");
--> statement-breakpoint
UPDATE "settings" SET "value" = "value" - 'four_by_four' WHERE "key" = 'vehicle.types';
--> statement-breakpoint
-- F1 — une cylindrée ou une puissance hors des bornes réalistes (paramètres vehicle.displacement_cc_range et
-- vehicle.power_hp_range) n'est jamais conservée : valeurs déjà enregistrées effacées. Sans le paramètre, rien ne change.
UPDATE "requests" AS r SET "displacement_cc" = NULL
FROM "settings" AS s
WHERE s."key" = 'vehicle.displacement_cc_range' AND s."country_code" IS NULL
  AND (r."displacement_cc" < (s."value" ->> 'min')::integer OR r."displacement_cc" > (s."value" ->> 'max')::integer);
--> statement-breakpoint
UPDATE "requests" AS r SET "power_hp" = NULL
FROM "settings" AS s
WHERE s."key" = 'vehicle.power_hp_range' AND s."country_code" IS NULL
  AND (r."power_hp" < (s."value" ->> 'min')::integer OR r."power_hp" > (s."value" ->> 'max')::integer);
