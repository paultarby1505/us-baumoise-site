import type { Metadata } from "next";
import { getStatsLicencies, libelleSaison } from "@/lib/stats-licencies";
import StatsLicenciesTable from "@/components/StatsLicenciesTable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Statistiques des joueurs",
  description:
    "Matchs joués, essais, points et cartons de chaque joueur de l'US Baumoise, club de rugby de Baume-les-Dames (Doubs), sur la saison.",
  alternates: { canonical: "/statistiques" },
};

export default async function StatistiquesPage() {
  const stats = await getStatsLicencies();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-extrabold">Statistiques des joueurs</h1>
      <p className="mt-2 text-foreground/60">
        Saison {libelleSaison()}, d&apos;après les feuilles de match officielles (Mon Club House).
        Mises à jour automatiquement après chaque match.
      </p>
      <p className="mt-1 text-xs text-foreground/50">
        Depuis décembre, la FFR ne permet plus de lire les compositions : pour les matchs récents,
        titulaires et remplaçants viennent de la composition publiée sur le site, et à défaut seuls
        les joueurs ayant marqué, pris un carton ou été remplacés sont comptés. Essais, points et
        cartons restent complets.
      </p>

      <div className="mt-6">
        <StatsLicenciesTable stats={stats} />
      </div>
    </div>
  );
}
