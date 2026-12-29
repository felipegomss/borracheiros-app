import { after } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { currentMember, sessionToken } from "@/lib/auth";
import { announceDevice, deviceSchema, publicKey, turnOff, turnOn } from "@/lib/avisos";

/** `me`: pra quem o aparelho quer aviso. `fresh`: a pessoa acabou de tocar em ligar. */
const body = z.object({ me: z.uuid(), fresh: z.boolean(), device: deviceSchema });
const answer = (status: number) => new Response(null, { status });

export async function GET() {
  if (!(await currentMember())) return answer(401);
  return Response.json({ key: await publicKey(await getDb()) }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request) {
  const me = await currentMember();
  if (!me) return answer(401);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return answer(415);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return answer(400);
  const { fresh, device } = parsed.data;
  if (parsed.data.me !== me.id) return answer(403);
  const db = await getDb();
  await turnOn(db, (await sessionToken())!, device);
  if (fresh) after(() => announceDevice(db, device));
  return answer(204);
}

export async function DELETE() {
  if (!(await currentMember())) return answer(401);
  await turnOff(await getDb(), (await sessionToken())!);
  return answer(204);
}
