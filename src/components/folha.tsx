"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { XIcon } from "lucide-react";

export type FormState = { ok: true } | { ok: false; error: string } | null;
export type FormAction = (prev: FormState, form: FormData) => Promise<FormState>;

type Props = {
  title: string;
  /** Conteúdo do botão que abre. */
  trigger: React.ReactNode;
  triggerClass: string;
  action: FormAction;
  submit: string;
  children: React.ReactNode;
};

/** Folha que sobe do pé da tela com um formulário. Fecha sozinha quando salva. */
export function Folha({ title, trigger, triggerClass, ...form }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sheet = dialog.current;
    if (!open || !sheet) return;
    sheet.showModal();
    // No iPhone o teclado cobre o pé da tela sem avisar o layout: a folha sobe o que ele esconde.
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      const covered = view.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - view.height - view.offsetTop);
      sheet.style.bottom = covered ? `${covered}px` : "";
      sheet.style.maxHeight = covered ? `${view.height * 0.96}px` : "";
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [open]);

  return (
    <>
      <button type="button" className={triggerClass} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {trigger}
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={title}
          onClose={() => setOpen(false)}
          onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
          className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto border-t-6 border-etiqueta bg-cal text-left text-base font-medium text-tinta"
        >
          <div className="px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <h2 className="letreiro text-[1.75rem] text-secao">{title}</h2>
              <button type="button" aria-label="Fechar" onClick={() => dialog.current?.close()} className="-mr-3 flex size-12 items-center justify-center text-tinta-suave">
                <XIcon aria-hidden="true" className="size-6" />
              </button>
            </div>
            <Conteudo {...form} done={() => dialog.current?.close()} />
          </div>
        </dialog>
      )}
    </>
  );
}

function Conteudo({ action, submit, children, done }: Pick<Props, "action" | "submit" | "children"> & { done: () => void }) {
  const [state, run, pending] = useActionState<FormState, FormData>(async (prev, form) => {
    try {
      const result = await action(prev, form);
      if (result?.ok) done();
      return result;
    } catch (err) {
      // Redirecionamento do Next passa por aqui e precisa seguir.
      if (typeof err === "object" && err && "digest" in err) throw err;
      return { ok: false, error: "Sem sinal. Tenta de novo quando voltar." };
    }
  }, null);

  return (
    <form
      className="mt-3 space-y-4"
      onSubmit={(e) => {
        // Enviar por aqui, e não pelo action do form, mantém o que foi digitado quando dá erro.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
    >
      {children}
      <p role="alert" className="font-semibold text-alerta empty:hidden">{state && !state.ok ? state.error : ""}</p>
      <button disabled={pending} className="botao botao-secao w-full">{pending ? "Salvando…" : submit}</button>
    </form>
  );
}
