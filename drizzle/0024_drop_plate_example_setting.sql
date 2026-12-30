-- F4 : l'exemple de plaque vient de countries.plate_example (migration 0022).
-- L'ancien paramètre plate.example n'est plus lu ni chargé : on le supprime.
DELETE FROM "settings" WHERE "key" = 'plate.example';
