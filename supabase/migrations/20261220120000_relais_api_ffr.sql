-- Relais vers l'API de Mon Club House par la base (pg_net) : l'API de la FFR
-- refuse (« 403 ») les appels venant des serveurs des fonctions Supabase,
-- mais répond à ceux de la base. Réservé à la fonction ffr-sync (service_role).

create extension if not exists pg_net;

create or replace function public.ffr_api_demander(chemin text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions, net
as $$
begin
  if chemin !~ '^/monclub/[A-Za-z0-9/_-]+$' then
    raise exception 'Chemin FFR refusé : %', chemin;
  end if;
  return net.http_get(
    url := 'https://api-web.monclubhouse.ffr.fr' || chemin,
    headers := jsonb_build_object(
      'User-Agent', 'Mozilla/5.0 (compatible; USBaumoiseSite/1.0; +https://usbaumoise.fr)',
      'Accept', 'application/json',
      'Origin', 'https://monclubhouse.ffr.fr',
      'Referer', 'https://monclubhouse.ffr.fr/'
    ),
    timeout_milliseconds := 10000
  );
end;
$$;

create or replace function public.ffr_api_reponse(demande bigint)
returns table (status_code integer, content text, error_msg text)
language sql
security definer
set search_path = public, net
as $$
  select r.status_code, r.content, r.error_msg
  from net._http_response r
  where r.id = demande;
$$;

revoke all on function public.ffr_api_demander(text) from public, anon, authenticated;
revoke all on function public.ffr_api_reponse(bigint) from public, anon, authenticated;
grant execute on function public.ffr_api_demander(text) to service_role;
grant execute on function public.ffr_api_reponse(bigint) to service_role;
