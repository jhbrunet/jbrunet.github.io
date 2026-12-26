import type { Metadata, Viewport } from 'next';
import { HomeShell, ROOT_METADATA, ROOT_VIEWPORT } from '@/home/components/HomeShell';

export const viewport: Viewport = ROOT_VIEWPORT;
export const metadata: Metadata = ROOT_METADATA;

export default function EnglishHomeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <HomeShell lang="en">{children}</HomeShell>;
}
