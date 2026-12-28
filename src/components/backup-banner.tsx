"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { DATA_EVENT } from "@/lib/records";
import { codeWasSaved, formatCode, getSyncCode, markCodeSaved, subscribeSync } from "@/lib/sync";

export function BackupBanner() {
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    const refresh = () => {
      setCode(getSyncCode());
      setSaved(codeWasSaved());
    };
    refresh();
    window.addEventListener(DATA_EVENT, refresh);
    const stop = subscribeSync(refresh);
    return () => {
      window.removeEventListener(DATA_EVENT, refresh);
      stop();
    };
  }, []);

  if (!code || saved) return null;

  return (
    <div className="border-b border-[var(--color-warning)]/40 bg-[var(--color-surface)] px-4 py-3 text-sm">
      <p className="font-medium">Guarde este código de recuperação</p>
      <p className="mt-1 text-[var(--color-muted)]">
        Os dados agora também ficam copiados na nuvem. Se o navegador apagar tudo, este código traz de volta. Anote ou mande para você mesmo.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="font-mono tracking-wider">{formatCode(code)}</span>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(formatCode(code))}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-2 py-1 text-xs"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden />
          Copiar
        </button>
        <button
          type="button"
          onClick={() => {
            markCodeSaved();
            setSaved(true);
          }}
          className="rounded-lg bg-[var(--color-accent)] px-2 py-1 text-xs font-semibold text-white"
        >
          Já guardei
        </button>
      </div>
    </div>
  );
}
