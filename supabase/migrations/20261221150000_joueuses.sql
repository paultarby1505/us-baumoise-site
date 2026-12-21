-- Joueuses : affichées au féminin avec une silhouette de fille quand elles
-- n'ont pas de photo.
alter table public.joueurs add column if not exists feminin boolean not null default false;
