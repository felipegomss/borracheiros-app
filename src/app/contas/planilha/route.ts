import { getDb } from "@/db";
import { getAudit } from "@/lib/audit";
import { currentMember } from "@/lib/auth";
import { today } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { toCsv } from "@/lib/planilha";

/** O registro inteiro das contas, pra refazer o cálculo fora do app. */
export async function GET() {
  if (!(await currentMember())) return new Response("Entra no app pra baixar a planilha.", { status: 401 });
  const db = await getDb();
  const [entries, people] = await Promise.all([getAudit(db), listMembers(db)]);
  return new Response(toCsv(entries, (id) => people.find((p) => p.id === id)?.name ?? id), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="borracheiros-contas-${today()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
