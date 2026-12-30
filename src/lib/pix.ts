/**
 * Chave Pix: conferir o que foi digitado, guardar no formato do Banco Central e mostrar de um jeito que dá pra ler.
 * O celular leva +55 na frente: é o formato oficial, e sem ele os 11 números se confundem com um CPF.
 */
export const PIX_KINDS = { celular: "Celular", cpf: "CPF", email: "E-mail", aleatoria: "Chave aleatória" } as const;
export type PixKind = keyof typeof PIX_KINDS;
export type Pix = { kind: PixKind; key: string };

type Parsed = { ok: true; value: Pix & { label: string } } | { ok: false; error: string };
const bad = (error: string): Parsed => ({ ok: false, error });
export const isPixKind = (kind: string): kind is PixKind => Object.hasOwn(PIX_KINDS, kind);

/** Os DDDs que existem. Pega número trocado e boa parte dos CPFs digitados como celular. */
const DDD = /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8}$/;

function validCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  return [9, 10].every((n) => {
    const sum = [...cpf.slice(0, n)].reduce((total, d, i) => total + Number(d) * (n + 1 - i), 0);
    return ((sum * 10) % 11) % 10 === Number(cpf[n]);
  });
}

/** `label` é o que fica no registro: diz qual chave era sem deixar ninguém usar. Do CPF não sobra número nenhum. */
export function parsePix(kind: string, typed: string): Parsed {
  const value = typed.normalize("NFKC").replace(/[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "");
  if (!isPixKind(kind)) return bad("Escolhe o tipo da chave.");
  if (kind === "celular") {
    const digits = value.replace(/\D/g, "").replace(/^0+/, "").replace(/^55(?=\d{11}$)/, "");
    if (!DDD.test(digits)) return bad("Esse celular não parece certo. Coloca o DDD e os 9 números.");
    return { ok: true, value: { kind, key: `+55${digits}`, label: `celular final ${digits.slice(-4)}` } };
  }
  if (kind === "cpf") {
    const digits = value.replace(/[.-]/g, "");
    return validCpf(digits) ? { ok: true, value: { kind, key: digits, label: "CPF" } } : bad("Esse CPF não bate. Confere os números.");
  }
  const key = value.toLowerCase();
  if (kind === "email") {
    if (key.length > 77 || !/^[a-z0-9.!#$&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(key)) return bad("Esse e-mail não parece certo. Confere e tenta de novo.");
    return { ok: true, value: { kind, key, label: `e-mail ${key.slice(0, 2)}…${key.slice(key.indexOf("@"))}` } };
  }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key)) return bad("Cola a chave aleatória inteira, com os tracinhos.");
  return { ok: true, value: { kind, key, label: `chave aleatória final ${key.slice(-4)}` } };
}

/** Só pra ler. O que se copia é sempre `key`. */
export function readablePix({ kind, key }: Pix): string {
  if (kind === "celular") return key.replace(/^\+55(\d\d)(\d{5})(\d{4})$/, "($1) $2-$3");
  if (kind === "cpf") return key.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return key;
}
