"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { changePix } from "@/app/actions";
import { type Pix, PIX_KINDS, type PixKind, readablePix } from "@/lib/pix";
import { Campo } from "./campos";
import { Folha } from "./folha";

const EXEMPLO: Record<PixKind, { hint: string } & React.ComponentProps<"input">> = {
  celular: { hint: "com DDD", type: "tel", inputMode: "tel", autoComplete: "tel" },
  cpf: { hint: "só os números", inputMode: "numeric", autoComplete: "off" },
  email: { hint: "", type: "text", inputMode: "email", autoComplete: "email" },
  aleatoria: { hint: "copia no app do banco e cola aqui", autoComplete: "off" },
};

type Props = { id: string; title: string; trigger: React.ReactNode; triggerClass: string; /** Só pro dono: a chave de agora já vem no campo. */ current?: Pix; has: boolean; mine?: boolean };

export function MudarPix({ id, title, trigger, triggerClass, current, has, mine = false }: Props) {
  const [kind, setKind] = useState<PixKind>(current?.kind ?? "celular");
  const [done, setDone] = useState(false);
  const { hint, ...input } = EXEMPLO[kind];
  return (
    <>
      <Folha
        title={title}
        trigger={trigger}
        triggerClass={triggerClass}
        submit="Salvar chave"
        action={async (_prev, form) => {
          setDone(false);
          const result = await changePix(id, form);
          if (result?.ok) setDone(true);
          return result;
        }}
      >
        <label className="block font-semibold">
          Tipo da chave
          <select name="tipo" value={kind} onChange={(e) => setKind(e.target.value as PixKind)} className="campo mt-1.5">
            {Object.entries(PIX_KINDS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <Campo key={kind} label="Chave" hint={hint && `(${hint})`} name="chave" maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck={false} defaultValue={current?.kind === kind ? readablePix(current) : ""} {...input} />
        <p className="text-tinta-suave">
          {has && "Pra tirar a chave, deixa em branco e salva. "}Só vê a chave quem tem que fazer um Pix {mine ? "pra você" : "pra essa pessoa"}.
        </p>
      </Folha>
      <p role="status" className="pb-3 font-semibold text-secao empty:hidden">{done && "Salvo."}</p>
    </>
  );
}

/** A chave de quem recebe, pra levar pro app do banco. */
export function CopiarPix({ pix, name, tell = false }: { pix: Pix; name: string; /** Diz de quem é: num casal, o banco mostra só um nome. */ tell?: boolean }) {
  const [state, setState] = useState<"" | "copiou" | "falhou">("");
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (state !== "copiou") return;
    const back = setTimeout(() => setState(""), 4000);
    return () => clearTimeout(back);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(pix.key);
      setState("copiou");
    } catch {
      setState("falhou");
      if (text.current) getSelection()?.selectAllChildren(text.current);
    }
  }

  return (
    <div className="rounded-md border border-borda bg-white p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 basis-40">
          <span className="block text-[0.9375rem] text-tinta-suave">Pix{tell && ` de ${name}`}, {PIX_KINDS[pix.kind].toLowerCase().replace("cpf", "CPF")}</span>
          <span ref={text} className="block text-lg leading-tight font-semibold wrap-anywhere select-all">{state === "falhou" ? pix.key : readablePix(pix)}</span>
        </span>
        <button type="button" onClick={copy} aria-label={`Copiar a chave Pix de ${name}`} className="botao min-h-12 shrink-0 bg-etiqueta max-[350px]:w-full">
          {state === "copiou" ? <CheckIcon aria-hidden="true" className="size-5" /> : <CopyIcon aria-hidden="true" className="size-5" />}
          {state === "copiou" ? "Copiada" : "Copiar"}
        </button>
      </div>
      <p role="status" className="mt-2 font-semibold empty:hidden">
        {state === "falhou" && "Não deu pra copiar sozinho. Segura em cima da chave e copia."}
        {state === "copiou" && <span className="sr-only">Chave copiada</span>}
      </p>
    </div>
  );
}
