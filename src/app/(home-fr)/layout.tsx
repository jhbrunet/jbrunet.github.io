import type { Metadata, Viewport } from 'next';
import { HomeShell, ROOT_METADATA_FR, ROOT_VIEWPORT } from '@/home/components/HomeShell';

export const viewport: Viewport = ROOT_VIEWPORT;
export const metadata: Metadata = ROOT_METADATA_FR;

export default function FrenchHomeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <HomeShell lang="fr">{children}</HomeShell>;
}
