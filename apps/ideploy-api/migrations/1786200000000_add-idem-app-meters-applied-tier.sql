-- Up Migration
-- Offre gratuite Graine (plan du 29/11/2026).
-- IDEM écrit déjà l'offre de chaque application (`tier`). iDeploy note celle qu'il a
-- appliquée (`applied_tier`) : un site statique passé de Graine à Vitrine perd la
-- mention « Créé avec IDEM » sans attendre sa prochaine mise en ligne, et l'inverse.
-- Un écart entre `tier` et `applied_tier` est, comme pour `status`, un travail à faire.
ALTER TABLE idem_app_meters ADD COLUMN IF NOT EXISTS applied_tier varchar(30);

-- Down Migration
ALTER TABLE idem_app_meters DROP COLUMN IF EXISTS applied_tier;
