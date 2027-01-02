import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { list } from "@/components/conta-aberta";
import { names } from "@/components/mudanca";
import { Acoes, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { getAudit } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { walletsOf } from "@/lib/casal";
import { listMembers } from "@/lib/members";
import { getMoney } from "@/lib/money";
import { accountOf } from "@/lib/porque";
import { type Cents, formatReais } from "@/lib/split";

export const metadata: Metadata = { title: "Por que esse valor?" };

/** Um passo da conta, numerado, pra dar pra seguir de cima pra baixo. */
function Passo({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="px-5 pt-8">
      <h2 className="letreiro flex items-start gap-2.5 text-[1.5rem] text-secao uppercase">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-xs bg-secao text-lg text-white">{n}</span>
        <span className="min-w-0 pt-0.5 break-words">{title}</span>
      </h2>
      {children}
    </section>
  );
}

type LinhaProps = { title: string; detail?: string | string[]; value: string; href?: string; strong?: boolean };

function Linha({ title, detail, value, href, strong = false }: LinhaProps) {
  const line = (
    <>
      <span className="min-w-0 flex-1">
        <span className={`block leading-tight break-words first-letter:uppercase ${strong ? "text-lg font-bold" : "font-semibold"}`}>{title}</span>
        {[detail ?? []].flat().map((text) => <span key={text} className="mt-0.5 block text-[0.9375rem] text-tinta-suave first-letter:uppercase">{text}</span>)}
      </span>
      <span className={`shrink-0 tabular-nums ${strong ? "text-lg font-bold" : "font-semibold"}`}>{value}</span>
      {href ? <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-secao" /> : <span className="w-5 shrink-0" />}
    </>
  );
  const box = "flex min-h-13 items-center gap-3 py-2.5";
  return <li>{href ? <Link href={href} className={box}>{line}</Link> : <div className={box}>{line}</div>}</li>;
}

const Lista = ({ children }: { children: React.ReactNode }) => <ul className="mt-3 divide-y divide-linha border-y border-linha">{children}</ul>;

type Search = Promise<{ de?: string | string[]; pra?: string | string[] }>;

/** De onde sai o valor de um Pix, passo a passo. Qualquer pessoa do grupo pode ver qualquer um. */
export default async function WhyPage({ searchParams }: { searchParams: Search }) {
  const me = await requireMember();
  const db = await getDb();
  const [{ transfers, saldo, devido }, entries, people, { de, pra }] = await Promise.all([getMoney(db), getAudit(db), listMembers(db), searchParams]);
  const who = names(people, me.id);
  const { together } = walletsOf(people);
  const transfer = transfers.find((t) => t.from === de && t.to === pra);
  const band = (
    <Acoes>
      <Link href="/contas" className="botao botao-vazado">Contas</Link>
      <Link href="/contas/extrato" className="botao botao-cal flex-1">Saldos de todos</Link>
    </Acoes>
  );
  if (!transfer) {
    return (
      <Tela section="contas" band={band}>
        <header className="px-5 pt-5">
          <h1 className="letreiro text-[2.875rem] text-secao">AS CONTAS MUDARAM</h1>
          <p className="mt-2 text-lg">Esse Pix não é mais preciso, ou o valor é outro. O que falta agora tá em Saldos.</p>
        </header>
      </Tela>
    );
  }

  const side = (id: string) => {
    const ids = together(id).map((p) => p.id);
    const mine = ids.includes(me.id);
    const many = ids.length > 1;
    const name = mine ? (many ? "vocês" : "você") : list(ids.map(who));
    return { ids, many, name, alone: mine && !many };
  };
  const label = (id: string) => side(id).name;
  const payer = side(transfer.from);
  // O Pix é de uma pessoa só. Se ela acerta junto com alguém que ainda deve, essa falta desconta do que ela recebe.
  const payee = who(transfer.to);
  const [conta, dele] = [accountOf(entries, payer.ids), accountOf(entries, [transfer.to])];
  const due = devido.get(transfer.to) ?? 0;
  const partners = together(transfer.to).filter((p) => p.id !== transfer.to);
  const owed = -conta.balance;
  const going = transfers.filter((t) => t.from === transfer.from);
  const coming = transfers.filter((t) => t.to === transfer.to);
  const verb = (many: boolean, one: string, more: string) => (many ? more : one);
  const between = conta.parts.some((p) => p.among === p.each.length && payer.ids.includes(p.paidBy) && payer.many);
  const minus = (cents: Cents) => `- ${formatReais(cents)}`;
  let n = 0;

  return (
    <Tela section="contas" band={band}>
      <Atualizar />
      <header className="px-5 pt-5">
        <h1 className="letreiro text-[2rem]">POR QUE ESSE VALOR?</h1>
        <Valor cents={transfer.cents} fit={4} className="mt-3 text-secao" />
        <p className="mt-3 text-lg font-semibold break-words first-letter:uppercase">{payer.name} {verb(payer.many, "paga", "pagam")} {payee}.</p>
        {payer.many && <p className="mt-1">A conta é dos dois juntos. Não é cobrança no nome de um só.</p>}
      </header>

      <Passo n={++n} title={payer.alone ? "Sua parte nos gastos" : `A parte de ${payer.name}`}>
        <p className="mt-2">Quanto coube a {payer.name} em cada gasto do grupo.</p>
        <Lista>
          {conta.parts.map((p) => (
            <Linha
              key={p.id}
              href={`/contas/gastos/${p.id}`}
              title={p.description}
              detail={[
                `${who(p.paidBy)} pagou ${formatReais(p.total)}, ${p.among === 1 ? "só pra 1 pessoa" : p.equal ? `dividido por ${p.among}` : "com um valor pra cada"}`,
                payer.many ? p.each.map((s) => `${who(s.memberId)} ${formatReais(s.cents)}`).join(" + ") : "",
                p.extra.length ? (p.extra.length > 1 ? `Inclui ${p.extra.length} centavos que sobraram da divisão` : "Inclui 1 centavo que sobrou da divisão") : "",
              ].filter(Boolean)}
              value={formatReais(p.cents)}
            />
          ))}
          <Linha strong title="Soma das partes" value={formatReais(conta.totals.parts)} />
        </Lista>
      </Passo>

      <Passo n={++n} title={`O que ${payer.name} já ${verb(payer.many, "pagou", "pagaram")}`}>
        {conta.paid.length === 0 && conta.sent.length === 0 && conta.received.length === 0 ? (
          <p className="mt-2">Nada até agora: nenhum gasto do grupo e nenhum Pix.</p>
        ) : (
          <>
            <p className="mt-2">{conta.received.length > 0 ? "O que foi pago desconta. Pix recebido soma, porque esse dinheiro já voltou." : "Tudo isso desconta."}</p>
            <Lista>
              {conta.paid.map((p) => (
                <Linha key={p.id} href={`/contas/gastos/${p.id}`} title={p.description} detail={payer.many ? `Gasto que ${who(p.by)} pagou` : "Gasto do grupo"} value={minus(p.cents)} />
              ))}
              {conta.sent.map((p) => <Linha key={p.id} title={`Pix pra ${who(p.to)}`} detail={payer.many ? `Mandado por ${who(p.from)}` : "Já marcado como pago"} value={minus(p.cents)} />)}
              {conta.received.map((p) => <Linha key={p.id} title={`Pix de ${who(p.from)}`} detail={payer.many ? `Recebido por ${who(p.to)}` : "Já marcado como pago"} value={`+ ${formatReais(p.cents)}`} />)}
            </Lista>
            {between && <p className="mt-3 text-[0.9375rem] text-tinta-suave">Gasto só entre os dois aparece nos passos 1 e 2 com o mesmo valor, então não muda a conta.</p>}
          </>
        )}
      </Passo>

      <Passo n={++n} title="A conta">
        <Lista>
          <Linha title="Soma das partes" value={formatReais(conta.totals.parts)} />
          <Linha title="Gastos já pagos" value={minus(conta.totals.paid)} />
          {conta.totals.sent > 0 && <Linha title="Pix já mandados" value={minus(conta.totals.sent)} />}
          {conta.totals.received > 0 && <Linha title="Pix já recebidos" value={`+ ${formatReais(conta.totals.received)}`} />}
          <Linha strong title="Falta pagar" value={formatReais(owed)} />
        </Lista>
        {going.length > 1 && (
          <>
            <p className="mt-4">Esse valor sai em {going.length} Pix:</p>
            <Lista>
              {going.map((t) => (
                <Linha key={t.to} title={`Pra ${who(t.to)}`} detail={t === transfer ? "É este" : undefined} strong={t === transfer} value={formatReais(t.cents)} href={t === transfer ? undefined : `/contas/porque?de=${t.from}&pra=${t.to}`} />
              ))}
            </Lista>
          </>
        )}
      </Passo>

      <Passo n={++n} title={`Por que pra ${payee}`}>
        <p className="mt-2 first-letter:uppercase">
          {payee} já botou mais dinheiro do que a própria parte e tem a receber:
        </p>
        <Lista>
          <Linha title="Gastos já pagos" value={formatReais(dele.totals.paid)} />
          <Linha title="Parte nos gastos" value={minus(dele.totals.parts)} />
          {dele.totals.sent > 0 && <Linha title="Pix já mandados" value={`+ ${formatReais(dele.totals.sent)}`} />}
          {dele.totals.received > 0 && <Linha title="Pix já recebidos" value={minus(dele.totals.received)} />}
          {due !== dele.balance && partners.map((p) => (
            <Linha key={p.id} href={`/contas/extrato?de=${p.id}`} title={`Falta da parte de ${who(p.id)}`} detail="Os dois acertam juntos, então desconta aqui" value={minus(-(saldo.get(p.id) ?? 0))} />
          ))}
          <Linha strong title="Tem a receber" value={formatReais(due)} />
        </Lista>
        {partners.length > 0 && (
          <p className="mt-3 text-[0.9375rem] text-tinta-suave first-letter:uppercase">{list([payee, ...partners.map((p) => who(p.id))])} acertam juntos, e cada Pix vai pra quem dos dois pagou.</p>
        )}
        {coming.length > 1 && (
          <>
            <p className="mt-4">Esse valor chega em {coming.length} Pix:</p>
            <Lista>
              {coming.map((t) => (
                <Linha key={t.from} title={`De ${label(t.from)}`} detail={t === transfer ? "É este" : undefined} strong={t === transfer} value={formatReais(t.cents)} href={t === transfer ? undefined : `/contas/porque?de=${t.from}&pra=${t.to}`} />
              ))}
            </Lista>
          </>
        )}
        <p className="mt-4">Quem deve manda direto pra quem tem a receber, mesmo que outra pessoa tenha pago o gasto. Dá a mesma conta, com menos Pix.</p>
      </Passo>
    </Tela>
  );
}
