"use client";

import { useActionState, useState } from "react";
import { enter, login } from "@/app/actions";
import { CampoSenha } from "./campo-senha";

const Senha = ({ nova = false }: { nova?: boolean }) => (
  <CampoSenha
    label={nova ? "Cria a sua senha" : "Sua senha"}
    name="senha"
    nova={nova}
    hint={nova ? "Pelo menos 6 letras ou números. Você vai usar em qualquer celular." : "Esqueceu? Pede no grupo pra zerarem e cria outra pelo convite."}
  />
);

const Entrar = ({ pending, label = "Entrar" }: { pending: boolean; label?: string }) => (
  <button disabled={pending} className="botao botao-secao w-full">{pending ? "Entrando…" : label}</button>
);

const Erro = ({ children }: { children?: string }) => (
  <p role="alert" className="min-h-6 font-semibold text-alerta">{children}</p>
);

/** Pelo convite: nome na lista fechada, e a senha de cada um. */
export function EnterForm({ code, people }: { code: string; people: { id: string; name: string; hasPassword: boolean }[] }) {
  const [state, action, pending] = useActionState(enter, null);
  const [chosen, setChosen] = useState("");
  const person = people.find((p) => p.id === chosen);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="codigo" value={code} />
      <label className="block font-semibold">
        Quem é você?
        <select name="memberId" required value={chosen} onChange={(e) => setChosen(e.target.value)} className="campo mt-1.5">
          <option value="" disabled>Escolhe seu nome</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {person && (
        <>
          {/* Pro celular guardar a senha junto com o nome certo. */}
          <input type="text" name="usuario" autoComplete="username" value={person.name} readOnly hidden />
          {!person.hasPassword && <input type="hidden" name="nova" value="1" />}
          <Senha key={person.id} nova={!person.hasPassword} />
          <Entrar pending={pending} label={person.hasPassword ? "Entrar" : "Criar senha e entrar"} />
        </>
      )}
      <Erro>{state?.error}</Erro>
    </form>
  );
}

/** Sem o convite: nome escrito, pra lista de pessoas não ficar aberta na internet. */
export function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  const [name, setName] = useState("");
  return (
    <form action={action} className="space-y-5">
      <label className="block font-semibold">
        Seu nome
        <input name="nome" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="words" autoCorrect="off" spellCheck={false} className="campo mt-1.5" />
      </label>
      <Senha />
      <Entrar pending={pending} />
      <Erro>{state?.error}</Erro>
    </form>
  );
}
