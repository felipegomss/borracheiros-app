import { isValidInvite } from "@/lib/invite";
import { buildManifest } from "@/lib/manifest";

export async function GET(_request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const start = isValidInvite(codigo) ? `/entrar/${encodeURIComponent(codigo)}` : "/";
  return new Response(JSON.stringify(buildManifest(start)), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store" },
  });
}
