"use client";

import { useState } from "react";
import { changeMyPassword } from "@/app/actions";
import { CampoSenha } from "./campo-senha";
import { Folha } from "./folha";

export function TrocarSenha({ name }: { name: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <Folha
        title="Trocar senha"
        trigger="Trocar senha"
        triggerClass="min-h-14 w-full text-left text-lg font-semibold"
        submit="Trocar senha"
        action={async (prev, form) => {
          setDone(false);
          const result = await changeMyPassword(prev, form);
          if (result?.ok) setDone(true);
          return result;
        }}
      >
        {/* Pro celular guardar a senha nova junto com o nome certo. */}
        <input type="text" name="usuario" autoComplete="username" value={name} readOnly hidden />
        <CampoSenha label="Senha de agora" name="atual" autoFocus />
        <CampoSenha label="Senha nova" name="nova" nova hint="Pelo menos 6 letras ou números. Nos outros aparelhos você vai precisar entrar de novo." />
      </Folha>
      <p role="status" className="pb-3 font-semibold text-secao empty:hidden">{done && "Senha trocada."}</p>
    </>
  );
}
