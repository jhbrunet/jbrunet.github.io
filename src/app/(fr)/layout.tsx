import type { Metadata, Viewport } from 'next';
import {
  ROOT_METADATA,
  ROOT_VIEWPORT,
  RootShellLayout,
} from '@/components/RootShellLayout';

export const viewport: Viewport = ROOT_VIEWPORT;
export const metadata: Metadata = ROOT_METADATA;

export default function FrenchRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <RootShellLayout lang="fr">{children}</RootShellLayout>;
}
