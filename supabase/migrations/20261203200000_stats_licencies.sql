-- Statistiques par licencié, à partir des feuilles de match de Mon Club House.

-- Les joueurs inscrits sur la feuille de match de notre équipe (titulaires
-- et remplaçants), repérés par leur identifiant de personne à la FFR.
create table if not exists public.match_feuille (
  match_id uuid not null references public.matchs(id) on delete cascade,
  ffr_personne_id bigint not null,
  prenom text not null default '',
  nom text not null default '',
  numero smallint,
  titulaire boolean not null default false,
  capitaine boolean not null default false,
  -- Titulaire, ou remplaçant entré en jeu.
  a_joue boolean not null default false,
  primary key (match_id, ffr_personne_id)
);

create index if not exists match_feuille_personne_idx on public.match_feuille (ffr_personne_id);

alter table public.match_feuille enable row level security;

create policy "Lecture publique match_feuille"
  on public.match_feuille for select using (true);
create policy "Ecriture equipe match_feuille insert"
  on public.match_feuille for insert with check (is_team_member());
create policy "Ecriture equipe match_feuille update"
  on public.match_feuille for update using (is_team_member()) with check (is_team_member());
create policy "Ecriture equipe match_feuille delete"
  on public.match_feuille for delete using (is_team_member());

-- Les personnes vues sur nos feuilles de match : leur club pour la saison
-- en cours (une entente mêle nos licenciés à ceux d'un autre club), et le
-- joueur de l'effectif du site qui leur correspond.
create table if not exists public.licencies_ffr (
  ffr_personne_id bigint primary key,
  prenom text not null default '',
  nom text not null default '',
  -- Identifiant FFR du club de la saison (« u-s-baumoise »), vide si inconnu
  -- (le club est alors déduit de l'effectif du site, ou choisi dans l'admin).
  club text,
  saison_id integer,
  joueur_id uuid references public.joueurs(id) on delete set null,
  -- Choix fait dans l'admin (vide = automatique) : compté ou non comme
  -- licencié du club dans les statistiques.
  notre_club boolean,
  verifie_le timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.licencies_ffr enable row level security;

create policy "Lecture publique licencies_ffr"
  on public.licencies_ffr for select using (true);
create policy "Ecriture equipe licencies_ffr insert"
  on public.licencies_ffr for insert with check (is_team_member());
create policy "Ecriture equipe licencies_ffr update"
  on public.licencies_ffr for update using (is_team_member()) with check (is_team_member());
create policy "Ecriture equipe licencies_ffr delete"
  on public.licencies_ffr for delete using (is_team_member());

-- Les actions du match (essais, cartons...) gardent l'identifiant FFR du
-- joueur, pour les compter même s'il n'est pas dans l'effectif du site.
alter table public.match_evenements add column if not exists ffr_personne_id bigint;
alter table public.match_evenements add column if not exists ffr_personne_sortant_id bigint;

-- Composition déjà lue pour ce match : la synchro relit une fois les matchs
-- déjà importés avant l'arrivée des statistiques.
alter table public.matchs add column if not exists ffr_feuille_lue boolean not null default false;
