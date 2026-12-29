import { sql } from "drizzle-orm";
import { getDb, hasDatabase } from "@/db";
import { inviteCode } from "@/lib/invite";

export const dynamic = "force-dynamic";

/** Diz se o deploy está completo, sem expor nenhum valor. */
export async function GET() {
  let banco: "ok" | "falta conectar" | "sem tabelas ou fora do ar" = "falta conectar";
  if (hasDatabase) {
    banco = await getDb()
      .then((db) => db.execute(sql`select 1 from members limit 1`))
      .then(() => "ok" as const)
      .catch(() => "sem tabelas ou fora do ar" as const);
  }
  const convite = inviteCode() ? "ok" : "falta configurar";
  const ok = banco === "ok" && convite === "ok";
  return Response.json({ ok, banco, convite }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
