import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { GastoForm } from "@/components/gasto-form";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { clock, shortDate, today } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { getExpense } from "@/lib/money";
import { formatReais } from "@/lib/split";

export const metadata: Metadata = { title: "Mudar gasto" };

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const db = await getDb();
  const [expense, people] = await Promise.all([z.uuid().safeParse(id).success ? getExpense(db, id) : null, listMembers(db)]);
  if (!expense) redirect("/contas/gastos");
  const { description, cents, paidBy, day, split, turn, shares, history } = expense;

  return (
    <GastoForm
      people={people.map(({ id, name }) => ({ id, name })).sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))}
      me={me.id}
      initial={{ id, description, cents, paidBy, day, split, turn, shares }}
    >
      {history.length > 0 && (
        <section className="px-5 pt-4">
          <h2 className="font-bold">Mudanças</h2>
          <ul className="text-tinta-suave">
            {history.map((h) => (
              <li key={h.id} className="py-1">
                {h.name} mudou em {shortDate(today(h.createdAt))}, {clock(h.createdAt)}. Antes: {h.before.description}, {formatReais(h.before.cents)}, dividido por {h.before.shares.length}.
              </li>
            ))}
          </ul>
        </section>
      )}
    </GastoForm>
  );
}
