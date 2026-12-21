import { supabase } from "./supabase";
import type { StatLicencie } from "./types";

// Statistiques de la saison pour chaque licencié du club, à partir des
// feuilles de match récupérées sur Mon Club House par la synchro FFR.

// Identifiant de l'US Baumoise à la FFR : en entente (U16, U19 avec l'OL
// Besançon, Seniors), seuls nos licenciés sont comptés.
const CLUB_FFR = "u-s-baumoise";

const POINTS = { essai: 5, transformation: 2, penalite: 3, drop: 3 } as const;

// Une saison de rugby commence au 1er août.
export function debutSaison(maintenant = new Date()): Date {
  const an = maintenant.getMonth() >= 7 ? maintenant.getFullYear() : maintenant.getFullYear() - 1;
  return new Date(Date.UTC(an, 7, 1));
}

export function libelleSaison(maintenant = new Date()): string {
  const an = debutSaison(maintenant).getUTCFullYear();
  return `${an}-${an + 1}`;
}

type LigneFeuille = {
  match_id: string;
  ffr_personne_id: number;
  prenom: string;
  nom: string;
  titulaire: boolean;
  capitaine: boolean;
  a_joue: boolean;
};

type LigneEvenement = {
  match_id: string;
  type: string;
  ffr_personne_id: number | null;
  ffr_personne_sortant_id: number | null;
};

type Licencie = {
  ffr_personne_id: number;
  prenom: string;
  nom: string;
  club: string | null;
  notre_club: boolean | null;
  joueur: { id: string; prenom: string; nom: string; photo_url: string | null } | null;
};

// Licencié du club ? Le choix fait dans l'admin d'abord, sinon le club de sa
// fiche Mon Club House, sinon (club inconnu) sa présence dans l'effectif du site.
export function estDuClub(l: {
  club: string | null;
  notre_club: boolean | null;
  joueur: unknown;
}): boolean | null {
  if (l.notre_club != null) return l.notre_club;
  if (l.club) return l.club === CLUB_FFR;
  if (l.joueur) return true;
  return null;
}

const PAGE = 1000;

// Lit toutes les lignes, par pages (Supabase en renvoie 1000 au plus).
async function toutLire<T>(
  requete: (debut: number, fin: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<T[]> {
  const lignes: T[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await requete(debut, debut + PAGE - 1);
    if (error) throw error;
    lignes.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return lignes;
  }
}

export async function getStatsLicencies(): Promise<StatLicencie[]> {
  // Tous les matchs de la saison : depuis décembre 2026, la FFR bloque la
  // lecture des compositions par la synchro, mais les actions du match
  // (essais, cartons, remplacements) restent lues sur la feuille de match.
  const { data: matchsData, error } = await supabase
    .from("matchs")
    .select("id, categorie, ffr_feuille_lue")
    .gte("date_match", debutSaison().toISOString());
  if (error) throw error;
  type MatchSaison = { id: string; categorie: string; ffr_feuille_lue: boolean };
  const categorieDuMatch = new Map<string, string>(
    (matchsData ?? []).map((m: MatchSaison) => [m.id, m.categorie]),
  );
  const compositionLue = new Set(
    (matchsData ?? []).filter((m: MatchSaison) => m.ffr_feuille_lue).map((m: MatchSaison) => m.id),
  );
  const ids = [...categorieDuMatch.keys()];
  if (ids.length === 0) return [];

  const [feuilles, evenements, licencies, compositionsSite] = await Promise.all([
    toutLire<LigneFeuille>((a, b) =>
      supabase
        .from("match_feuille")
        .select("match_id, ffr_personne_id, prenom, nom, titulaire, capitaine, a_joue")
        .in("match_id", ids)
        .order("match_id")
        .order("ffr_personne_id")
        .range(a, b),
    ),
    toutLire<LigneEvenement>((a, b) =>
      supabase
        .from("match_evenements")
        .select("match_id, type, ffr_personne_id, ffr_personne_sortant_id")
        .in("match_id", ids)
        .not("ffr_personne_id", "is", null)
        .order("id")
        .range(a, b),
    ),
    toutLire<Licencie>((a, b) =>
      supabase
        .from("licencies_ffr")
        .select(
          "ffr_personne_id, prenom, nom, club, notre_club, joueur:joueurs(id, prenom, nom, photo_url)",
        )
        .order("ffr_personne_id")
        .range(a, b),
    ),
    // Compositions faites sur le site (admin > match > composition) :
    // postes 1 à 15 = titulaires, au-delà = remplaçants.
    toutLire<{ match_id: string; slot: number; joueur_id: string }>((a, b) =>
      supabase
        .from("match_compositions")
        .select("match_id, slot, joueur_id")
        .in("match_id", ids)
        .order("match_id")
        .order("slot")
        .range(a, b),
    ),
  ]);

  const nosLicencies = new Map<number, Licencie>(
    licencies.filter((l) => estDuClub(l) === true).map((l) => [Number(l.ffr_personne_id), l]),
  );
  const stats = new Map<string, StatLicencie>();
  const cle = (personne: number, categorie: string) => `${categorie}|${personne}`;
  const ligne = (personne: number, categorie: string): StatLicencie | null => {
    const l = nosLicencies.get(personne);
    if (!l) return null;
    const k = cle(personne, categorie);
    let s = stats.get(k);
    if (!s) {
      s = {
        ffr_personne_id: personne,
        prenom: l.joueur?.prenom ?? l.prenom,
        nom: l.joueur?.nom ?? l.nom,
        joueur_id: l.joueur?.id ?? null,
        photo_url: l.joueur?.photo_url ?? null,
        categorie,
        feuilles: 0,
        titularisations: 0,
        matchs_joues: 0,
        capitanats: 0,
        essais: 0,
        transformations: 0,
        penalites: 0,
        drops: 0,
        points: 0,
        cartons_blancs: 0,
        cartons_jaunes: 0,
        cartons_rouges: 0,
      };
      stats.set(k, s);
    }
    return s;
  };

  for (const f of feuilles) {
    const categorie = categorieDuMatch.get(f.match_id);
    const s = categorie ? ligne(Number(f.ffr_personne_id), categorie) : null;
    if (!s) continue;
    s.feuilles++;
    if (f.titulaire) s.titularisations++;
    if (f.a_joue) s.matchs_joues++;
    if (f.capitaine) s.capitanats++;
  }

  // Match sans composition FFR : on prend la composition faite sur le site
  // si elle existe, et au moins les joueurs vus dans les actions (marqueur,
  // carton, remplaçant entré ou sorti), qui ont joué.
  const personneDuJoueur = new Map<string, number>();
  for (const l of licencies) {
    if (l.joueur) personneDuJoueur.set(l.joueur.id, Number(l.ffr_personne_id));
  }
  const presences = new Map<string, { titulaire: boolean; a_joue: boolean }>();
  const presence = (matchId: string, personne: number) => {
    const k = `${matchId}|${personne}`;
    let p = presences.get(k);
    if (!p) presences.set(k, (p = { titulaire: false, a_joue: false }));
    return p;
  };
  for (const c of compositionsSite) {
    if (compositionLue.has(c.match_id)) continue;
    const personne = personneDuJoueur.get(c.joueur_id);
    if (personne == null) continue;
    const p = presence(c.match_id, personne);
    if (c.slot <= 15) p.titulaire = p.a_joue = true;
  }
  for (const e of evenements) {
    if (compositionLue.has(e.match_id)) continue;
    for (const id of [e.ffr_personne_id, e.ffr_personne_sortant_id]) {
      if (id != null) presence(e.match_id, Number(id)).a_joue = true;
    }
  }
  for (const [k, p] of presences) {
    const [matchId, personne] = k.split("|");
    const categorie = categorieDuMatch.get(matchId);
    const s = categorie ? ligne(Number(personne), categorie) : null;
    if (!s) continue;
    s.feuilles++;
    if (p.titulaire) s.titularisations++;
    if (p.a_joue) s.matchs_joues++;
  }

  for (const e of evenements) {
    const categorie = categorieDuMatch.get(e.match_id);
    const s = categorie && e.ffr_personne_id ? ligne(Number(e.ffr_personne_id), categorie) : null;
    if (!s) continue;
    switch (e.type) {
      case "essai":
        s.essais++;
        s.points += POINTS.essai;
        break;
      case "transformation":
        s.transformations++;
        s.points += POINTS.transformation;
        break;
      case "penalite":
        s.penalites++;
        s.points += POINTS.penalite;
        break;
      case "drop":
        s.drops++;
        s.points += POINTS.drop;
        break;
      case "carton_blanc":
        s.cartons_blancs++;
        break;
      case "carton_jaune":
        s.cartons_jaunes++;
        break;
      case "carton_rouge":
        s.cartons_rouges++;
        break;
    }
  }

  return [...stats.values()].sort(
    (a, b) =>
      b.matchs_joues - a.matchs_joues ||
      b.points - a.points ||
      a.nom.localeCompare(b.nom, "fr") ||
      a.prenom.localeCompare(b.prenom, "fr"),
  );
}
