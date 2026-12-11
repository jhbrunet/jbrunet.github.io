export default function Loading() {
  return (
    <div
      className="route-loader-bar"
      role="status"
      aria-live="polite"
      aria-label="Loading page"
    >
      <span className="sr-only">Loading…</span>
    </div>
  );
}
