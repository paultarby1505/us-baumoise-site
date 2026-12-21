-- Le relais par la base n'aide pas : la protection anti-robots de la FFR
-- bloque aussi les appels venant de la base après le premier.
drop function if exists public.ffr_api_demander(text);
drop function if exists public.ffr_api_reponse(bigint);
