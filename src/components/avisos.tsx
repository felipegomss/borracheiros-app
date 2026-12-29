"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { type Estado, readState, turnOff, turnOn } from "@/lib/avisos-aparelho";

/** Vazio enquanto o aparelho não respondeu. Lê de novo quando a pessoa volta dos ajustes do celular. */
function useEstado(me: string) {
  const [state, setState] = useState<Estado | null>(null);
  const read = useCallback(() => {
    if (document.visibilityState === "visible") readState(me).then(setState, () => setState("sem-suporte"));
  }, [me]);
  useEffect(() => {
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [read]);
  return [state, setState] as const;
}

const PASSOS = [
  "No Safari, toca em Compartilhar, o quadrado com a seta pra cima. Se não achar, ele fica dentro dos três pontinhos.",
  "Escolhe Adicionar à Tela de Início. Se aparecer a opção de abrir como app, deixa ligada.",
  "Abre o Borracheiros pelo ícone novo, entra com sua senha e volta aqui no Perfil pra ligar.",
];

const AJUDA: Partial<Record<Estado, string>> = {
  ligado: "Este aparelho avisa quando alguém lança, muda ou apaga um gasto com você, e quando marcam que te pagaram.",
  desligado: "Avisa quando alguém lança, muda ou apaga um gasto com você, e quando marcam que te pagaram. Vale só pra este aparelho.",
  bloqueado: "Os avisos do Borracheiros estão bloqueados neste aparelho. Libera nos ajustes de notificação do celular e volta aqui.",
  atualizar: "Este iPhone precisa de uma atualização pra receber avisos: o mínimo é o iOS 16.4.",
  "sem-suporte": "Este navegador não recebe avisos. No Android, abre o app no Chrome.",
};

export function Avisos({ me, chave }: { me: string; chave: string }) {
  const [state, setState] = useEstado(me);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!state) return null;

  const change = (work: Promise<Estado>, failed: string) => {
    setError("");
    start(async () => {
      try {
        setState(await work);
      } catch {
        setError(failed);
      }
    });
  };

  return (
    <section id="avisos" aria-label="Avisos no celular" className="scroll-mt-4 px-5 pt-6">
      <h2 className="text-xl font-bold">Avisos no celular</h2>
      {state === "instalar" ? (
        <>
          <p className="mt-1">No iPhone, os avisos só chegam com o app na Tela de Início:</p>
          <ol className="mt-3 space-y-3">
            {PASSOS.map((passo, i) => (
              <li key={passo} className="flex gap-3">
                <span aria-hidden="true" className="letreiro flex size-8 shrink-0 items-center justify-center rounded-xs bg-etiqueta text-lg">{i + 1}</span>
                <span>{passo}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="mt-1">{AJUDA[state]}</p>
      )}
      {state === "desligado" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => change(turnOn(me, chave), "Não deu pra ligar. Confere a internet e tenta de novo.")}
          className="botao botao-secao mt-3 w-full"
        >
          {pending ? "Ligando…" : "Ligar avisos"}
        </button>
      )}
      {state === "ligado" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => change(turnOff(), "Não deu pra desligar. Tenta de novo.")}
          className="botao mt-3 w-full border-2 border-secao text-secao"
        >
          {pending ? "Desligando…" : "Desligar avisos"}
        </button>
      )}
      <p role="alert" className="pt-3 font-semibold text-alerta empty:hidden">{error}</p>
    </section>
  );
}

const DISMISSED = "avisos-depois";
const nothing = () => () => {};
const dismissed = () => {
  try {
    return localStorage.getItem(DISMISSED) !== null;
  } catch {
    return true;
  }
};

/** Em Contas, pra quem ainda não ligou. "Agora não" vale pra sempre neste aparelho; no Perfil continua dando. */
export function ConviteAvisos({ me }: { me: string }) {
  const [state] = useEstado(me);
  const [closed, setClosed] = useState(false);
  const hidden = useSyncExternalStore(nothing, dismissed, () => true);
  if (hidden || closed || (state !== "desligado" && state !== "instalar")) return null;
  const later = () => {
    setClosed(true);
    try { localStorage.setItem(DISMISSED, "1"); } catch { /* some só até a próxima vez */ }
  };
  return (
    <aside aria-label="Avisos no celular" className="mx-5 mt-4 border-l-6 border-etiqueta bg-white px-4 py-3">
      <p className="font-semibold">Quer um aviso no celular quando lançarem um gasto com você?</p>
      <div className="mt-1 flex gap-6">
        <Link href="/perfil#avisos" className="flex min-h-11 items-center font-bold text-secao underline underline-offset-4">
          {state === "instalar" ? "Ver como" : "Ligar"}
        </Link>
        <button type="button" onClick={later} className="min-h-11 font-semibold underline underline-offset-4">Agora não</button>
      </div>
    </aside>
  );
}
