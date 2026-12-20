import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { MATCH_CATEGORIES } from "@/lib/rugby";
import { debutSaison, estDuClub, libelleSaison } from "@/lib/stats-licencies";
import { choisirLicencieDuClub } from "@/app/admin/stats-actions";

export const dynamic = "force-dynamic";

type Personne = {
  ffr_personne_id: number;
  prenom: string;
  nom: string;
  club: string | null;
  notre_club: boolean | null;
  saison_id: number | null;
  joueur: { id: string; prenom: string; nom: string } | null;
};

function statut(p: Personne): { texte: string; classe: string } {
  const club = estDuClub(p);
  const raison =
    p.notre_club != null
      ? "choisi à la main"
      : p.club
        ? "fiche FFR"
        : p.joueur
          ? p.saison_id
            ? "club absent de sa fiche FFR, trouvé dans l'effectif"
            : "fiche FFR pas encore lue, trouvé dans l'effectif"
          : p.saison_id
            ? "club absent de sa fiche FFR"
            : "fiche FFR pas encore lue";
  if (club === true) return { texte: `Licencié US Baumoise (${raison})`, classe: "text-green-700" };
  if (club === false) {
    const autre = p.notre_club == null && p.club ? ` : ${p.club}` : "";
    return { texte: `Autre club${autre} (${raison})`, classe: "text-foreground/50" };
  }
  return { texte: `À confirmer (${raison})`, classe: "font-semibold text-orange-600" };
}

export default async function AdminStatistiquesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const { data: matchs } = await supabase
    .from("matchs")
    .select("id, categorie")
    .gte("date_match", debutSaison().toISOString());
  const categorieDuMatch = new Map<string, string>(
    (matchs ?? []).map((m: { id: string; categorie: string }) => [m.id, m.categorie]),
  );
  const ids = [...categorieDuMatch.keys()];

  const { data: feuilles } = ids.length
    ? await supabase
        .from("match_feuille")
        .select("match_id, ffr_personne_id")
        .in("match_id", ids)
        .range(0, 9999)
    : { data: [] };
  // Joueurs vus dans les actions des matchs (la FFR bloque la lecture des
  // compositions depuis décembre 2026) : comptés eux aussi.
  const { data: evenements } = ids.length
    ? await supabase
        .from("match_evenements")
        .select("match_id, ffr_personne_id, ffr_personne_sortant_id")
        .in("match_id", ids)
        .range(0, 9999)
    : { data: [] };
  const vus = new Set<string>();
  const presences: { match_id: string; ffr_personne_id: number }[] = [
    ...((feuilles ?? []) as { match_id: string; ffr_personne_id: number }[]),
  ];
  for (const e of (evenements ?? []) as {
    match_id: string;
    ffr_personne_id: number | null;
    ffr_personne_sortant_id: number | null;
  }[]) {
    for (const id of [e.ffr_personne_id, e.ffr_personne_sortant_id]) {
      if (id != null) presences.push({ match_id: e.match_id, ffr_personne_id: id });
    }
  }
  const parCategorie = new Map<string, Map<number, number>>();
  for (const f of presences) {
    const cat = categorieDuMatch.get(f.match_id);
    if (!cat) continue;
    const cle = `${f.match_id}|${f.ffr_personne_id}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    if (!parCategorie.has(cat)) parCategorie.set(cat, new Map());
    const m = parCategorie.get(cat)!;
    const id = Number(f.ffr_personne_id);
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  const personnesIds = [...new Set([...parCategorie.values()].flatMap((m) => [...m.keys()]))];
  const { data: personnesData } = personnesIds.length
    ? await supabase
        .from("licencies_ffr")
        .select(
          "ffr_personne_id, prenom, nom, club, notre_club, saison_id, joueur:joueurs(id, prenom, nom)",
        )
        .in("ffr_personne_id", personnesIds)
    : { data: [] };
  const personnes = new Map<number, Personne>(
    ((personnesData ?? []) as unknown as Personne[]).map((p) => [Number(p.ffr_personne_id), p]),
  );
  const aConfirmer = [...personnes.values()].filter((p) => estDuClub(p) === null).length;

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-extrabold">Statistiques des licenciés</h1>
      <p className="mt-2 text-sm text-foreground/60">
        Saison {libelleSaison()}. La synchro FFR lit la feuille de match officielle de chaque match
        (titulaires, remplaçants, marqueurs, cartons) et compte, pour chaque licencié de l&apos;US
        Baumoise, ses matchs, essais, points et cartons. Les statistiques sont visibles sur la page{" "}
        <Link href="/statistiques" className="text-club-gold hover:underline">
          Stats
        </Link>{" "}
        du site.
      </p>
      <p className="mt-2 text-xs text-foreground/50">
        En entente, la feuille de match mêle nos licenciés à ceux de l&apos;autre club : le club de
        chacun est lu sur sa fiche Mon Club House (quelques fiches à chaque synchro, la FFR
        n&apos;aime pas qu&apos;on aille trop vite). Tant que son club n&apos;est pas connu, un
        joueur est compté chez nous s&apos;il est dans l&apos;effectif du site ; sinon, il est « à
        confirmer » ci-dessous et n&apos;apparaît pas dans les statistiques. Tu peux toujours forcer
        le choix à la main.
      </p>

      {error && <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {aConfirmer > 0 && (
        <p className="mt-4 rounded bg-orange-50 px-3 py-2 text-sm text-orange-700">
          {aConfirmer} joueur(s) à confirmer.
        </p>
      )}

      {personnesIds.length === 0 && (
        <p className="mt-6 text-sm text-foreground/60">
          Aucune feuille de match lue pour cette saison pour le moment. Lance une synchro depuis{" "}
          <Link href="/admin/synchro-ffr" className="text-club-gold hover:underline">
            Synchro FFR
          </Link>
          .
        </p>
      )}

      <div className="mt-6 space-y-8">
        {MATCH_CATEGORIES.filter((c) => parCategorie.has(c)).map((cat) => {
          const lignes = [...parCategorie.get(cat)!.entries()]
            .map(([id, n]) => ({ p: personnes.get(id), n }))
            .filter((l): l is { p: Personne; n: number } => !!l.p)
            .sort(
              (a, b) =>
                Number(estDuClub(a.p) !== null) - Number(estDuClub(b.p) !== null) ||
                a.p.nom.localeCompare(b.p.nom, "fr"),
            );
          return (
            <section key={cat}>
              <h2 className="text-lg font-bold text-club-gold">{cat}</h2>
              <div className="mt-2 overflow-x-auto rounded-lg border border-black/10 bg-white">
                <table className="w-full min-w-[560px] text-sm">
                  <tbody>
                    {lignes.map(({ p, n }) => {
                      const s = statut(p);
                      return (
                        <tr
                          key={p.ffr_personne_id}
                          className="border-b border-black/5 last:border-0"
                        >
                          <td className="px-3 py-2 font-medium">
                            {p.prenom} {p.nom}
                            <span className="ml-2 text-xs text-foreground/40">{n} feuille(s)</span>
                          </td>
                          <td className={`px-3 py-2 text-xs ${s.classe}`}>{s.texte}</td>
                          <td className="px-3 py-2">
                            <form
                              action={choisirLicencieDuClub}
                              className="flex items-center gap-2"
                            >
                              <input
                                type="hidden"
                                name="ffr_personne_id"
                                value={p.ffr_personne_id}
                              />
                              <select
                                name="notre_club"
                                defaultValue={
                                  p.notre_club == null ? "auto" : p.notre_club ? "oui" : "non"
                                }
                                className="rounded border border-black/20 px-2 py-1 text-xs"
                              >
                                <option value="auto">Automatique</option>
                                <option value="oui">Licencié US Baumoise</option>
                                <option value="non">Autre club</option>
                              </select>
                              <button
                                type="submit"
                                className="rounded bg-club-gold px-2 py-1 text-xs font-semibold text-black hover:bg-club-gold-light"
                              >
                                OK
                              </button>
                            </form>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
