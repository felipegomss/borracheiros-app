import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeForAll, readQueue, writeQueue } from "@/lib/fila";
import type { Op } from "@/lib/shopping-ops";

const COMPRA = "11111111-1111-4111-8111-111111111111";
const EU = "22222222-2222-4222-8222-222222222222";
const marca: Op = { kind: "mark", itemId: "33333333-3333-4333-8333-333333333333", status: "picked", quantity: null };
const assign = vi.fn();

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal("window", { location: { assign } });
  assign.mockClear();
  writeQueue(COMPRA, EU, [marca]);
});

describe("fechar a compra", () => {
  it("leva junto o que faltava subir e abre as compras feitas", async () => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ kept: true }));
    vi.stubGlobal("fetch", fetch);
    expect(await closeForAll(COMPRA, EU)).toBe(true);
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ me: EU, ops: [marca], close: true });
    expect(readQueue(COMPRA, EU)).toEqual([]);
    expect(assign).toHaveBeenCalledWith("/compras");
  });

  it.each([
    ["servidor com erro", async () => new Response(null, { status: 500 })],
    ["sem sinal", async () => { throw new TypeError("sem sinal"); }],
    ["resposta cortada no meio", async () => new Response("{")],
  ])("%s: avisa, não perde marca nem sai da tela", async (_what, answer) => {
    vi.stubGlobal("fetch", answer);
    expect(await closeForAll(COMPRA, EU)).toBe(false);
    expect(readQueue(COMPRA, EU)).toEqual([marca]);
    expect(assign).not.toHaveBeenCalled();
  });
});
