-- Synchronisation Instagram : chaque publication du compte Instagram du club
-- (depuis le 1er décembre 2026) devient une actualité du site.
--
-- Les publications sont lues via le flux JSON de Behold (behold.so), relié au
-- compte Instagram du club. Son adresse (https://feeds.behold.so/...) est
-- rangée dans le secret INSTAGRAM_FEED_URL des Edge Functions Supabase.

-- Identifiant de la publication Instagram d'origine : une publication n'est
-- jamais importée deux fois, et une actu écrite à la main n'en a pas.
alter table public.actualites add column if not exists instagram_id text unique;

-- Toutes les 2 heures (environ 360 lectures du flux par mois, sous la limite
-- de 1 200 de l'offre gratuite de Behold).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'instagram-sync',
  '5 */2 * * *',
  $$ select net.http_post(
       url := 'https://geefzxozzuvrqvuuvxkr.supabase.co/functions/v1/instagram-sync',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 120000
     ) $$
);
