import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { GastoForm } from "@/components/gasto-form";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { listMembers } from "@/lib/members";
import { getExpense } from "@/lib/money";

export const metadata: Metadata = { title: "Mudar gasto" };

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const db = await getDb();
  const [expense, people] = await Promise.all([z.uuid().safeParse(id).success ? getExpense(db, id) : null, listMembers(db)]);
  if (!expense) redirect("/contas/gastos");
  const { description, cents, paidBy, day, split, turn, shares } = expense;

  return (
    <GastoForm
      people={people.map(({ id, name }) => ({ id, name })).sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))}
      me={me.id}
      initial={{ id, description, cents, paidBy, day, split, turn, shares }}
    />
  );
}
