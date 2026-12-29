"use client";

import { useId, useState } from "react";

type Props = { label: string; name: string; hint?: string; nova?: boolean; autoFocus?: boolean };

export function CampoSenha({ label, name, hint, nova = false, autoFocus }: Props) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      <div className="relative mt-1.5">
        <input
          id={id}
          name={name}
          type={show ? "text" : "password"}
          required
          minLength={nova ? 6 : undefined}
          maxLength={100}
          autoFocus={autoFocus}
          autoComplete={nova ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={hint ? `${id}-ajuda` : undefined}
          className="campo pr-24"
        />
        <button type="button" aria-pressed={show} aria-label={`${show ? "Esconder" : "Mostrar"}: ${label}`} onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 px-4 font-semibold text-secao">
          {show ? "Esconder" : "Mostrar"}
        </button>
      </div>
      {hint && <p id={`${id}-ajuda`} className="mt-2 text-sm text-tinta-suave">{hint}</p>}
    </div>
  );
}
