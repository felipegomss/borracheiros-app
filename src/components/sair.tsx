"use client";

import { leave } from "@/app/actions";
import { forgetPages } from "@/lib/fila";

export function Sair() {
  return (
    <form action={async () => { await forgetPages().catch(() => {}); await leave(); }} className="mt-4">
      <button className="min-h-11 font-semibold text-tinta-suave underline underline-offset-4">Sair deste aparelho</button>
    </form>
  );
}
