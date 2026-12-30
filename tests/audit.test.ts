import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { getAudit, latestFirst, leftover, statement } from "@/lib/audit";
import { type ExpenseInput, getMoney, payTransfer, removeExpense, saveExpense, undoPayment } from "@/lib/money";
import { toCsv } from "@/lib/planilha";
import { type Share, signedReais } from "@/lib/split";
import { join } from "./helpers";

const NAMES = ["Ana Lima", "Beto Souza", "Caio Reis", "Duda Alves", "Lia Prado", "Nina Melo", "Rafa Dias"];
let db: Db;
let ids: string[];
const name = (id: string) => NAMES[ids.indexOf(id)]!;

beforeEach(async () => {
  db = await createLocalDb();
  ids = await join(db, ...NAMES);
});

/** Lê o CSV do zero, como uma planilha faria: nada do app além do texto do arquivo. */
function readCsv(csv: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  const body = csv.replace(/^\uFEFF/, "");
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    const row = rows.at(-1)!;
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') quoted = false; else row[row.length - 1] += c;
    } else if (c === '"') quoted = true;
    else if (c === ";") row.push("");
    else if (c === "\r" && body[i + 1] === "\n") { rows.push([""]); i++; } else row[row.length - 1] += c;
  }
  const [header, ...lines] = rows.filter((r) => r.length > 1);
  return lines.map((line) => Object.fromEntries(header!.map((h, i) => [h, line[i]!])));
}
const cents = (value: string) => Math.round(Number(value.replace(",", ".")) * 100);
const sheet = async () => readCsv(toCsv(await getAudit(db), name));
const sums = (rows: Record<string, string>[], key: string) => {
  const out: Record<string, number> = Object.fromEntries(NAMES.map((n) => [n, 0]));
  for (const row of rows) out[row["Pessoa"]!]! += cents(row[key]!);
  return out;
};
const appBalances = async () => {
  const { saldo } = await getMoney(db);
  return Object.fromEntries(ids.map((id) => [name(id), saldo.get(id) ?? 0]));
};

const spend = async (input: Partial<ExpenseInput> & { cents: number; paidBy: string }, by = input.paidBy, id?: string) => {
  const saved = await saveExpense(db, by, { description: "Mercado", day: "2026-12-30", turn: 0, split: "equal", memberIds: ids, ...input } as ExpenseInput, id);
  if (!saved.ok) throw new Error(saved.error);
  return saved.value.id;
};

describe("registro das contas", () => {
  it("guarda quem fez, quando, e o antes e o depois de cada mudança, até a remoção", async () => {
    const [ana, beto, caio] = ids as [string, string, string];
    const start = Date.now();
    const id = await spend({ cents: 9000, paidBy: caio, split: "equal", memberIds: [ana, beto, caio] });
    await spend({ cents: 6000, paidBy: caio, split: "equal", memberIds: [ana, caio] }, beto, id);
    await spend({ cents: 6000, paidBy: ana, split: "equal", memberIds: [ana, caio], description: "Feira" }, ana, id);
    await removeExpense(db, caio, id);
    const [entry] = await getAudit(db);
    expect(entry).toMatchObject({ number: 1, status: "apagado" });
    expect(entry!.events.map((e) => [e.action, name(e.by), e.before?.cents, e.after?.cents])).toEqual([
      ["lançou", "Caio Reis", undefined, 9000], ["mudou", "Beto Souza", 9000, 6000], ["mudou", "Ana Lima", 6000, 6000], ["apagou", "Caio Reis", 6000, undefined],
    ]);
    expect(entry!.events[2]).toMatchObject({ before: { description: "Mercado", paidBy: caio }, after: { description: "Feira", paidBy: ana } });
    for (const e of entry!.events) expect(Math.abs(e.at.getTime() - start)).toBeLessThan(60_000);
    expect((await sheet()).map((r) => r["Situação"])).toEqual([..."VVVVV"].map(() => "Versão antiga").concat("Apagado", "Apagado"));
    expect((await sheet()).at(-1)).toMatchObject({ "Gravado por": "Ana Lima", "Apagado por": "Caio Reis" });
  });

  it("transferência feita e desfeita fica no registro sem contar", async () => {
    const [ana, beto] = ids as [string, string];
    await spend({ cents: 5000, paidBy: ana, split: "equal", memberIds: [beto] });
    const paid = await payTransfer(db, beto, { from: beto, to: ana, cents: 5000 });
    if (!paid.ok) throw new Error(paid.error);
    expect(statement(await getAudit(db), beto).map((l) => l.balance)).toEqual([-5000, 0]);
    await undoPayment(db, ana, paid.value);
    const payment = (await getAudit(db)).find((e) => e.current.kind === "transferencia")!;
    expect(payment).toMatchObject({ status: "apagado", events: [{ action: "lançou", by: beto }, { action: "apagou", by: ana }] });
    expect(sums(await sheet(), "Efeito no saldo")).toEqual(await appBalances());
  });

  it("o banco recusa apagar ou reescrever o registro", async () => {
    const id = await spend({ cents: 700, paidBy: ids[0]! });
    await spend({ cents: 800, paidBy: ids[0]! }, ids[0]!, id);
    for (const q of [sql`delete from money_changes`, sql`update money_changes set before = '{}'`, sql`delete from expenses`]) await expect(db.execute(q)).rejects.toThrow();
    expect((await getAudit(db))[0]!.events).toHaveLength(2);
  });

  it("diz quem ficou com o centavo que sobrou", async () => {
    await spend({ cents: 10000, paidBy: ids[0]!, split: "equal", memberIds: ids.slice(0, 3) });
    const [entry] = await getAudit(db);
    const rest = leftover(entry!.current)!;
    expect(rest).toMatchObject({ base: 3333, extra: 1 });
    expect(rest.who).toHaveLength(1);
  });
});

describe("tela de contas", () => {
  it("lista só o que vale, do dia mais novo pro mais antigo, com os pagamentos no meio", async () => {
    const [ana, beto] = ids as [string, string];
    const spend = async (description: string, day: string) => {
      const saved = await saveExpense(db, ana, { description, cents: 1000, paidBy: ana, day, turn: 0, split: "equal", memberIds: [ana, beto] });
      return saved.ok ? saved.value.id : "";
    };
    await spend("Futuro", "2099-01-02");
    await spend("Velho", "2020-01-01");
    await removeExpense(db, ana, await spend("Apagado", "2099-01-03"));
    await spend("Futuro, depois", "2099-01-02");
    await payTransfer(db, beto, { from: beto, to: ana, cents: 1500 });
    expect(latestFirst(await getAudit(db)).map(({ current: v }) => (v.kind === "gasto" ? v.description : "pagamento")))
      .toEqual(["Futuro, depois", "Futuro", "pagamento", "Velho"]);
  });

  it("escreve o sinal do saldo", () => {
    expect([83038, -6769, 0].map(signedReais)).toEqual(["+ R$ 830,38", "- R$ 67,69", "R$ 0,00"]);
  });
});

describe("planilha", () => {
  it("abre no Excel e no Google Sheets em português, sem virar fórmula", async () => {
    await spend({ cents: 123456, paidBy: ids[0]!, description: '=SOMA(1;2) "x"' });
    const csv = toCsv(await getAudit(db), name);
    expect(csv.startsWith("\uFEFFNúmero;Registro;Situação;Dia;")).toBe(true);
    const [first] = readCsv(csv);
    expect(first).toMatchObject({ "Descrição": "'=SOMA(1;2) \"x\"", "Dia": "30/12/2026", "Pagou": "1234,56", "Registro": "Gasto", "Situação": "Vale" });
    expect(first!["Gravado em"]).toMatch(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
  });

  it("refazer a conta só com o arquivo dá o mesmo saldo do app, no centavo, em 150 mudanças sorteadas", async () => {
    let seed = 20261229;
    const draw = (max: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % max;
    const some = () => { const list = ids.filter(() => draw(3) > 0); return list.length ? list : [ids[draw(7)]!]; };
    const live: string[] = [];
    const input = (): Partial<ExpenseInput> & { cents: number; paidBy: string } => {
      const paidBy = ids[draw(7)]!, turn = draw(50), members = some();
      if (draw(3)) return { cents: 1 + draw(90_000), paidBy, turn, split: "equal", memberIds: members };
      const shares: Share[] = members.map((memberId) => ({ memberId, cents: 1 + draw(20_000) }));
      return { cents: shares.reduce((s, x) => s + x.cents, 0), paidBy, turn, split: "custom", shares };
    };
    const seen = { pay: 0, undo: 0, edit: 0, remove: 0 };
    for (let i = 0; i < 150; i++) {
      const what = draw(10), by = ids[draw(7)]!;
      const money = what >= 7 ? await getMoney(db) : null;
      if (what < 5 || !live.length) live.push(await spend(input(), by));
      else if (what === 5) { await spend(input(), by, live[draw(live.length)]!); seen.edit++; }
      else if (what === 6) { await removeExpense(db, by, live.splice(draw(live.length), 1)[0]!); seen.remove++; }
      else if (what < 9 && money!.transfers.length) { const t = money!.transfers[draw(money!.transfers.length)]!; await payTransfer(db, t.from, t); seen.pay++; }
      else if (money!.payments.length) { const p = money!.payments[draw(money!.payments.length)]!; await undoPayment(db, p.to, p.id); seen.undo++; }
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(2);

    const rows = await sheet();
    const app = await appBalances();
    // De dois jeitos: pela coluna pronta, e refazendo pagou menos deve só com o que vale.
    expect(sums(rows, "Efeito no saldo")).toEqual(app);
    const valid = rows.filter((r) => r["Situação"] === "Vale");
    const paid = sums(valid, "Pagou"), owes = sums(valid, "Deve");
    expect(Object.fromEntries(NAMES.map((n) => [n, paid[n]! - owes[n]!]))).toEqual(app);
    expect(Object.values(app).reduce((a, b) => a + b, 0)).toBe(0);
    const entries = await getAudit(db);
    for (const id of ids) expect(statement(entries, id).at(-1)?.balance ?? 0).toBe(app[name(id)]);
    // Em todo registro, o que foi pago é igual ao que é devido.
    for (const number of new Set(rows.map((r) => r["Número"]))) {
      for (const at of new Set(rows.filter((r) => r["Número"] === number).map((r) => r["Situação"]))) {
        const own = rows.filter((r) => r["Número"] === number && r["Situação"] === at);
        expect(own.reduce((s, r) => s + cents(r["Pagou"]!) - cents(r["Deve"]!), 0)).toBe(0);
      }
    }
  }, 60_000);
});
