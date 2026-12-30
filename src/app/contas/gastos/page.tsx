import { redirect } from "next/navigation";

/** Os gastos agora ficam na própria tela de Contas. Aqui só chega quem estava com o app aberto de antes. */
export default function ExpensesPage() {
  redirect("/contas");
}
