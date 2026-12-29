import type { Metadata } from "next";
import { GastoForm } from "@/components/gasto-form";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { today } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { nextTurn } from "@/lib/money";

export const metadata: Metadata = { title: "Lançar gasto" };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ oque?: string | string[] }> }) {
  const me = await requireMember();
  const db = await getDb();
  const [people, turn, { oque }] = await Promise.all([listMembers(db), nextTurn(db), searchParams]);
  return (
    <GastoForm
      people={people.map(({ id, name }) => ({ id, name })).sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))}
      me={me.id}
      initial={{ description: typeof oque === "string" ? oque.slice(0, 60) : "", cents: null, paidBy: me.id, day: today(), split: "equal", turn, shares: [] }}
    />
  );
}
