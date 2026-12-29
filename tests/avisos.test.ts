import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { noticeDevices } from "@/db/schema";
import { announceChange, announceExpense, announcePayment, type Device, deviceSchema, type Notice, payload, publicKey, type Send, testDevice, turnOff, turnOn } from "@/lib/avisos";
import { changePassword, clearPassword, closeSession, createPassword, signInWith } from "@/lib/members";
import { type ExpenseInput, getMoney, payTransfer, removeExpense, saveExpense, undoPayment } from "@/lib/money";
import { join } from "./helpers";

type Person = { id: string; token: string; device: Device };
let db: Db;
let ana: Person;
let beto: Person;
let caio: Person;
let sent: { to: string; notice: Notice }[];

const deviceOf = (name: string): Device => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, p256dh: "chave", auth: "segredo" });
const send: Send = async (device, notice) => {
  sent.push({ to: device.endpoint.split("/").at(-1)!, notice });
  return { status: 201 };
};
const people = () => sent.map((s) => s.to).sort();

async function person(id: string, name: string): Promise<Person> {
  const session = await createPassword(db, id, `senha-${name}`);
  if (!session.ok) throw new Error(session.error);
  const device = deviceOf(name);
  await turnOn(db, session.value, device);
  return { id, token: session.value, device };
}

beforeEach(async () => {
  sent = [];
  db = await createLocalDb();
  const ids = await join(db, "Ana", "Beto", "Caio");
  [ana, beto, caio] = [await person(ids[0]!, "ana"), await person(ids[1]!, "beto"), await person(ids[2]!, "caio")];
});

async function spend(by: Person, paidBy: Person, among: Person[], cents = 9000) {
  const input: ExpenseInput = { description: "Mercado", cents, paidBy: paidBy.id, day: "2026-12-30", turn: 0, split: "equal", memberIds: among.map((p) => p.id) };
  const saved = await saveExpense(db, by.id, input);
  if (!saved.ok) throw new Error(saved.error);
  return saved.value.id;
}

describe("quem recebe", () => {
  it("gasto avisa quem divide, com a parte de cada um, menos quem lançou", async () => {
    const id = await spend(ana, ana, [ana, beto, caio]);
    await announceExpense(db, id, send);
    expect(people()).toEqual(["beto", "caio"]);
    expect(sent[0]!.notice).toEqual({ title: "Mercado, R$ 90,00", body: "Ana pagou. Sua parte: R$ 30,00.", url: `/contas/gastos/${id}`, tag: id.replaceAll("-", "") });
  });

  it("quem está fora da divisão não recebe", async () => {
    await announceExpense(db, await spend(ana, ana, [ana, beto]), send);
    expect(people()).toEqual(["beto"]);
  });

  it("gasto lançado no nome de outra pessoa avisa quem aparece como pagador", async () => {
    await announceExpense(db, await spend(ana, caio, [ana, beto]), send);
    expect(Object.fromEntries(sent.map((s) => [s.to, s.notice.body]))).toEqual({
      beto: "Ana lançou, Caio pagou. Sua parte: R$ 45,00.",
      caio: "Ana lançou que você pagou. Você não entra na divisão.",
    });
  });

  it("pagamento avisa quem recebe, e só quando foi o outro que marcou", async () => {
    await spend(caio, caio, [beto], 5000);
    const due = { from: beto.id, to: caio.id, cents: 5000 };
    const paid = await payTransfer(db, beto.id, due);
    await announcePayment(db, paid.ok ? paid.value : "", send);
    expect(people()).toEqual(["caio"]);
    expect(sent[0]!.notice.title).toBe("Beto marcou que te pagou R$ 50,00");

    sent = [];
    await spend(caio, caio, [beto], 5000);
    const received = await payTransfer(db, caio.id, due);
    await announcePayment(db, received.ok ? received.value : "", send);
    expect(received.ok).toBe(true);
    expect(sent).toEqual([]);
  });
});

describe("gasto que muda", () => {
  async function edit(by: Person, id: string, paidBy: Person, among: Person[], cents: number, description = "Mercado") {
    const saved = await saveExpense(db, by.id, { description, cents, paidBy: paidBy.id, day: "2026-12-30", turn: 0, split: "equal", memberIds: among.map((p) => p.id) }, id);
    if (!saved.ok) throw new Error(saved.error);
    await announceChange(db, saved.value.change!, send);
    return Object.fromEntries(sent.map((s) => [s.to, s.notice.body]));
  }

  it("diz quanto era e quanto ficou, menos pra quem mudou", async () => {
    const id = await spend(ana, ana, [ana, beto, caio]);
    expect(await edit(ana, id, ana, [ana, beto, caio], 12000)).toEqual({
      beto: "Ana mudou. Sua parte era R$ 30,00 e agora é R$ 40,00.",
      caio: "Ana mudou. Sua parte era R$ 30,00 e agora é R$ 40,00.",
    });
    expect(sent[0]!.notice.title).toBe("Gasto mudou: Mercado, R$ 120,00");
  });

  it("quem teve o valor igual não recebe", async () => {
    const id = await spend(ana, ana, [ana, beto, caio]);
    expect(await edit(ana, id, ana, [ana, beto, caio], 9000, "Padaria")).toEqual({});
    // Beto sai, Caio segue com R$ 30,00.
    expect(await edit(ana, id, ana, [ana, caio], 6000)).toEqual({ beto: "Ana mudou. Sua parte era R$ 30,00 e agora você não entra na divisão." });
  });

  it("trocar quem pagou avisa os dois", async () => {
    const id = await spend(ana, beto, [ana, beto]);
    expect(await edit(ana, id, caio, [ana, beto], 9000)).toEqual({
      beto: "Ana mudou. Você não aparece mais como quem pagou.",
      caio: "Ana mudou. Agora você aparece como quem pagou.",
    });
  });

  it("duas mudanças seguidas contam cada uma a sua", async () => {
    const id = await spend(ana, ana, [ana, beto]);
    const input = (cents: number): ExpenseInput => ({ description: "Mercado", cents, paidBy: ana.id, day: "2026-12-30", turn: 0, split: "equal", memberIds: [ana.id, beto.id] });
    const [one, two] = [await saveExpense(db, ana.id, input(10000), id), await saveExpense(db, ana.id, input(20000), id)];
    for (const saved of [one, two]) await announceChange(db, saved.ok ? saved.value.change! : "", send);
    expect(sent.map((s) => s.notice.body)).toEqual([
      "Ana mudou. Sua parte era R$ 45,00 e agora é R$ 50,00.",
      "Ana mudou. Sua parte era R$ 50,00 e agora é R$ 100,00.",
    ]);
  });

  it("apagar avisa quem dividia e quem pagou, uma vez só", async () => {
    const id = await spend(ana, caio, [ana, beto]);
    const change = await removeExpense(db, ana.id, id);
    await announceChange(db, change!, send);
    expect(Object.fromEntries(sent.map((s) => [s.to, s.notice.body]))).toEqual({
      beto: "Ana apagou. Sua parte era R$ 45,00.",
      caio: "Ana apagou o que você tinha pago. Você não entrava na divisão.",
    });
    expect(sent[0]!.notice.title).toBe("Gasto apagado: Mercado, R$ 90,00");
    expect(await removeExpense(db, ana.id, id)).toBeNull();
  });

  it("pagamento desfeito avisa o outro lado", async () => {
    await spend(caio, caio, [beto], 5000);
    const undo = async (by: Person) => {
      sent = [];
      const paid = await payTransfer(db, beto.id, { from: beto.id, to: caio.id, cents: 5000 });
      const undone = await undoPayment(db, by.id, paid.ok ? paid.value : "");
      await announceChange(db, undone.ok ? undone.value! : "", send);
      return sent.map((s) => [s.to, s.notice.title, s.notice.body]);
    };
    expect(await undo(beto)).toEqual([["caio", "Pagamento de R$ 50,00 desfeito", "Beto desmarcou que te pagou."]]);
    expect(await undo(caio)).toEqual([["beto", "Pagamento de R$ 50,00 desfeito", "Caio desmarcou o pagamento que você fez."]]);
  });
});

describe("aparelho", () => {
  const received = async (p: Person) => {
    sent = [];
    await announceExpense(db, await spend(ana, ana, [p]), send);
    return people();
  };

  it("chega em todos os aparelhos da pessoa, uma vez em cada", async () => {
    const other = await signInWith(db, beto.id, "senha-beto");
    if (other.ok) await turnOn(db, other.value, deviceOf("beto-2"));
    await turnOn(db, beto.token, beto.device);
    expect(await received(beto)).toEqual(["beto", "beto-2"]);
  });

  it("desligar, sair, zerar ou trocar a senha param os avisos", async () => {
    await turnOff(db, caio.token);
    expect(await received(caio)).toEqual([]);
    await turnOn(db, caio.token, caio.device);
    await closeSession(db, caio.token);
    expect(await received(caio)).toEqual([]);
    await clearPassword(db, beto.id);
    expect(await received(beto)).toEqual([]);

    const other = await signInWith(db, ana.id, "senha-ana");
    await changePassword(db, ana.id, "senha-ana", "outra-senha", other.ok ? other.value : "");
    expect(await db.select().from(noticeDevices)).toEqual([]);
  });

  it("aparelho que passou pra outra pessoa só recebe os avisos dela", async () => {
    await turnOn(db, caio.token, beto.device);
    expect(await received(beto)).toEqual([]);
    expect(await received(caio)).toEqual(["beto"]);
  });

  it("só aceita endereço dos serviços de aviso", () => {
    const valid = (endpoint: string) => deviceSchema.safeParse({ endpoint, keys: { p256dh: "a", auth: "b" } }).success;
    expect(["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x"].map(valid)).toEqual([true, true, true]);
    expect(["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evilpush.apple.com/x", "https://localhost/x", "https://fcm.googleapis.com:8443/x", "x"].map(valid)).toEqual([false, false, false, false, false, false]);
  });
});

describe("quando dá errado", () => {
  it("serviço fora do ar não lança erro, não repete e não mexe no gasto", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    let tries = 0;
    await announceExpense(db, await spend(ana, ana, [ana, beto, caio]), async () => {
      tries++;
      throw new Error("fora do ar");
    });
    expect(tries).toBe(2);
    expect((await getMoney(db)).expenses).toHaveLength(1);
    expect(await db.select().from(noticeDevices)).toHaveLength(3);
    quiet.mockRestore();
  });

  it("aparelho que não existe mais sai da lista, os outros ficam", async () => {
    await announceExpense(db, await spend(ana, ana, [beto, caio]), async (device) => ({ status: device.endpoint === beto.device.endpoint ? 410 : 201 }));
    expect(await db.select().from(noticeDevices).where(eq(noticeDevices.endpoint, beto.device.endpoint))).toEqual([]);
    expect(await db.select().from(noticeDevices)).toHaveLength(2);
  });
});

describe("teste do aparelho", () => {
  const last = async (p: Person) => {
    const [row] = await db.select().from(noticeDevices).where(eq(noticeDevices.endpoint, p.device.endpoint));
    return [row?.lastStatus, row?.lastReason];
  };

  it("vai só pro aparelho de quem pediu e anota a resposta", async () => {
    expect(await testDevice(db, beto.token, send)).toBe(true);
    expect(people()).toEqual(["beto"]);
    expect(await last(beto)).toEqual([201, null]);
    expect(await last(caio)).toEqual([null, null]);
    // Abrir o app de novo renova o registro e não apaga a resposta.
    await turnOn(db, beto.token, beto.device);
    expect(await last(beto)).toEqual([201, null]);
  });

  it("recusa do celular aparece pra pessoa e fica anotada, sem desligar o aparelho", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await testDevice(db, beto.token, async () => ({ status: 400, reason: "BadWebPushTopic" }))).toBe(false);
    expect(await last(beto)).toEqual([400, "BadWebPushTopic"]);
    expect(await testDevice(db, beto.token, async () => ({ status: 410 }))).toBe(false);
    expect(await last(beto)).toEqual([410, null]);
    await turnOff(db, beto.token);
    expect(await testDevice(db, beto.token, send)).toBe(false);
    quiet.mockRestore();
  });
});

describe("envio de verdade", () => {
  it("as chaves nascem uma vez só, mesmo com vários pedindo juntos", async () => {
    const keys = await Promise.all([publicKey(db), publicKey(db), publicKey(db)]);
    expect(new Set(keys).size).toBe(1);
  });

  it("o celular consegue abrir o que foi cifrado, e a assinatura confere", async () => {
    const phone = createECDH("prime256v1");
    phone.generateKeys();
    const auth = randomBytes(16);
    const device: Device = { endpoint: "https://fcm.googleapis.com/fcm/send/real", p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") };
    await turnOn(db, beto.token, device);
    let request!: ReturnType<typeof webpush.generateRequestDetails>;
    const spy = vi.spyOn(webpush, "sendNotification").mockImplementation(async (sub, payload, options) => {
      request = webpush.generateRequestDetails(sub, payload!, options);
      return { statusCode: 201, body: "", headers: {} };
    });
    const id = await spend(ana, ana, [beto]);
    await announceExpense(db, id);
    spy.mockRestore();

    // RFC 8188 e 8291, do lado de quem recebe.
    const body = request.body as Buffer;
    const salt = body.subarray(0, 16);
    const server = body.subarray(21, 21 + body[20]!);
    const info = Buffer.concat([Buffer.from("WebPush: info\0"), phone.getPublicKey(), server]);
    const ikm = Buffer.from(hkdfSync("sha256", phone.computeSecret(server), auth, info, 32));
    const derive = (label: string, size: number) => Buffer.from(hkdfSync("sha256", ikm, salt, `Content-Encoding: ${label}\0`, size));
    const box = body.subarray(21 + body[20]!);
    const open = createDecipheriv("aes-128-gcm", derive("aes128gcm", 16), derive("nonce", 12));
    open.setAuthTag(box.subarray(-16));
    const text = Buffer.concat([open.update(box.subarray(0, -16)), open.final()]).toString().replace(/\x02\0*$/, "");
    expect(JSON.parse(text)).toMatchObject({
      web_push: 8030,
      notification: { title: "Mercado, R$ 90,00", body: "Ana pagou. Sua parte: R$ 90,00.", navigate: `https://borracheiros-app.vercel.app/contas/gastos/${id}` },
    });

    const [, jwt, k] = /t=([^,]+), ?k=(.+)/.exec(String(request.headers.Authorization))!;
    expect(k).toBe(await publicKey(db));
    const [head, claims, signature] = jwt!.split(".") as [string, string, string];
    const point = Buffer.from(k!, "base64url");
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://borracheiros-app.vercel.app" });
    expect(request.headers).toMatchObject({ Urgency: "high" });
    expect(request.headers).not.toHaveProperty("Topic");
  });
});

describe("sw.js", () => {
  type Handler = (event: unknown) => void;
  function worker(windows: { focus: () => Promise<void>; navigate: (url: string) => Promise<void> }[] = []) {
    const on: Record<string, Handler> = {};
    const shown: [string, Record<string, unknown>][] = [];
    const opened: string[] = [];
    const self = {
      addEventListener: (name: string, fn: Handler) => { on[name] = fn; },
      location: { origin: "https://app" },
      registration: { showNotification: async (title: string, options: Record<string, unknown>) => { shown.push([title, options]); } },
      clients: { matchAll: async () => windows, openWindow: async (url: string) => { opened.push(url); } },
    };
    runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, caches: {}, fetch: () => {} });
    const fire = async (name: string, event: object) => {
      let work: Promise<unknown> = Promise.resolve();
      on[name]!({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; } });
      await work;
    };
    return { fire, shown, opened };
  }

  it("mostra todo aviso, até o que chega estragado", async () => {
    const { fire, shown } = worker();
    await fire("push", { data: { json: () => JSON.parse(payload({ title: "Mercado", body: "Ana pagou.", url: "/contas/gastos/1", tag: "1" })) } });
    await fire("push", { data: null });
    await fire("push", { data: null, notification: {} });
    expect(shown.map(([title, o]) => [title, o.body, o.tag, o.renotify])).toEqual([["Mercado", "Ana pagou.", "1", true], ["Novidade nas contas", "Abre o app pra ver.", undefined, false]]);
  });

  it("tocar abre o gasto, na janela aberta se tiver uma", async () => {
    const click = { notification: { close: () => {}, data: { url: "/contas/gastos/1" } } };
    const cold = worker();
    await cold.fire("notificationclick", click);
    expect(cold.opened).toEqual(["https://app/contas/gastos/1"]);

    const visited: string[] = [];
    const warm = worker([{ focus: async () => {}, navigate: async (url) => { visited.push(url); } }]);
    await warm.fire("notificationclick", click);
    expect(visited).toEqual(["https://app/contas/gastos/1"]);
    expect(warm.opened).toEqual([]);
  });
});
