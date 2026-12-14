import { handlePasteUrlPost } from '@/lib/feeds/pasteUrl';

export async function POST(request: Request) {
  return handlePasteUrlPost(request);
}
