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
  triggerLabel?: string;
  action: FormAction;
  submit: string;
  /** Texto do botão de apagar; sem ele, não dá pra apagar. */
  remove?: string;
  children: React.ReactNode;
};

/** Folha que sobe do pé da tela com um formulário. Fecha sozinha quando salva. */
export function Folha({ title, trigger, triggerClass, triggerLabel, ...form }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <button type="button" className={triggerClass} aria-label={triggerLabel} aria-haspopup="dialog" onClick={() => setOpen(true)}>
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

function Conteudo({ action, submit, remove, children, done }: Pick<Props, "action" | "submit" | "remove" | "children"> & { done: () => void }) {
  const [sure, setSure] = useState(false);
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
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
    >
      {children}
      <p role="alert" className="font-semibold text-alerta empty:hidden">{state && !state.ok ? state.error : ""}</p>
      <button disabled={pending} className="botao botao-secao w-full">{pending ? "Salvando…" : submit}</button>
      {remove &&
        (sure ? (
          <button name="apagar" value="1" formNoValidate disabled={pending} className="botao w-full border-2 border-alerta text-alerta">
            Apagar mesmo
          </button>
        ) : (
          <button type="button" onClick={() => setSure(true)} className="min-h-11 w-full font-semibold text-tinta-suave underline underline-offset-4">
            {remove}
          </button>
        ))}
    </form>
  );
}
