import { createJoueur } from "@/app/admin/actions";
import { CATEGORIES, POSTES } from "@/lib/rugby";
import ImagePickerField from "@/components/ImagePickerField";

export default async function NewJoueurPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div>
      <h1 className="text-2xl font-extrabold">Nouveau joueur</h1>
      {error && (
        <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}
      <form action={createJoueur} className="mt-6 max-w-md space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <label className="block text-sm font-medium">
            Prénom
            <input
              type="text"
              name="prenom"
              required
              className="mt-1 w-full rounded border border-black/20 px-3 py-2"
            />
          </label>
          <label className="block text-sm font-medium">
            Nom
            <input
              type="text"
              name="nom"
              required
              className="mt-1 w-full rounded border border-black/20 px-3 py-2"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <label className="block text-sm font-medium">
            Numéro (optionnel)
            <input
              type="number"
              name="numero"
              min={0}
              className="mt-1 w-full rounded border border-black/20 px-3 py-2"
            />
          </label>
          <label className="block text-sm font-medium">
            Catégorie
            <select
              name="categorie"
              defaultValue="Seniors"
              required
              className="mt-1 w-full rounded border border-black/20 bg-white px-3 py-2"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="feminin" className="h-4 w-4" />
          Joueuse (affichée au féminin, silhouette fille si pas de photo)
        </label>
        <label className="block text-sm font-medium">
          Poste (optionnel)
          <input
            type="text"
            name="poste"
            list="postes-suggestions"
            placeholder="Choisis dans la liste ou tape un autre poste"
            className="mt-1 w-full rounded border border-black/20 px-3 py-2"
          />
          <datalist id="postes-suggestions">
            {POSTES.map((poste) => (
              <option key={poste} value={poste} />
            ))}
          </datalist>
        </label>
        <ImagePickerField
          name="photo"
          label="Photo (optionnelle)"
          helpText="Si aucune photo n'est fournie, une silhouette par défaut sera affichée (garçon, fille ou homme chez les Seniors). La photo est recadrée automatiquement au même format que les autres."
          aspect={3 / 4}
          autoCrop
        />
        <button
          type="submit"
          className="rounded bg-club-gold px-4 py-2 font-semibold text-black hover:bg-club-gold-light"
        >
          Ajouter
        </button>
      </form>
    </div>
  );
}
