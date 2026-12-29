"use client";

import { useFormStatus } from "react-dom";

/** Botão de formulário que responde ao toque: enquanto o servidor trabalha, muda o texto e não aceita outro. */
export function Enviar({ busy, children, ...button }: { busy: string } & React.ComponentProps<"button">) {
  const { pending } = useFormStatus();
  return <button {...button} disabled={pending}>{pending ? busy : children}</button>;
}
