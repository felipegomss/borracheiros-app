"use client";

import { useState } from "react";
import { Share2Icon } from "lucide-react";

/** Abre o compartilhar do celular; no computador, copia o link. */
export function InviteButton({ path }: { path: string }) {
  const [message, setMessage] = useState("");

  async function invite() {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Borracheiros App", text: "Entra no app da nossa viagem:", url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copiado. É só colar no grupo.");
    } catch {
      setMessage(`Copia o link: ${url}`);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={invite}
        className="botao botao-secao w-full"
      >
        <Share2Icon aria-hidden="true" className="size-5" />
        Mandar o convite no grupo
      </button>
      <p role="status" className="mt-2 min-h-6 text-sm break-words text-tinta-suave">{message}</p>
    </div>
  );
}
