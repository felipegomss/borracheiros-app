import { CompraGuardada } from "@/components/compra-guardada";
import { Placa } from "@/components/placa";

export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <>
      <Placa>Sem internet por aqui.</Placa>
      <main className="mx-auto max-w-lg px-5 py-8">
        <p>Quando o sinal voltar, abre o app de novo.</p>
        <CompraGuardada />
      </main>
    </>
  );
}
