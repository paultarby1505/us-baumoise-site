# US Baumoise Rugby — site officiel

Site du club de rugby US Baumoise (Baume-les-Dames, Doubs) : actualités, effectif et calendrier des matchs.

## Stack

- [Next.js](https://nextjs.org/) (App Router, TypeScript, Tailwind CSS)
- [Supabase](https://supabase.com/) pour le contenu (actualités, joueurs, matchs)
- Déployé sur [Vercel](https://vercel.com/)

## Développement local

1. `npm install`
2. Copier `.env.example` vers `.env.local` et renseigner les variables Supabase
3. `npm run dev`
4. Ouvrir http://localhost:3000

## Gestion du contenu

Le contenu est stocké dans Supabase, dans 3 tables :

- `actualites` — titre, slug, extrait, contenu, publie_le
- `joueurs` — prenom, nom, numero, poste, categorie
- `matchs` — adversaire, domicile, date_match, lieu, competition, score_us, score_adverse

S'y ajoutent notamment `classements` et `match_evenements` (feuille de match :
essais, buteurs, cartons, remplacements). Les migrations SQL sont dans
`supabase/migrations/`.

## Feuille de match et assistant IA

Dans l'admin, chaque match a un bouton **Résultat** : on y écrit (ou dicte) le
compte rendu du match, l'assistant IA remplit le score, les marqueurs, les cartons
et les changements, puis l'enregistrement met à jour le score et le classement de
la catégorie (sans jamais compter un match deux fois). Un joueur absent de
l'effectif du site est affiché avec « (OB) » après son nom.

L'assistant a besoin de la variable d'environnement `ANTHROPIC_API_KEY` (clé créée
sur https://platform.claude.com) dans les réglages Vercel. Sans elle, la feuille de
match se remplit à la main et le classement se met quand même à jour.

On peut aussi modifier les tables directement depuis le Table Editor de Supabase (https://supabase.com/dashboard).

## Publications Instagram → actualités

Chaque publication du compte Instagram du club (depuis le 1er décembre 2026)
devient automatiquement une actualité : titre = première ligne de la légende,
photo copiée dans le stockage du site, autres photos d'un carrousel dans la
galerie de l'actu, lien vers la publication en bas du texte. La fonction
Supabase `instagram-sync` tourne toutes les 2 heures (migration
`20261216150000_synchro_instagram.sql`) et n'importe jamais deux fois la même
publication. Une actu importée se modifie ou se supprime dans l'admin comme
les autres (supprimée, elle ne revient que si sa publication est encore dans
le flux).

Instagram ne laisse pas lire les publications d'un compte sans créer une
application Meta (compte professionnel, jeton à renouveler tous les 60 jours).
On passe donc par [Behold](https://behold.so), qui s'en charge :

1. Créer un compte gratuit sur behold.so et y connecter le compte Instagram du club.
2. Créer un flux de type **JSON** et copier son adresse (`https://feeds.behold.so/...`).
3. La coller dans le secret `INSTAGRAM_FEED_URL` (Supabase → Edge Functions → Secrets).

L'offre gratuite de Behold met le flux à jour une fois par jour et ne contient
que les 6 dernières publications : au-delà de 6 posts par jour, les plus
anciens seraient manqués (l'offre à 10 $/mois lève ces limites).
