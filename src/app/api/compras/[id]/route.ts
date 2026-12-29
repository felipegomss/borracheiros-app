import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { getSnapshot, saveOps } from "@/lib/shopping";
import { opSchema } from "@/lib/shopping-ops";

type Context = { params: Promise<{ id: string }> };

const body = z.object({ ops: z.array(opSchema).max(500) });
const fail = (status: number) => Response.json({ error: status }, { status });

async function snapshot(id: string) {
  const data = await getSnapshot(await getDb(), id);
  return data ? Response.json(data, { headers: { "cache-control": "no-store" } }) : fail(404);
}

export async function GET(_req: Request, { params }: Context) {
  if (!(await currentMember())) return fail(401);
  const { id } = await params;
  return z.uuid().safeParse(id).success ? snapshot(id) : fail(404);
}

/** Recebe as marcas da compra. É rota, e não action, pra fila feita sem sinal subir mesmo depois de um deploy novo. */
export async function POST(req: Request, { params }: Context) {
  if (!(await currentMember())) return fail(401);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(id).success) return fail(404);
  if (!parsed.success) return fail(400);
  if (!(await saveOps(await getDb(), id, parsed.data.ops))) return fail(404);
  revalidatePath("/", "layout");
  return snapshot(id);
}
