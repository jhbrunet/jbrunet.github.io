import type { Metadata, Viewport } from 'next';
import { NotFoundView } from '@/components/NotFoundView';
import { ROOT_VIEWPORT, RootShellLayout } from '@/components/RootShellLayout';

export const viewport: Viewport = ROOT_VIEWPORT;

export const metadata: Metadata = {
  title: '404 — Gate Missed (DNF / DSQ) | Julian Brunet',
  description: 'Page not found on jbrunet.com.',
};

export default function GlobalNotFound() {
  return (
    <RootShellLayout lang="en">
      <NotFoundView />
    </RootShellLayout>
  );
}
