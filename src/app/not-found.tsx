import Link from "next/link";
import { Placa } from "@/components/placa";

export default function NotFound() {
  return (
    <>
      <Placa>Essa página não existe.</Placa>
      <main className="mx-auto max-w-lg px-5 py-8">
        <Link href="/" className="botao botao-secao w-full">Ir pra Hoje</Link>
      </main>
    </>
  );
}
