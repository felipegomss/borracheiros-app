import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { closePurchase, getSnapshot, saveOps } from "@/lib/shopping";
import { opSchema } from "@/lib/shopping-ops";

type Context = { params: Promise<{ id: string }> };

/** `me`: de quem é a fila. Se outra pessoa entrou neste aparelho, a marca não sobe no nome dela. */
const body = z.object({
  me: z.uuid().optional(), ops: z.array(opSchema).max(500), presence: z.enum(["in", "out"]).optional(), close: z.literal(true).optional(),
});
const fail = (status: number) => Response.json({ error: status }, { status });

async function snapshot(id: string, me: string) {
  const data = await getSnapshot(await getDb(), id, me);
  return data ? Response.json(data, { headers: { "cache-control": "no-store" } }) : fail(404);
}

export async function GET(_req: Request, { params }: Context) {
  const me = await currentMember();
  if (!me) return fail(401);
  const { id } = await params;
  return z.uuid().safeParse(id).success ? snapshot(id, me.id) : fail(404);
}

/**
 * Recebe as marcas da compra e, com `close`, fecha pra todos. É rota, e não action: a tela
 * aberta no mercado tem que continuar funcionando mesmo depois de um deploy novo.
 */
export async function POST(req: Request, { params }: Context) {
  const me = await currentMember();
  if (!me) return fail(401);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(id).success) return fail(404);
  if (!parsed.success) return fail(400);
  if (parsed.data.me && parsed.data.me !== me.id) return fail(403);
  if (!(await saveOps(await getDb(), id, me.id, parsed.data.ops, parsed.data.presence))) return fail(404);
  if (parsed.data.close) {
    const kept = await closePurchase(await getDb(), id, me.id);
    revalidatePath("/", "layout");
    return Response.json({ kept });
  }
  revalidatePath("/", "layout");
  return snapshot(id, me.id);
}
