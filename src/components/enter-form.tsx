"use client";

import { useActionState } from "react";
import { ChevronRightIcon } from "lucide-react";
import { enter } from "@/app/actions";

type Props = { code: string; people: { id: string; name: string }[] };

export function EnterForm({ code, people }: Props) {
  const [state, action, pending] = useActionState(enter, null);

  return (
    <div className="space-y-8">
      {people.length > 0 && (
        <form action={action}>
          <input type="hidden" name="codigo" value={code} />
          <h2 className="font-semibold">Já está na lista? Toca no seu nome.</h2>
          <ul className="mt-2 divide-y divide-linha border-y border-linha">
            {people.map((p) => (
              <li key={p.id}>
                <button
                  name="memberId"
                  value={p.id}
                  disabled={pending}
                  className="flex min-h-14 w-full items-center justify-between gap-3 text-left text-lg active:bg-linha/50 disabled:opacity-60"
                >
                  <span className="min-w-0 truncate">{p.name}</span>
                  <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-borracha-suave" />
                </button>
              </li>
            ))}
          </ul>
        </form>
      )}

      <form action={action} className="space-y-3">
        <input type="hidden" name="codigo" value={code} />
        <label htmlFor="nome" className="block font-semibold">
          {people.length > 0 ? "Primeira vez aqui? Escreve seu nome." : "Como o pessoal te chama?"}
        </label>
        <input
          id="nome"
          name="nome"
          required
          minLength={2}
          maxLength={30}
          autoComplete="given-name"
          autoCapitalize="words"
          aria-describedby="erro"
          className="block min-h-13 w-full rounded-lg border-2 border-borracha bg-white px-4 text-lg"
        />
        <button
          disabled={pending}
          className="min-h-13 w-full rounded-lg bg-borracha px-5 font-semibold text-parede active:translate-y-px disabled:opacity-60"
        >
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>

      <p id="erro" role="alert" className="min-h-6 font-medium text-tinta">{state?.error}</p>
    </div>
  );
}
