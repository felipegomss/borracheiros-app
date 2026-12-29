import { describe, expect, it } from "vitest";

import {
  assertExpense, balances, type Expense, formatReais, missingCents, parseReais,
  type Payment, settle, splitEqually, type Transfer,
} from "@/lib/split";

const GROUP = ["ana", "beto", "caio", "duda", "lia", "nina", "rafa"];
const total = (list: { cents: number }[]) => list.reduce((sum, item) => sum + item.cents, 0);
const asPayments = (list: Transfer[]): Payment[] => list;

/** Sorteio com semente, pra um erro sempre poder ser repetido. */
function random(seed: number) {
  let state = seed >>> 0;
  return (max: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}

describe("valor digitado", () => {
  it.each([
    ["342,50", 34250], ["342.50", 34250], ["342,5", 34250], ["1.234,56", 123456], ["1.234", 123400],
    ["R$ 80", 8000], [" 0,01 ", 1], ["1.234.567,89", 123456789],
  ])("lê %s", (text, cents) => expect(parseReais(text)).toBe(cents));
  it.each(["", "abc", "-5", "1,234", "1.23,4", "12.3456", "1,2,3", "1e3"])("recusa %j", (text) =>
    expect(parseReais(text)).toBeNull());
  it("mostra do jeito que se escreve", () => {
    expect([1, 34250, 123456789, -500].map(formatReais)).toEqual(["R$ 0,01", "R$ 342,50", "R$ 1.234.567,89", "-R$ 5,00"]);
  });
  it("lê de volta tudo o que mostra", () => {
    const next = random(1);
    for (let i = 0; i < 5000; i++) {
      const cents = next(1_000_000_000);
      expect(parseReais(formatReais(cents))).toBe(cents);
    }
  });
});

describe("um gasto", () => {
  it("R$ 100 por 3 vira 33,34 + 33,33 + 33,33", () => {
    expect(splitEqually(10000, ["ana", "beto", "caio"]).map((s) => s.cents)).toEqual([3334, 3333, 3333]);
  });
  it("a sobra roda conforme a vez, e a ordem de marcar não muda nada", () => {
    expect(splitEqually(10000, ["ana", "beto", "caio"], 2).map((s) => s.cents)).toEqual([3333, 3333, 3334]);
    expect(splitEqually(10000, ["caio", "ana", "beto"])).toEqual(splitEqually(10000, ["ana", "beto", "caio"]));
  });
  it("quem pagou e divide recebe só a parte dos outros", () => {
    const saldo = balances([{ paidBy: "caio", cents: 9000, shares: splitEqually(9000, ["ana", "beto", "caio"]) }]);
    expect(Object.fromEntries(saldo)).toEqual({ caio: 6000, ana: -3000, beto: -3000 });
  });
  it("pagou tudo pra outra pessoa: ela deve o valor inteiro", () => {
    const saldo = balances([{ paidBy: "caio", cents: 5000, shares: [{ memberId: "beto", cents: 5000 }] }]);
    expect(settle(saldo)).toEqual([{ from: "beto", to: "caio", cents: 5000 }]);
  });
  it("valores diferentes só passam quando fecham o total", () => {
    const shares = [{ memberId: "ana", cents: 6200 }, { memberId: "beto", cents: 4800 }];
    expect(missingCents(15000, shares)).toBe(4000);
    expect(missingCents(10000, shares)).toBe(-1000);
    expect(() => assertExpense({ paidBy: "caio", cents: 15000, shares })).toThrow("não bate");
    expect(() => assertExpense({ paidBy: "caio", cents: 11000, shares })).not.toThrow();
  });
  it("recusa entrada errada", () => {
    expect(() => splitEqually(0, GROUP)).toThrow();
    expect(() => splitEqually(10.5, GROUP)).toThrow();
    expect(() => splitEqually(100, [])).toThrow();
    expect(() => splitEqually(100, ["ana", "ana"])).toThrow();
    expect(() => balances([], [{ from: "ana", to: "ana", cents: 100 }])).toThrow();
    expect(() => settle(new Map([["ana", 1]]))).toThrow();
  });
});

describe("acerto do grupo", () => {
  it("dívida em corrente vira uma transferência só", () => {
    const one = (paidBy: string, memberId: string): Expense => ({ paidBy, cents: 1000, shares: [{ memberId, cents: 1000 }] });
    expect(settle(balances([one("beto", "ana"), one("caio", "beto")]))).toEqual([{ from: "ana", to: "caio", cents: 1000 }]);
    expect(settle(balances([one("beto", "ana"), one("caio", "beto"), one("ana", "caio")]))).toEqual([]);
  });
  it("acha os grupos que se acertam sozinhos, onde pegar sempre o maior erraria", () => {
    const saldo = new Map([["ana", 700], ["beto", 600], ["caio", 500], ["duda", -1100], ["lia", -400], ["nina", -300]]);
    // 600+500 = 1100 e 700 = 400+300: quatro transferências em vez de cinco.
    expect(settle(saldo)).toHaveLength(4);
  });
  it("o já paguei abate, e pagar a mais vira crédito", () => {
    const expense: Expense = { paidBy: "caio", cents: 5000, shares: [{ memberId: "beto", cents: 5000 }] };
    const pay = (cents: number) => settle(balances([expense], [{ from: "beto", to: "caio", cents }]));
    expect(pay(2000)).toEqual([{ from: "beto", to: "caio", cents: 3000 }]);
    expect(pay(5000)).toEqual([]);
    expect(pay(6000)).toEqual([{ from: "caio", to: "beto", cents: 1000 }]);
  });
});

/** Conferência independente: tenta todas as partições em grupos de soma zero. */
function fewestTransfers(values: number[]): number {
  const groups: number[] = [];
  let zeroGroups = 0;
  const visit = (i: number) => {
    if (i === values.length) {
      if (groups.every((g) => g === 0)) zeroGroups = Math.max(zeroGroups, groups.length);
      return;
    }
    for (let g = 0; g < groups.length; g++) {
      groups[g]! += values[i]!;
      visit(i + 1);
      groups[g]! -= values[i]!;
    }
    groups.push(values[i]!);
    visit(i + 1);
    groups.pop();
  };
  visit(0);
  return values.length - zeroGroups;
}

describe("viagens sorteadas", () => {
  it("20 mil viagens fecham no centavo", () => {
    for (let seed = 1; seed <= 20000; seed++) {
      const next = random(seed);
      const people = GROUP.slice(0, 2 + next(6));
      const pick = () => {
        const chosen = people.filter(() => next(2) === 1);
        return chosen.length > 0 ? chosen : [people[next(people.length)]!];
      };
      const expenses: Expense[] = Array.from({ length: 1 + next(12) }, (_, turn) => {
        const cents = 1 + next(next(3) === 0 ? 20 : 200000);
        const ids = pick();
        let shares = splitEqually(cents, ids, turn);
        expect(total(shares)).toBe(cents);
        const parts = shares.map((s) => s.cents);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
        if (next(3) === 0) {
          let left = cents;
          shares = ids.map((memberId, i) => {
            const part = i === ids.length - 1 ? left : next(left + 1);
            left -= part;
            return { memberId, cents: part };
          });
        }
        return { paidBy: people[next(people.length)]!, cents, shares };
      });
      const payments: Payment[] = Array.from({ length: next(4) }, () => {
        const from = next(people.length);
        const to = (from + 1 + next(people.length - 1)) % people.length;
        return { from: people[from]!, to: people[to]!, cents: 1 + next(50000) };
      });

      const saldo = balances(expenses, payments);
      expect([...saldo.values()].reduce((a, b) => a + b, 0)).toBe(0);
      const transfers = settle(saldo);
      const open = [...saldo.values()].filter((v) => v !== 0);
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, open.length - 1));
      for (const t of transfers) {
        expect(t.cents).toBeGreaterThan(0);
        // Quem deve só paga, quem tem a receber só recebe.
        expect(saldo.get(t.from)).toBeLessThan(0);
        expect(saldo.get(t.to)).toBeGreaterThan(0);
      }
      const after = balances(expenses, [...payments, ...asPayments(transfers)]);
      expect([...after.values()].every((v) => v === 0)).toBe(true);
      // A ordem em que os gastos foram lançados não muda o acerto.
      expect(settle(balances([...expenses].reverse(), [...payments].reverse()))).toEqual(transfers);
    }
  }, 60_000);

  it("com 7 pessoas é sempre o menor número de transferências", () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const next = random(seed);
      const values = Array.from({ length: 6 }, () => (next(9) - 4) * 100);
      values.push(-values.reduce((a, b) => a + b, 0));
      const open = values.filter((v) => v !== 0);
      const transfers = settle(new Map(values.map((v, i) => [GROUP[i]!, v])));
      expect(transfers).toHaveLength(fewestTransfers(open));
    }
  }, 60_000);

  it("grupo grande também fecha", () => {
    const next = random(7);
    const saldo = new Map<string, number>(Array.from({ length: 29 }, (_, i) => [`p${i}`, next(100000) - 50000]));
    saldo.set("p29", -[...saldo.values()].reduce((a, b) => a + b, 0));
    const transfers = settle(saldo);
    expect(transfers.length).toBeLessThan(30);
    const after = new Map(saldo);
    for (const t of transfers) {
      after.set(t.from, after.get(t.from)! + t.cents);
      after.set(t.to, after.get(t.to)! - t.cents);
    }
    expect([...after.values()].every((v) => v === 0)).toBe(true);
  });
});
