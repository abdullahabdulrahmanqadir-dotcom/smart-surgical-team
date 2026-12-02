/**
 * Stands in for a team member's portrait until an approved photo is supplied.
 * A plain head-and-shoulders outline in the theme's own tokens, so it reads as
 * "photo to follow" rather than as a person, in both themes.
 */
export default function TeamSilhouette({ label }: { label: string }) {
  return <div className="team-silhouette" role="img" aria-label={label}>
    <svg viewBox="0 0 120 124" aria-hidden="true" focusable="false">
      <circle cx="60" cy="44" r="22" />
      <path d="M18 124c0-26 19-44 42-44s42 18 42 44Z" />
    </svg>
  </div>;
}
