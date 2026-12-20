// Synchronisation d'une catégorie du site avec Mon Club House (FFR) :
// classement officiel, calendrier et scores, et détail des matchs
// (marqueurs, cartons, remplacements) de notre équipe.

import {
  capitaliser,
  type EvenementFfr,
  type JoueurFeuilleFfr,
  lireCalendrier,
  lireClassement,
  lireClubsDuJoueur,
  lireComposition,
  lireFeuilleDeMatch,
  lireSaisonEnCours,
  apiDisponible,
  estLimiteAtteinte,
  estRefusFfr,
  type LigneClassementFfr,
  lirePage,
  normaliser,
  type PersonneFfr,
  ressemblanceEquipe,
  type RencontreFfr,
} from "./monclubhouse.ts";
import { enregistrerLogos } from "./logos.ts";

// deno-lint-ignore no-explicit-any
type Supabase = any;

export type SourceFfr = {
  categorie: string;
  url: string;
  equipe_ffr: string;
};

type Joueur = { id: string; prenom: string; nom: string; categorie: string };

type MatchLocal = {
  id: string;
  categorie: string;
  adversaire: string | null;
  adversaire2: string | null;
  domicile: boolean;
  date_match: string;
  score_us: number | null;
  score_adverse: number | null;
  adversaire_logos: string[] | null;
  ffr_match_id: number | null;
  ffr_maj: string | null;
  ffr_feuille_lue: boolean | null;
  reporte: boolean | null;
};

type LigneLocale = {
  id: string;
  equipe: string;
  notre_club: boolean;
  ffr_identifiant: string | null;
};

export type Bilan = {
  categorie: string;
  classement: number;
  matchsMisAJour: number;
  matchsCrees: number;
  feuilles: number;
  compositions: number;
  erreurs: string[];
};

// URL de la compétition sans l'onglet (« /classements », etc.)
export function urlDeBase(url: string): string {
  return url
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\/(classements|calendrier-resultats|effectifs|informations|statistiques|videos)$/, "");
}

function jourParis(iso: string): string {
  return new Intl.DateTimeFormat("fr-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function ecartJours(a: string, b: string): number {
  return Math.abs(Date.parse(jourParis(a)) - Date.parse(jourParis(b))) / 86_400_000;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function estNous(nom: string, source: SourceFfr): boolean {
  return normaliser(nom) === normaliser(source.equipe_ffr);
}

const COLONNES_MATCH =
  "id, categorie, adversaire, adversaire2, domicile, date_match, score_us, score_adverse, adversaire_logos, reporte, ffr_match_id, ffr_maj, ffr_feuille_lue";

// Identifiant de notre club à la FFR.
export const CLUB_FFR = "u-s-baumoise";

// --- Joueurs ------------------------------------------------------------------

function trouverJoueur(p: PersonneFfr, joueurs: Joueur[], categorie: string): Joueur | null {
  const cible = normaliser(`${p.prenom} ${p.nom}`);
  const cibleInverse = normaliser(`${p.nom} ${p.prenom}`);
  const correspond = (j: Joueur) => {
    const n = normaliser(`${j.prenom} ${j.nom}`);
    return n === cible || n === cibleInverse;
  };
  const dansCategorie = joueurs.filter((j) => j.categorie === categorie && correspond(j));
  if (dansCategorie.length === 1) return dansCategorie[0];
  const partout = joueurs.filter(correspond);
  return partout.length === 1 ? partout[0] : null;
}

function nomPersonne(p: PersonneFfr): string {
  return `${capitaliser(p.prenom)} ${capitaliser(p.nom)}`.trim();
}

function versLigneEvenement(
  e: EvenementFfr,
  matchId: string,
  position: number,
  joueurs: Joueur[],
  categorie: string
) {
  const joueur = e.joueur ? trouverJoueur(e.joueur, joueurs, categorie) : null;
  const sortant = e.joueurSortant ? trouverJoueur(e.joueurSortant, joueurs, categorie) : null;
  return {
    match_id: matchId,
    position,
    type: e.type,
    minute: e.minute != null && e.minute >= 0 && e.minute <= 120 ? e.minute : null,
    joueur_id: joueur?.id ?? null,
    ffr_personne_id: e.joueur?.id ?? null,
    ffr_personne_sortant_id: e.joueurSortant?.id ?? null,
    // Sans lien avec l'effectif, le site affichera « (OB) » après ce nom.
    joueur_nom: joueur ? `${joueur.prenom} ${joueur.nom}` : e.joueur ? nomPersonne(e.joueur) : null,
    joueur_sortant_id: sortant?.id ?? null,
    joueur_sortant_nom: sortant
      ? `${sortant.prenom} ${sortant.nom}`
      : e.joueurSortant
        ? nomPersonne(e.joueurSortant)
        : null,
  };
}

// --- Classement ---------------------------------------------------------------

async function synchroniserClassementFfr(
  supabase: Supabase,
  source: SourceFfr,
  ffr: LigneClassementFfr[],
  // Noms d'adversaires utilisés sur notre site pour chaque équipe FFR
  // (appris en reliant les matchs) : « Rugby Club Auxonnais » = « Auxonne Gdr ».
  alias: Map<string, Set<string>>
) {
  if (ffr.length === 0) return 0;

  const { data, error } = await supabase
    .from("classements")
    .select("id, equipe, notre_club, ffr_identifiant")
    .eq("categorie", source.categorie);
  if (error) throw error;
  const locales = (data ?? []) as LigneLocale[];
  const utilisees = new Set<string>();

  for (const ligne of ffr) {
    const nous = estNous(ligne.equipe, source);
    let locale =
      locales.find((l) => !utilisees.has(l.id) && l.ffr_identifiant === ligne.identifiant) ??
      (nous ? locales.find((l) => !utilisees.has(l.id) && l.notre_club) : undefined);
    if (!locale && !nous) {
      const nomsConnus = alias.get(normaliser(ligne.equipe));
      if (nomsConnus) {
        locale = locales.find(
          (l) => !utilisees.has(l.id) && !l.notre_club && nomsConnus.has(normaliser(l.equipe))
        );
      }
    }
    if (!locale && !nous) {
      let meilleure: LigneLocale | undefined;
      let score = 0;
      for (const l of locales) {
        if (utilisees.has(l.id) || l.notre_club || l.ffr_identifiant) continue;
        const s = ressemblanceEquipe(l.equipe, ligne.equipe);
        if (s > score) {
          score = s;
          meilleure = l;
        }
      }
      if (score >= 0.5) locale = meilleure;
    }

    const valeurs = {
      joues: ligne.joues,
      gagnes: ligne.gagnes,
      nuls: ligne.nuls,
      perdus: ligne.perdus,
      points_marques: ligne.pointsMarques,
      points_encaisses: ligne.pointsEncaisses,
      points_classement: ligne.points,
      ffr_identifiant: ligne.identifiant,
    };
    if (locale) {
      utilisees.add(locale.id);
      const { error: e } = await supabase.from("classements").update(valeurs).eq("id", locale.id);
      if (e) throw e;
    } else {
      const { error: e } = await supabase.from("classements").insert({
        categorie: source.categorie,
        equipe: ligne.equipe,
        notre_club: nous,
        ...valeurs,
      });
      if (e) throw e;
    }
  }

  // Les équipes qui ne sont pas (ou plus) dans la poule officielle.
  const aRetirer = locales.filter((l) => !utilisees.has(l.id)).map((l) => l.id);
  if (aRetirer.length > 0) {
    await supabase.from("classements").delete().in("id", aRetirer);
  }

  // Le classement vient désormais de la FFR : les ajouts faits à la main
  // par la feuille de match ne doivent plus être retirés plus tard.
  await supabase
    .from("matchs")
    .update({ classement_applique: null })
    .eq("categorie", source.categorie)
    .not("classement_applique", "is", null);

  return ffr.length;
}

// --- Matchs -------------------------------------------------------------------

function trouverMatchLocal(
  r: RencontreFfr,
  adversaire: string,
  domicile: boolean,
  matchs: MatchLocal[]
) {
  const parId = matchs.find((m) => m.ffr_match_id === r.id);
  if (parId) return parId;
  const candidats = matchs.filter(
    (m) => m.ffr_match_id == null && !m.adversaire2 && ecartJours(m.date_match, r.date) <= 1
  );
  const parNom = candidats.filter(
    (m) => m.adversaire && ressemblanceEquipe(m.adversaire, adversaire) >= 0.5
  );
  if (parNom.length === 1) return parNom[0];
  const memeJour = candidats.filter((m) => ecartJours(m.date_match, r.date) === 0);
  if (memeJour.length === 1) return memeJour[0];
  // Match reporté par la FFR : même adversaire, même lieu, à 15 jours près.
  const reporte = matchs
    .filter(
      (m) =>
        m.ffr_match_id == null &&
        !m.adversaire2 &&
        m.domicile === domicile &&
        m.adversaire &&
        ressemblanceEquipe(m.adversaire, adversaire) >= 0.5 &&
        ecartJours(m.date_match, r.date) <= 15
    )
    .sort((a, b) => ecartJours(a.date_match, r.date) - ecartJours(b.date_match, r.date));
  return reporte[0] ?? null;
}

export async function synchroniserCategorie(
  supabase: Supabase,
  source: SourceFfr,
  options: { detailsDepuisJours?: number } = {}
): Promise<Bilan> {
  const bilan: Bilan = {
    categorie: source.categorie,
    classement: 0,
    matchsMisAJour: 0,
    matchsCrees: 0,
    feuilles: 0,
    compositions: 0,
    erreurs: [],
  };
  const base = urlDeBase(source.url);

  // Classement officiel, lu en premier : il donne aussi les logos des
  // équipes, utiles pour les matchs créés ou complétés juste après.
  let classementFfr: LigneClassementFfr[] | null = null;
  try {
    classementFfr = lireClassement(await lirePage(`${base}/classements`));
  } catch (e) {
    bilan.erreurs.push(`Classement : ${e instanceof Error ? e.message : String(e)}`);
  }
  const logosParIdentifiant = classementFfr
    ? await enregistrerLogos(supabase, classementFfr, bilan.erreurs)
    : new Map<string, string[]>();
  const logosParEquipeId = new Map<number, string[]>();
  for (const l of classementFfr ?? []) {
    const logos = logosParIdentifiant.get(l.identifiant);
    if (logos && logos.length > 0) logosParEquipeId.set(l.equipeId, logos);
  }

  const alias = new Map<string, Set<string>>();
  const synchroClassement = async () => {
    if (!classementFfr) return;
    try {
      bilan.classement = await synchroniserClassementFfr(supabase, source, classementFfr, alias);
    } catch (e) {
      bilan.erreurs.push(`Classement : ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  let rencontres: RencontreFfr[] = [];
  try {
    rencontres = lireCalendrier(await lirePage(`${base}/calendrier-resultats`)).filter(
      (r) => estNous(r.locale.nom, source) || estNous(r.visiteuse.nom, source)
    );
  } catch (e) {
    bilan.erreurs.push(`Calendrier : ${e instanceof Error ? e.message : String(e)}`);
    await synchroClassement();
    return bilan;
  }

  const [{ data: matchsData, error: matchsError }, { data: joueursData }] = await Promise.all([
    supabase
      .from("matchs")
      .select(
        COLONNES_MATCH
      )
      .eq("categorie", source.categorie),
    supabase.from("joueurs").select("id, prenom, nom, categorie"),
  ]);
  if (matchsError) {
    bilan.erreurs.push(`Matchs : ${matchsError.message}`);
    await synchroClassement();
    return bilan;
  }
  const matchs = (matchsData ?? []) as MatchLocal[];
  const joueurs = (joueursData ?? []) as Joueur[];
  const detailsDepuis = Date.now() - (options.detailsDepuisJours ?? 21) * 86_400_000;

  for (const r of rencontres) {
    const domicile = estNous(r.locale.nom, source);
    const adversaire = domicile ? r.visiteuse.nom : r.locale.nom;
    const notreEquipeId = domicile ? r.locale.id : r.visiteuse.id;
    const logosAdversaire = logosParEquipeId.get(domicile ? r.visiteuse.id : r.locale.id) ?? [];
    const scoreUs = domicile ? r.scoreLocale : r.scoreVisiteuse;
    const scoreAdv = domicile ? r.scoreVisiteuse : r.scoreLocale;
    const resultat = r.termine && scoreUs != null && scoreAdv != null;

    try {
      let local = trouverMatchLocal(r, adversaire, domicile, matchs);
      if (local?.adversaire) {
        const cle = normaliser(adversaire);
        if (!alias.has(cle)) alias.set(cle, new Set());
        alias.get(cle)!.add(normaliser(local.adversaire));
      }
      if (!local) {
        // Match présent sur le site de la FFR mais pas encore sur le nôtre.
        const { data: cree, error } = await supabase
          .from("matchs")
          .insert({
            adversaire,
            domicile,
            date_match: r.date,
            competition: [r.competition, r.journee].filter(Boolean).join(" · ") || null,
            categorie: source.categorie,
            score_us: resultat ? scoreUs : null,
            score_adverse: resultat ? scoreAdv : null,
            adversaire_logos: logosAdversaire,
            ffr_match_id: r.id,
            reporte: r.reporte && !resultat,
          })
          .select(
            COLONNES_MATCH
          )
          .single();
        if (error) throw error;
        local = cree as MatchLocal;
        matchs.push(local);
        bilan.matchsCrees++;
      } else {
        const maj: Record<string, unknown> = {};
        if (local.ffr_match_id !== r.id) maj.ffr_match_id = r.id;
        if (Date.parse(local.date_match) !== Date.parse(r.date)) maj.date_match = r.date;
        // Logo de l'adversaire seulement s'il n'en a pas : un logo mis à la
        // main dans l'admin reste prioritaire.
        const sansLogo = (local.adversaire_logos ?? []).length === 0;
        if (!local.adversaire2 && sansLogo && logosAdversaire.length > 0) {
          maj.adversaire_logos = logosAdversaire;
        }
        const reporte = r.reporte && !resultat;
        if ((local.reporte ?? false) !== reporte) maj.reporte = reporte;
        if (resultat && (local.score_us !== scoreUs || local.score_adverse !== scoreAdv)) {
          maj.score_us = scoreUs;
          maj.score_adverse = scoreAdv;
        }
        if (Object.keys(maj).length > 0) {
          const { error } = await supabase.from("matchs").update(maj).eq("id", local.id);
          if (error) throw error;
          Object.assign(local, maj);
          bilan.matchsMisAJour++;
        }
      }

      // Détail du match : seulement les matchs terminés récents ou jamais lus.
      // Un match déjà lu avant l'arrivée des statistiques est relu une fois
      // pour sa composition.
      if (!r.termine) continue;
      if (local.ffr_maj && local.ffr_feuille_lue && Date.parse(r.date) < detailsDepuis) continue;
      await pause(400);
      const feuille = lireFeuilleDeMatch(await lirePage(r.url), r.id);
      if (feuille.majFfr && feuille.majFfr === local.ffr_maj && local.ffr_feuille_lue) continue;
      const nosEvenements = feuille.evenements.filter((e) => e.equipeId === notreEquipeId);
      if (nosEvenements.length > 0) {
        await supabase.from("match_evenements").delete().eq("match_id", local.id);
        const { error } = await supabase
          .from("match_evenements")
          .insert(
            nosEvenements.map((e, i) => versLigneEvenement(e, local!.id, i, joueurs, source.categorie))
          );
        if (error) throw error;
        bilan.feuilles++;
      }

      // Feuille de match de notre équipe : titulaires, remplaçants, et qui
      // est entré en jeu, pour les statistiques de chaque licencié.
      // Si Mon Club House demande de ralentir, la composition sera lue au
      // prochain passage (le match reste « à relire »).
      let compositionLue = false;
      if (apiDisponible()) {
        try {
          const compo = await lireComposition(r.id);
          const nosJoueurs = domicile ? compo.locale : compo.visiteuse;
          if (nosJoueurs.length > 0) {
            await enregistrerFeuille(supabase, local.id, nosJoueurs, nosEvenements, joueurs, source.categorie);
            bilan.compositions++;
          }
          compositionLue = true;
        } catch (e) {
          if (!estLimiteAtteinte(e)) throw e;
          // Un refus de la FFR doit se voir dans l'admin : sinon la synchro
          // semble « OK » alors qu'aucune composition n'est plus lue.
          if (estRefusFfr(e)) bilan.erreurs.push(`Compositions : ${e.message}`);
        }
      }

      await supabase
        .from("matchs")
        .update({ ffr_maj: feuille.majFfr, ffr_feuille_lue: compositionLue })
        .eq("id", local.id);
      local.ffr_maj = feuille.majFfr;
      local.ffr_feuille_lue = compositionLue;
    } catch (e) {
      bilan.erreurs.push(
        `Match du ${jourParis(r.date)} contre ${adversaire} : ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }

  await synchroClassement();
  return bilan;
}

// --- Feuille de match & licenciés --------------------------------------------

async function enregistrerFeuille(
  supabase: Supabase,
  matchId: string,
  nosJoueurs: JoueurFeuilleFfr[],
  nosEvenements: EvenementFfr[],
  joueurs: Joueur[],
  categorie: string
) {
  // Remplaçants entrés en jeu (le joueur qui ENTRE d'un remplacement).
  const entres = new Set<number>();
  for (const e of nosEvenements) {
    if (e.type === "remplacement" && e.joueur?.id) entres.add(e.joueur.id);
  }
  const lignes = nosJoueurs.map((j) => ({
    match_id: matchId,
    ffr_personne_id: j.personne.id,
    prenom: capitaliser(j.personne.prenom),
    nom: capitaliser(j.personne.nom),
    numero: j.numero,
    titulaire: j.titulaire,
    capitaine: j.capitaine,
    a_joue: j.titulaire || entres.has(j.personne.id),
  }));
  const { error: eSuppr } = await supabase.from("match_feuille").delete().eq("match_id", matchId);
  if (eSuppr) throw eSuppr;
  const { error } = await supabase.from("match_feuille").insert(lignes);
  if (error) throw error;

  // Fiche de chaque personne : créée la première fois qu'on la voit, et
  // reliée au joueur de l'effectif du site qui porte le même nom.
  const ids = nosJoueurs.map((j) => j.personne.id);
  const { data } = await supabase
    .from("licencies_ffr")
    .select("ffr_personne_id, joueur_id")
    .in("ffr_personne_id", ids);
  const connus = new Map<number, string | null>(
    ((data ?? []) as { ffr_personne_id: number; joueur_id: string | null }[]).map((l) => [
      Number(l.ffr_personne_id),
      l.joueur_id,
    ])
  );
  const nouveaux = [];
  for (const j of nosJoueurs) {
    const joueur = trouverJoueur(j.personne, joueurs, categorie);
    if (!connus.has(j.personne.id)) {
      nouveaux.push({
        ffr_personne_id: j.personne.id,
        prenom: capitaliser(j.personne.prenom),
        nom: capitaliser(j.personne.nom),
        joueur_id: joueur?.id ?? null,
      });
    } else if (!connus.get(j.personne.id) && joueur) {
      await supabase
        .from("licencies_ffr")
        .update({ joueur_id: joueur.id })
        .eq("ffr_personne_id", j.personne.id);
    }
  }
  if (nouveaux.length > 0) {
    const { error: e } = await supabase.from("licencies_ffr").insert(nouveaux);
    if (e) throw e;
  }
}

// Club de la saison en cours de chaque personne vue sur nos feuilles, lu
// sur sa fiche Mon Club House (une seule fois par saison et par personne).
// Limité à chaque passage pour ne pas allonger la synchro : le reste est
// fait aux passages suivants.
export async function verifierClubsLicencies(
  supabase: Supabase,
  maximum = 30
): Promise<{ verifies: number; erreurs: string[] }> {
  const erreurs: string[] = [];
  if (!apiDisponible()) return { verifies: 0, erreurs };
  let saison: number | null = null;
  try {
    saison = await lireSaisonEnCours();
  } catch (e) {
    return { verifies: 0, erreurs: [`Saison : ${e instanceof Error ? e.message : String(e)}`] };
  }
  if (saison == null) return { verifies: 0, erreurs: ["Saison en cours introuvable"] };

  const { data, error } = await supabase
    .from("licencies_ffr")
    .select("ffr_personne_id")
    .or(`saison_id.is.null,saison_id.neq.${saison}`)
    .limit(maximum);
  if (error) return { verifies: 0, erreurs: [`Licenciés : ${error.message}`] };

  let verifies = 0;
  for (const l of (data ?? []) as { ffr_personne_id: number }[]) {
    if (!apiDisponible()) break;
    try {
      const clubs = await lireClubsDuJoueur(Number(l.ffr_personne_id), saison);
      const { error: e } = await supabase
        .from("licencies_ffr")
        .update({
          // Licencié chez nous en priorité s'il a deux licences dans la saison.
          club: clubs?.includes(CLUB_FFR) ? CLUB_FFR : (clubs?.[0] ?? null),
          saison_id: saison,
          verifie_le: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("ffr_personne_id", l.ffr_personne_id);
      if (e) throw e;
      verifies++;
    } catch (e) {
      // Mon Club House demande de ralentir : la suite au prochain passage.
      if (estLimiteAtteinte(e)) {
        if (estRefusFfr(e)) erreurs.push(e.message);
        break;
      }
      erreurs.push(`Fiche ${l.ffr_personne_id} : ${e instanceof Error ? e.message : String(e)}`);
      if (erreurs.length >= 5) break;
    }
  }
  return { verifies, erreurs };
}
