import { useState } from "react";

export default function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // portapapeles no disponible (ej. contexto no seguro) — se ignora.
    }
  }

  return (
    <button className="copy-button" type="button" onClick={handleCopy}>
      {copied ? "✅ Copiado" : "📋 Copiar"}
    </button>
  );
}
