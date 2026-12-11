export default function LoadingFr() {
  return (
    <div
      className="route-loader-bar"
      role="status"
      aria-live="polite"
      aria-label="Chargement de la page"
    >
      <span className="sr-only">Chargement…</span>
    </div>
  );
}
