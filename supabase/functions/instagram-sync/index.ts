// Fonction Supabase appelée automatiquement (pg_cron, toutes les 2 heures) :
// chaque nouvelle publication du compte Instagram du club devient une
// actualité du site, avec sa photo (et les autres photos d'un carrousel).
//
// Les publications viennent du flux JSON de Behold (behold.so), relié au
// compte Instagram du club : Instagram n'offre pas de lecture simple des
// publications sans créer une application Meta. L'adresse du flux est dans
// le secret INSTAGRAM_FEED_URL.

import { createClient } from "npm:@supabase/supabase-js@2";

// Les publications plus anciennes ne sont pas importées.
const DATE_DEBUT = "2026-12-01T00:00:00+01:00";
const BUCKET = "actualites-photos";
const LONGUEUR_TITRE = 90;
const LONGUEUR_EXTRAIT = 200;

type Taille = { mediaUrl: string; width: number; height: number };
type Media = {
  id: string;
  mediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  mediaUrl?: string | null;
  thumbnailUrl?: string | null;
  sizes?: { small?: Taille; medium?: Taille; large?: Taille; full?: Taille };
};
type Post = Media & {
  timestamp: string;
  permalink: string;
  caption?: string | null;
  prunedCaption?: string | null;
  children?: Media[];
};

// deno-lint-ignore no-explicit-any
type Supabase = any;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

function couper(texte: string, max: number): string {
  if (texte.length <= max) return texte;
  const coupe = texte.slice(0, max);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > max / 2 ? coupe.slice(0, espace) : coupe).trim()}…`;
}

function dateFr(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  });
}

// Titre = première ligne de la légende ; extrait = la suite.
function textes(post: Post) {
  const legende = (post.prunedCaption ?? post.caption ?? "").trim();
  const lignes = legende.split("\n").map((l) => l.trim()).filter(Boolean);
  const premiere = lignes[0] ?? "";
  const titre = premiere
    ? couper(premiere, LONGUEUR_TITRE)
    : `Publication Instagram du ${dateFr(post.timestamp)}`;
  const reste = premiere.length > LONGUEUR_TITRE ? lignes.join(" ") : lignes.slice(1).join(" ");
  const extrait = reste ? couper(reste, LONGUEUR_EXTRAIT) : null;
  const contenu = [legende, `Publication Instagram : ${post.permalink}`]
    .filter(Boolean)
    .join("\n\n");
  return { titre, extrait, contenu };
}

function urlImage(media: Media): string | null {
  return (
    media.sizes?.large?.mediaUrl ??
    media.sizes?.full?.mediaUrl ??
    media.sizes?.medium?.mediaUrl ??
    (media.mediaType === "VIDEO" ? media.thumbnailUrl : media.mediaUrl) ??
    null
  );
}

// Copie la photo dans le stockage du site : les liens de Behold et
// d'Instagram ne restent pas valables indéfiniment.
async function copierImage(supabase: Supabase, source: string, chemin: string): Promise<string> {
  const reponse = await fetch(source);
  if (!reponse.ok) throw new Error(`Photo introuvable (${reponse.status})`);
  const type = reponse.headers.get("content-type") ?? "image/jpeg";
  const extension = type.includes("webp") ? "webp" : type.includes("png") ? "png" : "jpg";
  const fichier = `${chemin}.${extension}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(fichier, await reponse.arrayBuffer(), { contentType: type, upsert: true });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(fichier).data.publicUrl;
}

async function slugLibre(supabase: Supabase, base: string): Promise<string> {
  const racine = slugify(base) || "publication-instagram";
  let candidat = racine;
  for (let i = 2; ; i++) {
    const { data } = await supabase.from("actualites").select("id").eq("slug", candidat).maybeSingle();
    if (!data) return candidat;
    candidat = `${racine}-${i}`;
  }
}

async function importer(supabase: Supabase, post: Post) {
  const id = crypto.randomUUID();
  const { titre, extrait, contenu } = textes(post);

  const medias = post.mediaType === "CAROUSEL_ALBUM" && post.children?.length ? post.children : [post];
  const sources = medias.map(urlImage).filter((u): u is string => Boolean(u));

  const imageUrl = sources[0] ? await copierImage(supabase, sources[0], id) : null;

  const { error } = await supabase.from("actualites").insert({
    id,
    titre,
    slug: await slugLibre(supabase, titre),
    extrait,
    contenu,
    image_url: imageUrl,
    publie_le: post.timestamp,
    instagram_id: post.id,
  });
  if (error) throw error;

  // Les autres photos d'un carrousel vont dans la galerie de l'actu.
  const galerie = [];
  for (let i = 1; i < sources.length; i++) {
    galerie.push({
      actualite_id: id,
      url: await copierImage(supabase, sources[i], `gallery/${id}/${crypto.randomUUID()}`),
      position: i - 1,
    });
  }
  if (galerie.length > 0) await supabase.from("actualite_photos").insert(galerie);
  return titre;
}

Deno.serve(async () => {
  const fluxUrl = Deno.env.get("INSTAGRAM_FEED_URL");
  if (!fluxUrl) return json({ ignore: "Secret INSTAGRAM_FEED_URL non renseigné." });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );

  const reponse = await fetch(fluxUrl);
  if (!reponse.ok) return json({ error: `Flux Instagram illisible (${reponse.status})` }, 502);
  const flux = (await reponse.json()) as { posts?: Post[] };

  const debut = Date.parse(DATE_DEBUT);
  const posts = (flux.posts ?? []).filter((p) => Date.parse(p.timestamp) >= debut);
  if (posts.length === 0) return json({ importees: [] });

  const { data: deja } = await supabase
    .from("actualites")
    .select("instagram_id")
    .in("instagram_id", posts.map((p) => p.id));
  const connues = new Set((deja ?? []).map((a: { instagram_id: string }) => a.instagram_id));

  // Les plus anciennes d'abord, pour garder l'ordre des slugs en cas de doublon.
  const nouvelles = posts
    .filter((p) => !connues.has(p.id))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const importees: string[] = [];
  const erreurs: string[] = [];
  for (const post of nouvelles) {
    try {
      importees.push(await importer(supabase, post));
    } catch (e) {
      erreurs.push(`${post.permalink} : ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return json({ importees, erreurs }, erreurs.length > 0 && importees.length === 0 ? 500 : 200);
});
