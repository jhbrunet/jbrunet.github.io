import { BrandLogoMark } from '@/components/BrandLogoMark';

export default function LoadingFr() {
  return (
    <div
      className="route-loader"
      role="status"
      aria-live="polite"
      aria-label="Chargement de la page"
    >
      <div className="route-loader-inner">
        <BrandLogoMark
          variant="route"
          loop
          showWordmark
          ariaLabel="Chargement du logo J. Brunet"
        />
        <span className="route-loader-tag">PORTILLON / CHARGEMENT</span>
      </div>
    </div>
  );
}
