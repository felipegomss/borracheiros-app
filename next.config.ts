import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Banco local de desenvolvimento (wasm): fica fora do bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  // O iOS lê o ícone e o manifesto do HTML inicial ao "Adicionar à Tela de Início".
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // O link de convite leva um código: nunca vai como referência para outro site.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
