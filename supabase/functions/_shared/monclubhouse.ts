// Lecture des pages publiques de Mon Club House (site officiel de la FFR).
//
// Les pages sont rendues par Next.js : les données (classement, calendrier,
// feuille de match) sont incluses dans la page HTML, dans les morceaux
// `self.__next_f.push([1, "..."])`. On recolle ces morceaux puis on extrait
// les objets JSON qui nous intéressent.
//
// Ce n'est pas une API officielle : si la FFR change son site, ce fichier
// est le seul à adapter.

export const MONCLUBHOUSE = "https://monclubhouse.ffr.fr";

const USER_AGENT =
  "Mozilla/5.0 (compatible; USBaumoiseSite/1.0; +https://usbaumoise.fr)";

export async function lirePage(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
  if (!res.ok) throw new Error(`Mon Club House a répondu ${res.status} pour ${url}`);
  return extrairePayload(await res.text());
}

export function extrairePayload(html: string): string {
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let payload = "";
  for (const m of html.matchAll(re)) payload += JSON.parse(`"${m[1]}"`);
  return payload;
}

// Renvoie la valeur JSON (objet ou tableau) qui commence à `debut`.
function lireValeurJson(texte: string, debut: number): unknown {
  const ouvrant = texte[debut];
  const fermant = ouvrant === "{" ? "}" : ouvrant === "[" ? "]" : null;
  if (!fermant) return undefined;
  let profondeur = 0;
  let dansChaine = false;
  for (let i = debut; i < texte.length; i++) {
    const c = texte[i];
    if (dansChaine) {
      if (c === "\\") i++;
      else if (c === '"') dansChaine = false;
      continue;
    }
    if (c === '"') dansChaine = true;
    else if (c === "{" || c === "[") profondeur++;
    else if (c === "}" || c === "]") {
      profondeur--;
      if (profondeur === 0) return JSON.parse(texte.slice(debut, i + 1));
    }
  }
  return undefined;
}

// Valeur de la première clé `"cle":` trouvée dans la page.
export function valeurApresCle(payload: string, cle: string): unknown {
  const marqueur = `"${cle}":`;
  const i = payload.indexOf(marqueur);
  if (i === -1) return undefined;
  return lireValeurJson(payload, i + marqueur.length);
}

// --- Classement -----------------------------------------------------------

export type LigneClassementFfr = {
  position: number;
  equipe: string; // nom affiché (« Us Baumoise Ob »)
  identifiant: string; // identifiant stable FFR (« us-baumoise-ob »)
  equipeId: number; // identifiant de l'équipe dans cette compétition (calendrier)
  // Logo du club, ou un logo par club pour une entente.
  logos: string[];
  points: number;
  joues: number;
  gagnes: number;
  nuls: number;
  perdus: number;
  pointsMarques: number;
  pointsEncaisses: number;
};

type RankingBrut = {
  position: number;
  classementId: {
    pointTerrain: number | null;
    joues: number | null;
    gagnes: number | null;
    nuls: number | null;
    perdus: number | null;
    pointsDeMarqueAcquis: number | null;
    pointsDeMarqueConcedes: number | null;
  };
  competitionEquipeId: {
    id: number;
    nomEdito: string | null;
    nom: string;
    identifiant: string;
    structureId?: { embleme?: string | null } | null;
    regroupementId?: {
      embleme?: string | null;
      StructuresItem?: { structureId?: { embleme?: string | null } | null }[] | null;
    } | null;
  };
};

// Un club seul a son « embleme ». Une entente (« regroupement ») a un
// emblème générique gris identique pour toutes : on prend plutôt le logo
// de chacun des clubs qui la composent.
function logosEquipe(e: RankingBrut["competitionEquipeId"]): string[] {
  const valide = (u: string | null | undefined): u is string =>
    !!u && u.startsWith("https://api-web.monclubhouse.ffr.fr/");
  if (valide(e.structureId?.embleme)) return [e.structureId!.embleme!];
  const clubs = (e.regroupementId?.StructuresItem ?? [])
    .map((s) => s.structureId?.embleme)
    .filter(valide);
  return [...new Set(clubs)];
}

export function lireClassement(payload: string): LigneClassementFfr[] {
  const brut = valeurApresCle(payload, "rankingData");
  if (!Array.isArray(brut)) throw new Error("Classement introuvable sur la page FFR");
  return (brut as RankingBrut[])
    .filter((e) => e.competitionEquipeId?.identifiant && e.competitionEquipeId.identifiant !== "exempt")
    .map((e) => ({
      position: e.position,
      equipe: (e.competitionEquipeId.nomEdito || e.competitionEquipeId.nom).trim(),
      identifiant: e.competitionEquipeId.identifiant,
      equipeId: e.competitionEquipeId.id,
      logos: logosEquipe(e.competitionEquipeId),
      points: e.classementId.pointTerrain ?? 0,
      joues: e.classementId.joues ?? 0,
      gagnes: e.classementId.gagnes ?? 0,
      nuls: e.classementId.nuls ?? 0,
      perdus: e.classementId.perdus ?? 0,
      pointsMarques: e.classementId.pointsDeMarqueAcquis ?? 0,
      pointsEncaisses: e.classementId.pointsDeMarqueConcedes ?? 0,
    }));
}

// --- Calendrier & résultats -----------------------------------------------

export type RencontreFfr = {
  id: number;
  date: string; // ISO UTC
  url: string;
  termine: boolean;
  // Match reporté (« non jouable », « reporté »...) : pas de score à attendre.
  reporte: boolean;
  competition: string;
  journee: string | null;
  locale: { id: number; nom: string };
  visiteuse: { id: number; nom: string };
  scoreLocale: number | null;
  scoreVisiteuse: number | null;
};

type RencontreBrute = {
  id: number;
  dateEffective: string;
  url_monclubhouse: string;
  etatMixte: string | null;
  competitionJourId?: { nom: string | null } | null;
  competitionId?: { nom: string | null } | null;
  competitionEquipeLocaleId: { id: number; nom: string; nomEdito: string | null } | null;
  competitionEquipeVisiteuseId: { id: number; nom: string; nomEdito: string | null } | null;
  rencontreResultatLocaleId: { pointsDeMarque: number | null } | null;
  rencontreResultatVisiteuseId: { pointsDeMarque: number | null } | null;
};

// États FFR d'un match qui n'aura pas lieu à la date prévue.
export function estReporte(etat: string): boolean {
  const e = normaliser(etat);
  return e.includes("non jouable") || e.includes("report") || e.includes("annul");
}

export function lireCalendrier(payload: string): RencontreFfr[] {
  const brut = valeurApresCle(payload, "calendarResultsData");
  if (!brut || typeof brut !== "object") throw new Error("Calendrier introuvable sur la page FFR");
  const rencontres: RencontreFfr[] = [];
  for (const jour of Object.values(brut as Record<string, { listData?: RencontreBrute[] }>)) {
    for (const r of jour.listData ?? []) {
      if (!r.competitionEquipeLocaleId || !r.competitionEquipeVisiteuseId) continue;
      const exempt = [r.competitionEquipeLocaleId, r.competitionEquipeVisiteuseId].some(
        (e) => normaliser(e.nomEdito || e.nom) === "exempt"
      );
      // Journée sans match (« Exempt ») : rien à afficher sur le site.
      if (exempt) continue;
      const etat = (r.etatMixte ?? "").toLowerCase();
      rencontres.push({
        id: r.id,
        date: heureFfrVersUtc(r.dateEffective),
        url: MONCLUBHOUSE + r.url_monclubhouse,
        termine: etat.startsWith("termin"),
        reporte: estReporte(etat),
        competition: r.competitionId?.nom ?? "",
        journee: r.competitionJourId?.nom ?? null,
        locale: {
          id: r.competitionEquipeLocaleId.id,
          nom: (r.competitionEquipeLocaleId.nomEdito || r.competitionEquipeLocaleId.nom).trim(),
        },
        visiteuse: {
          id: r.competitionEquipeVisiteuseId.id,
          nom: (r.competitionEquipeVisiteuseId.nomEdito || r.competitionEquipeVisiteuseId.nom).trim(),
        },
        scoreLocale: r.rencontreResultatLocaleId?.pointsDeMarque ?? null,
        scoreVisiteuse: r.rencontreResultatVisiteuseId?.pointsDeMarque ?? null,
      });
    }
  }
  return rencontres;
}

// --- Feuille de match ------------------------------------------------------

export type TypeEvenement =
  | "essai"
  | "essai_penalite"
  | "transformation"
  | "penalite"
  | "drop"
  | "carton_blanc"
  | "carton_jaune"
  | "carton_rouge"
  | "remplacement";

// id : identifiant de la personne à la FFR (stable, le même d'un match à l'autre).
export type PersonneFfr = { id: number | null; prenom: string; nom: string };

export type EvenementFfr = {
  type: TypeEvenement;
  minute: number | null;
  equipeId: number;
  joueur: PersonneFfr | null; // pour un remplacement : le joueur qui ENTRE
  joueurSortant: PersonneFfr | null;
};

type ActionBrute = {
  minutes: number | null;
  type: string;
  sousType: string | null;
  competitionEquipeId: number | null;
  joueur1Id: { personneId?: { id?: number; nom: string; prenom: string } | null } | null;
  joueur2Id: { personneId?: { id?: number; nom: string; prenom: string } | null } | null;
};

function personne(j: ActionBrute["joueur1Id"]): PersonneFfr | null {
  const p = j?.personneId;
  if (!p) return null;
  return { id: p.id ?? null, prenom: p.prenom ?? "", nom: p.nom ?? "" };
}

function typeEvenement(a: ActionBrute): TypeEvenement | null {
  switch (a.type) {
    case "TRY":
      return "essai";
    case "PENALTYTRY":
    case "PENALTY_TRY":
      return "essai_penalite";
    case "GOALAFTERTRY":
      return "transformation";
    case "GOALPENALTY":
      return "penalite";
    case "DROPGOAL":
    case "DROP_GOAL":
    case "GOALDROP":
      return "drop";
    case "REPLACEMENT":
      return "remplacement";
    case "CARD": {
      const s = (a.sousType ?? "").toUpperCase();
      if (s === "YELLOW") return "carton_jaune";
      if (s === "RED") return "carton_rouge";
      if (s === "WHITE") return "carton_blanc";
      return null;
    }
    default:
      return null;
  }
}

export type FeuilleFfr = {
  id: number;
  equipeLocaleId: number;
  equipeVisiteuseId: number;
  scoreLocale: number | null;
  scoreVisiteuse: number | null;
  majFfr: string | null;
  evenements: EvenementFfr[];
};

type FeuilleBrute = {
  data: {
    updatedAt: string | null;
    competitionEquipeLocaleId: number | { id: number } | null;
    competitionEquipeVisiteuseId: number | { id: number } | null;
    rencontreResultatLocaleFdmd?: number | null;
    rencontreResultatVisiteuseFdmd?: number | null;
    rencontreResultatLocaleId?: { pointsDeMarque: number | null } | null;
    rencontreResultatVisiteuseId?: { pointsDeMarque: number | null } | null;
    Actions?: ActionBrute[];
  };
};

const idEquipe = (v: number | { id: number } | null | undefined): number =>
  typeof v === "number" ? v : (v?.id ?? -1);

export function lireFeuilleDeMatch(payload: string, matchId: number): FeuilleFfr {
  // La page contient plusieurs objets pour ce match (en-tête, feuille...) :
  // on prend celui qui porte la liste des actions.
  const marqueur = `{"data":{"id":${matchId},`;
  let brut: FeuilleBrute | null = null;
  for (let i = payload.indexOf(marqueur); i !== -1; i = payload.indexOf(marqueur, i + 1)) {
    const candidat = lireValeurJson(payload, i) as FeuilleBrute | undefined;
    if (!candidat?.data) continue;
    if (!brut) brut = candidat;
    if (Array.isArray(candidat.data.Actions)) {
      brut = candidat;
      break;
    }
  }
  if (!brut) throw new Error(`Feuille du match ${matchId} introuvable sur la page FFR`);
  const d = brut.data;
  const evenements: EvenementFfr[] = [];
  for (const a of d.Actions ?? []) {
    const type = typeEvenement(a);
    if (!type || a.competitionEquipeId == null) continue;
    // Pour un remplacement, la FFR met le joueur qui sort en premier et
    // celui qui entre en second.
    const remplacement = type === "remplacement";
    evenements.push({
      type,
      minute: a.minutes,
      equipeId: a.competitionEquipeId,
      joueur: remplacement ? personne(a.joueur2Id) : personne(a.joueur1Id),
      joueurSortant: remplacement ? personne(a.joueur1Id) : null,
    });
  }
  return {
    id: matchId,
    equipeLocaleId: idEquipe(d.competitionEquipeLocaleId),
    equipeVisiteuseId: idEquipe(d.competitionEquipeVisiteuseId),
    scoreLocale: d.rencontreResultatLocaleId?.pointsDeMarque ?? d.rencontreResultatLocaleFdmd ?? null,
    scoreVisiteuse:
      d.rencontreResultatVisiteuseId?.pointsDeMarque ?? d.rencontreResultatVisiteuseFdmd ?? null,
    majFfr: d.updatedAt,
    evenements,
  };
}

// --- Composition & licenciés (API publique de Mon Club House) ----------------
//
// L'onglet « Compositions » d'un match et la fiche d'un joueur sont lus par
// le site de la FFR depuis cette API, sans connexion. Elle refuse (« 403 »)
// les demandes trop rapprochées : on espace les appels.

export const API_MONCLUBHOUSE = "https://api-web.monclubhouse.ffr.fr";

export class ErreurApi extends Error {
  // interne : refus venant de notre propre limite d'appels (rien d'anormal),
  // et non d'une réponse de la FFR.
  constructor(public status: number, chemin: string, public interne = false) {
    super(
      interne
        ? `Limite d'appels de la synchro atteinte (${chemin})`
        : `Mon Club House a répondu ${status} pour ${chemin}`
    );
  }
}

// Vraie réponse de la FFR qui demande de ralentir (« 403 », « 429 »).
export function estRefusFfr(e: unknown): e is ErreurApi {
  return e instanceof ErreurApi && !e.interne && [403, 429].includes(e.status);
}

export function estLimiteAtteinte(e: unknown): boolean {
  return e instanceof ErreurApi && (e.interne || [403, 429].includes(e.status));
}

// Nombre d'appels à l'API permis pendant une synchronisation, et pause entre
// deux appels. Après un refus (« 403 »), plus aucun appel jusqu'à la
// prochaine synchronisation : le reste sera lu au passage suivant.
const PAUSE_API_MS = 2000;
let appelsRestants = 0;
let dernierAppel = 0;

// L'API de la FFR refuse parfois les appels venant des serveurs des
// fonctions Supabase (« 403 » dès le premier appel, synchro après synchro),
// alors qu'elle répond à ceux de la base de données. Après un tel refus, les
// appels suivants passent par la base (extension pg_net).
// deno-lint-ignore no-explicit-any
let relais: any = null;
let viaBase = false;
const ATTENTE_RELAIS_MS = 15_000;

// deno-lint-ignore no-explicit-any
export function reinitialiserApi(appels: number, supabase: any = null) {
  appelsRestants = appels;
  relais = supabase;
  viaBase = false;
}

export function apiDisponible(): boolean {
  return appelsRestants > 0;
}

export function apiViaBase(): boolean {
  return viaBase;
}

type ReponseApi = { status: number; texte: string };

// Mêmes en-têtes que le site de la FFR quand il lit cette API.
const ENTETES_API = {
  "User-Agent": USER_AGENT,
  Accept: "application/json",
  Origin: MONCLUBHOUSE,
  Referer: `${MONCLUBHOUSE}/`,
};

async function appelDirect(chemin: string): Promise<ReponseApi> {
  const res = await fetch(API_MONCLUBHOUSE + chemin, { headers: ENTETES_API });
  return { status: res.status, texte: await res.text() };
}

async function appelViaBase(chemin: string): Promise<ReponseApi> {
  const { data: id, error } = await relais.rpc("ffr_api_demander", { chemin });
  if (error) throw new Error(`Relais FFR : ${error.message}`);
  const limite = Date.now() + ATTENTE_RELAIS_MS;
  while (Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 500));
    const { data, error: e } = await relais.rpc("ffr_api_reponse", { demande: id });
    if (e) throw new Error(`Relais FFR : ${e.message}`);
    const rep = (Array.isArray(data) ? data[0] : data) as
      | { status_code: number | null; content: string | null; error_msg: string | null }
      | null
      | undefined;
    if (!rep) continue;
    if (rep.status_code == null) throw new Error(`Relais FFR : ${rep.error_msg ?? "pas de réponse"}`);
    return { status: rep.status_code, texte: rep.content ?? "" };
  }
  throw new Error(`Relais FFR : pas de réponse pour ${chemin}`);
}

async function lireApi<T>(chemin: string): Promise<T> {
  if (appelsRestants <= 0) throw new ErreurApi(429, chemin, true);
  appelsRestants--;
  const attente = dernierAppel + PAUSE_API_MS - Date.now();
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  dernierAppel = Date.now();
  let res = viaBase ? await appelViaBase(chemin) : await appelDirect(chemin);
  if (!viaBase && relais && (res.status === 403 || res.status === 429)) {
    console.warn(`API FFR : ${res.status} en direct pour ${chemin}, passage par la base`);
    viaBase = true;
    res = await appelViaBase(chemin);
  }
  if (res.status === 403 || res.status === 429) appelsRestants = 0;
  if (res.status < 200 || res.status >= 300) throw new ErreurApi(res.status, chemin);
  return JSON.parse(res.texte) as T;
}

export type JoueurFeuilleFfr = {
  personne: PersonneFfr & { id: number };
  numero: number | null;
  // La FFR ne remplit pas toujours « estRemplacant » : un numéro de 16 ou
  // plus suffit à repérer un remplaçant.
  titulaire: boolean;
  capitaine: boolean;
};

export type CompositionFfr = {
  locale: JoueurFeuilleFfr[];
  visiteuse: JoueurFeuilleFfr[];
};

type JoueurCompoBrut = {
  numero: number | null;
  estRemplacant: boolean | null;
  estCapitaine: boolean | null;
  personneId: { id: number; prenom: string | null; nom: string | null } | null;
};

type CompositionBrute = {
  competitionEquipeLocaleId?: { Joueurs?: JoueurCompoBrut[] | null } | null;
  competitionEquipeVisiteuseId?: { Joueurs?: JoueurCompoBrut[] | null } | null;
};

function joueursCompo(liste: JoueurCompoBrut[] | null | undefined): JoueurFeuilleFfr[] {
  const vus = new Set<number>();
  const joueurs: JoueurFeuilleFfr[] = [];
  for (const j of liste ?? []) {
    const p = j.personneId;
    if (!p?.id || vus.has(p.id)) continue;
    vus.add(p.id);
    const numero = j.numero ?? null;
    joueurs.push({
      personne: { id: p.id, prenom: p.prenom ?? "", nom: p.nom ?? "" },
      numero,
      titulaire: numero != null ? numero <= 15 : !j.estRemplacant,
      capitaine: !!j.estCapitaine,
    });
  }
  return joueurs;
}

export async function lireComposition(matchId: number): Promise<CompositionFfr> {
  const brut = await lireApi<CompositionBrute>(`/monclub/match/${matchId}/composition`);
  return {
    locale: joueursCompo(brut?.competitionEquipeLocaleId?.Joueurs),
    visiteuse: joueursCompo(brut?.competitionEquipeVisiteuseId?.Joueurs),
  };
}

// Saison en cours à la FFR (« 2026-2027 » = 30).
export async function lireSaisonEnCours(): Promise<number | null> {
  const brut = await lireApi<{ data?: { id: number; enCours: boolean }[] }>("/monclub/saisons");
  return brut.data?.find((s) => s.enCours)?.id ?? null;
}

// Club(s) du joueur pour une saison, d'après sa fiche publique. Renvoie
// null quand la fiche n'existe pas. Attention : la FFR répond « 403 » quand
// on enchaîne trop de demandes ; c'est une erreur temporaire.
export async function lireClubsDuJoueur(
  personneId: number,
  saisonId: number
): Promise<string[] | null> {
  type Fiche = {
    Qualites?: { saisonId?: { id: number } | null; structureId?: { identifiant?: string } | null }[];
  };
  let brut: Fiche;
  try {
    brut = await lireApi<Fiche>(`/monclub/person/player/${personneId}/header`);
  } catch (e) {
    if (e instanceof ErreurApi && e.status === 404) return null;
    throw e;
  }
  const clubs = (brut.Qualites ?? [])
    .filter((q) => q.saisonId?.id === saisonId && q.structureId?.identifiant)
    .map((q) => q.structureId!.identifiant!);
  return [...new Set(clubs)];
}

// La FFR enregistre l'heure locale du match (heure de Paris) avec un « Z »
// final trompeur : « 2026-09-20T15:00:00.000Z » = coup d'envoi à 15 h à Paris.
export function heureFfrVersUtc(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, an, mois, jour, h, min] = m.map(Number);
  const supposeUtc = Date.UTC(an, mois - 1, jour, h, min);
  const decalage = (instant: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Paris",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    return (
      (Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - instant) /
      60_000
    );
  };
  let utc = supposeUtc - decalage(supposeUtc) * 60_000;
  utc = supposeUtc - decalage(utc) * 60_000;
  return new Date(utc).toISOString();
}

// --- Noms --------------------------------------------------------------------

export function normaliser(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// « JEAN-PIERRE » -> « Jean-Pierre »
export function capitaliser(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toUpperCase());
}

export function memeEquipe(a: string, b: string): boolean {
  const x = normaliser(a);
  const y = normaliser(b);
  if (!x || !y) return false;
  return x === y || (x.length > 3 && y.includes(x)) || (y.length > 3 && x.includes(y));
}

// Ressemblance entre deux noms d'équipe (0 à 1), en comptant les mots
// en commun : « RC Vallée de l'ouche » ~ « RC Vallee Ouche Csb ».
export function ressemblanceEquipe(a: string, b: string): number {
  const vides = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "et", "rc", "us", "as", "fc", "sc", "cs"]);
  const mots = (s: string) => normaliser(s).split(" ").filter((m) => m.length > 1 && !vides.has(m));
  const ma = mots(a);
  const mb = new Set(mots(b));
  if (ma.length === 0 || mb.size === 0) return 0;
  // Mots identiques, ou même début (« Auxonnais » ~ « Auxonne »).
  const proche = (m: string) =>
    mb.has(m) || [...mb].some((n) => m.length >= 5 && n.length >= 5 && m.slice(0, 5) === n.slice(0, 5));
  const communs = ma.filter(proche).length;
  return communs / Math.min(ma.length, mb.size);
}
