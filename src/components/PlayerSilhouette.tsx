// Silhouette affichée à la place de la photo d'un joueur ou d'une joueuse.
export default function PlayerSilhouette({
  feminin = false,
  className,
}: {
  feminin?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      {feminin ? (
        // Un seul tracé : la couleur est translucide, deux formes superposées
        // laisseraient une zone plus claire.
        <path d="M12 3.4c-2.7 0-4.8 2-4.8 4.8v3.6c0 1.2-.5 2-1.2 2.6.9.4 2.2.4 3.3-.1A4 4 0 0 0 12 13a4 4 0 0 0 2.7-.7c1.1.5 2.4.5 3.3.1-.7-.6-1.2-1.4-1.2-2.6V8.2c0-2.8-2.1-4.8-4.8-4.8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8v1H4v-1z" />
      ) : (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8v1H4v-1z" />
        </>
      )}
    </svg>
  );
}
