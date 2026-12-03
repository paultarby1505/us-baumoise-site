"use client";

import { useMemo, useState } from "react";
import { MATCH_CATEGORIES } from "@/lib/rugby";
import type { StatLicencie } from "@/lib/types";

type Tri = "matchs_joues" | "points" | "essais" | "titularisations" | "feuilles";

const COLONNES: { cle: keyof StatLicencie; titre: string; aide: string; tri?: Tri }[] = [
  { cle: "feuilles", titre: "FdM", aide: "Feuilles de match", tri: "feuilles" },
  { cle: "titularisations", titre: "Tit.", aide: "Titularisations", tri: "titularisations" },
  {
    cle: "matchs_joues",
    titre: "J",
    aide: "Matchs joués (titulaire ou entré en jeu)",
    tri: "matchs_joues",
  },
  { cle: "essais", titre: "Essais", aide: "Essais marqués", tri: "essais" },
  { cle: "transformations", titre: "Tr.", aide: "Transformations réussies" },
  { cle: "penalites", titre: "Pén.", aide: "Pénalités réussies" },
  { cle: "drops", titre: "Drops", aide: "Drops réussis" },
  { cle: "points", titre: "Pts", aide: "Points marqués", tri: "points" },
  { cle: "cartons_jaunes", titre: "CJ", aide: "Cartons jaunes" },
  { cle: "cartons_rouges", titre: "CR", aide: "Cartons rouges" },
];

export default function StatsLicenciesTable({ stats }: { stats: StatLicencie[] }) {
  const categories = useMemo(
    () => MATCH_CATEGORIES.filter((c) => stats.some((s) => s.categorie === c)),
    [stats],
  );
  const [selected, setSelected] = useState<string>(categories[0] ?? MATCH_CATEGORIES[0]);
  const [tri, setTri] = useState<Tri>("matchs_joues");

  const rows = useMemo(
    () =>
      stats
        .filter((s) => s.categorie === selected)
        .sort(
          (a, b) =>
            b[tri] - a[tri] ||
            b.matchs_joues - a.matchs_joues ||
            b.points - a.points ||
            a.nom.localeCompare(b.nom, "fr"),
        ),
    [stats, selected, tri],
  );
  const avecBlancs = rows.some((r) => r.cartons_blancs > 0);
  const colonnes = avecBlancs
    ? [...COLONNES, { cle: "cartons_blancs" as const, titre: "CB", aide: "Cartons blancs" }]
    : COLONNES;

  if (categories.length === 0) {
    return (
      <p className="text-foreground/60">
        Les statistiques apparaîtront après les premiers matchs de la saison.
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelected(cat)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
              selected === cat
                ? "bg-club-gold text-black"
                : "bg-black/5 text-foreground/70 hover:bg-black/10"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-black/10 text-left text-xs uppercase tracking-wide text-foreground/50">
              <th className="sticky left-0 bg-background py-2 pr-2">Joueur</th>
              {colonnes.map((c) => (
                <th key={c.cle} className="px-2 py-2 text-center" title={c.aide}>
                  {c.tri ? (
                    <button
                      type="button"
                      onClick={() => setTri(c.tri!)}
                      className={`uppercase ${tri === c.tri ? "font-bold text-foreground underline" : "hover:underline"}`}
                    >
                      {c.titre}
                    </button>
                  ) : (
                    c.titre
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.ffr_personne_id} className="border-b border-black/5">
                <td className="sticky left-0 bg-background py-2 pr-2 font-semibold whitespace-nowrap">
                  {s.prenom} {s.nom}
                  {s.capitanats > 0 && (
                    <span
                      className="ml-1.5 rounded bg-club-gold px-1 text-[10px] font-bold text-black"
                      title={`Capitaine ${s.capitanats} fois`}
                    >
                      C
                    </span>
                  )}
                </td>
                {colonnes.map((c) => {
                  const v = s[c.cle] as number;
                  return (
                    <td
                      key={c.cle}
                      className={`px-2 py-2 text-center tabular-nums ${
                        v === 0 ? "text-foreground/30" : ""
                      } ${c.cle === "points" ? "font-bold" : ""}`}
                    >
                      {v}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs text-foreground/50">
        {colonnes.map((c) => `${c.titre} : ${c.aide.toLowerCase()}`).join(" · ")}. Touche un titre
        souligné pour trier.
      </p>
    </div>
  );
}
