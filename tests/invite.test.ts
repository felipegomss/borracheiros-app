import { afterEach, describe, expect, it, vi } from "vitest";
import { inviteCode, isValidInvite } from "@/lib/invite";

afterEach(() => vi.unstubAllEnvs());

describe("convite", () => {
  it("aceita só o código configurado", () => {
    vi.stubEnv("INVITE_CODE", "um-codigo-bem-comprido");
    expect(isValidInvite("um-codigo-bem-comprido")).toBe(true);
    for (const bad of ["", "um-codigo", "UM-CODIGO-BEM-COMPRIDO", null, undefined, 1]) expect(isValidInvite(bad)).toBe(false);
  });

  it("em produção, sem código ou com código curto, ninguém entra", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const code of ["", "curto"]) {
      vi.stubEnv("INVITE_CODE", code);
      expect(inviteCode()).toBeNull();
      expect(isValidInvite(code)).toBe(false);
      expect(isValidInvite("convite-local-dev")).toBe(false);
    }
  });
});
