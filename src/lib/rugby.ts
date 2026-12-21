export const CATEGORIES = [
  "Baby",
  "U6",
  "U8",
  "U10",
  "U12",
  "U14",
  "U16",
  "U19",
  "Seniors",
] as const;

export const POSTES = [
  "Pilier",
  "Talonneur",
  "Deuxième ligne",
  "Troisième ligne aile",
  "Troisième ligne centre",
  "Demi de mêlée",
  "Demi d'ouverture",
  "Centre",
  "Ailier",
  "Arrière",
] as const;

// Postes au féminin pour les joueuses (les autres restent identiques).
const POSTES_FEMININ: Record<string, string> = {
  Pilier: "Pilière",
  Talonneur: "Talonneuse",
  Ailier: "Ailière",
};

// Sans photo, on affiche la silhouette déjà utilisée sur le site : fille
// pour une joueuse, homme chez les Seniors, garçon dans les catégories jeunes.
export function photoJoueur(joueur: {
  photo_url: string | null;
  feminin: boolean;
  categorie: string;
}): string {
  if (joueur.photo_url) return joueur.photo_url;
  if (joueur.feminin) return "/silhouettes/fille.jpg";
  return joueur.categorie === "Seniors" ? "/silhouettes/homme.jpg" : "/silhouettes/garcon.jpg";
}

export function posteAffiche(poste: string, feminin: boolean): string {
  return feminin ? (POSTES_FEMININ[poste] ?? poste) : poste;
}

export function categoryRank(categorie: string): number {
  const index = CATEGORIES.indexOf(categorie as (typeof CATEGORIES)[number]);
  return index === -1 ? CATEGORIES.length : index;
}

export function posteRank(poste: string | null): number {
  if (!poste) return POSTES.length + 1;
  const index = POSTES.indexOf(poste as (typeof POSTES)[number]);
  return index === -1 ? POSTES.length : index;
}

export function categorySlug(categorie: string): string {
  return categorie.toLowerCase();
}

export function categoryFromSlug(slug: string): (typeof CATEGORIES)[number] | null {
  const normalized = slug.toLowerCase();
  return CATEGORIES.find((cat) => categorySlug(cat) === normalized) ?? null;
}

// Les 15 postes d'une compo de rugby, numérotés comme sur une feuille de
// match officielle (1 = pilier gauche ... 15 = arrière).
export const POSTE_SLOTS: { slot: number; label: string }[] = [
  { slot: 1, label: "Pilier gauche" },
  { slot: 2, label: "Talonneur" },
  { slot: 3, label: "Pilier droit" },
  { slot: 4, label: "Deuxième ligne" },
  { slot: 5, label: "Deuxième ligne" },
  { slot: 6, label: "3e ligne aile" },
  { slot: 7, label: "3e ligne aile" },
  { slot: 8, label: "3e ligne centre" },
  { slot: 9, label: "Demi de mêlée" },
  { slot: 10, label: "Demi d'ouverture" },
  { slot: 11, label: "Ailier" },
  { slot: 12, label: "Centre" },
  { slot: 13, label: "Centre" },
  { slot: 14, label: "Ailier" },
  { slot: 15, label: "Arrière" },
  { slot: 16, label: "Remplaçant" },
  { slot: 17, label: "Remplaçant" },
  { slot: 18, label: "Remplaçant" },
  { slot: 19, label: "Remplaçant" },
  { slot: 20, label: "Remplaçant" },
  { slot: 21, label: "Remplaçant" },
  { slot: 22, label: "Remplaçant" },
  { slot: 23, label: "Remplaçant" },
];

export function slotLabel(slot: number): string {
  return POSTE_SLOTS.find((p) => p.slot === slot)?.label ?? `Poste ${slot}`;
}

// Disposition visuelle d'une compo à XV : les avants en haut (près de la
// mêlée), les arrières en bas, pour former la silhouette classique d'une
// feuille de match.
export const COMPOSITION_ROWS: number[][] = [
  [1, 2, 3],
  [4, 5],
  [6, 8, 7],
  [9, 10],
  [11, 12, 13, 14],
  [15],
];

// Les 8 places de remplaçants (16 à 23), affichées à part du XV de départ.
export const REMPLACANTS_ROWS: number[][] = [
  [16, 17, 18, 19],
  [20, 21, 22, 23],
];

// Catégories utilisées pour les matchs : les jeunes catégories (Baby à
// U12) jouent en plateaux communs, regroupés sous "EDR" (École De Rugby)
// plutôt que d'avoir une catégorie de match par tranche d'âge. C'est aussi
// la liste des bulles affichées sur l'accueil pour choisir le prochain
// match par catégorie.
export const MATCH_CATEGORIES = ["Seniors", "U19", "U16", "U14", "EDR"] as const;
