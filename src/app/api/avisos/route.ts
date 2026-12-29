import { z } from "zod";
import { getDb } from "@/db";
import { currentMember, sessionToken } from "@/lib/auth";
import { deviceSchema, publicKey, testDevice, turnOff, turnOn } from "@/lib/avisos";

/** `me`: pra quem o aparelho quer aviso. */
const body = z.object({ me: z.uuid(), device: deviceSchema });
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
  if (parsed.data.me !== me.id) return answer(403);
  await turnOn(await getDb(), (await sessionToken())!, parsed.data.device);
  return answer(204);
}

/** Manda um aviso de teste pra este aparelho e diz se o serviço do celular aceitou. */
export async function POST() {
  if (!(await currentMember())) return answer(401);
  return Response.json({ sent: await testDevice(await getDb(), (await sessionToken())!) });
}

export async function DELETE() {
  if (!(await currentMember())) return answer(401);
  await turnOff(await getDb(), (await sessionToken())!);
  return answer(204);
}
