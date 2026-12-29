import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Compra } from "@/components/compra";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { getSnapshot } from "@/lib/shopping";

export const metadata: Metadata = { title: "Compra" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const snapshot = z.uuid().safeParse(id).success ? await getSnapshot(await getDb(), id) : null;
  if (!snapshot || snapshot.closed) redirect("/compras");
  return <Compra key={snapshot.id} initial={snapshot} mine={snapshot.owner.id === me.id} />;
}
