import "@fontsource-variable/archivo";
import "@fontsource/protest-strike/latin-400.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { AquiProvider } from "@/components/aqui";
import { ServiceWorker } from "@/components/service-worker";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { today } from "@/lib/dates";
import { ICONE, ICONE_APPLE } from "@/lib/icones";
import { inviteCode } from "@/lib/invite";
import { currentPurchase } from "@/lib/shopping";

const metadata: Metadata = {
  title: { default: "Borracheiros App", template: "%s | Borracheiros" },
  description: "O app da viagem dos Borracheiros.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Borracheiros", statusBarStyle: "default" },
  icons: {
    icon: [{ url: `${ICONE}-48.png`, sizes: "48x48", type: "image/png" }],
    apple: [{ url: ICONE_APPLE, sizes: "180x180" }],
  },
};

/** Quem já é do grupo instala o app já apontando pro convite, de qualquer tela. O porquê está em lib/manifest.ts. */
export async function generateMetadata(): Promise<Metadata> {
  const code = inviteCode();
  if (!code || !(await currentMember())) return metadata;
  return { ...metadata, manifest: `/entrar/${encodeURIComponent(code)}/manifest.webmanifest` };
}

export const viewport: Viewport = {
  themeColor: "#f1f3f1",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // No Android o teclado encurta a tela, e o botão do pé sobe junto.
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentMember();
  const market = me && (await currentPurchase(await getDb(), today(), me.id));
  return (
    <html lang="pt-BR">
      <body>
        <AquiProvider me={me && { id: me.id, name: me.name, nick: me.nick }} market={market}>{children}</AquiProvider>
        <ServiceWorker me={me?.id ?? null} />
      </body>
    </html>
  );
}
