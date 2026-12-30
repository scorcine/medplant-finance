"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Landmark, RefreshCw, Search, Target, TrendingUp } from "lucide-react";
import { Field, SelectInput, TextInput } from "@/components/form-field";
import { StatCard } from "@/components/stat-card";
import {
  TARGETS,
  alocacaoAtual,
  analisarCarteira,
  loadPlan,
  mesesParaMeta,
  patrimonioAtual,
  savePlan,
  sugestaoAporte,
  type AtivoMercado,
  type MercadoSnapshot,
  type Perfil,
  type PlanoInvestimento,
} from "@/lib/investimentos";
import { loadPositions, parseMoney, savePositions } from "@/lib/records";
import type { Position } from "@/lib/types";
import { formatBRL } from "@/lib/utils";

const PAGE_SIZE = 40;

function formatPct(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2).replace(".", ",")}%`;
}

function formatVolume(value: number) {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function moneyInput(value: number) {
  return value ? value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
}

function formatTaxa(value: number | null | undefined) {
  return `${(value ?? 0).toFixed(2).replace(".", ",")}%`;
}

export default function InvestimentosPage() {
  const [plan, setPlan] = useState<PlanoInvestimento>({
    meta: 500000,
    disponivel: 0,
    aporteMensal: 0,
    perfil: "conservador",
  });
  const [positions, setPositions] = useState<Position[]>([]);
  const [mercado, setMercado] = useState<MercadoSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"acoes" | "fiis" | "tesouro">("acoes");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [soLiquidos, setSoLiquidos] = useState(false);
  const [form, setForm] = useState({
    meta: moneyInput(plan.meta),
    disponivel: moneyInput(plan.disponivel),
    aporteMensal: moneyInput(plan.aporteMensal),
    perfil: plan.perfil,
  });

  const persistPlan = (next: PlanoInvestimento) => {
    setPlan(next);
    savePlan(next);
  };

  const loadMarket = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/mercado");
      const data = (await response.json()) as MercadoSnapshot;
      if (!response.ok) {
        setError("Não foi possível atualizar o mercado agora.");
        return;
      }
      setMercado(data);
    } catch {
      setError("Não foi possível atualizar o mercado agora.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPositions(loadPositions());
    const loaded = loadPlan();
    setPlan(loaded);
    setForm({
      meta: moneyInput(loaded.meta),
      disponivel: moneyInput(loaded.disponivel),
      aporteMensal: moneyInput(loaded.aporteMensal),
      perfil: loaded.perfil,
    });
    void loadMarket();
  }, [loadMarket]);

  const patrimonio = patrimonioAtual(positions, plan.disponivel);
  const alocacao = alocacaoAtual(positions, plan.disponivel);
  const alertas = analisarCarteira(positions, plan, mercado);
  const aportes = sugestaoAporte(positions, plan);
  const taxaRef = mercado?.indicadores.selicMeta ?? 13.75;
  const meses = mesesParaMeta(patrimonio, plan.meta, plan.aporteMensal, taxaRef);
  const falta = Math.max(0, plan.meta - patrimonio);
  const progresso = plan.meta > 0 ? Math.min(100, (patrimonio / plan.meta) * 100) : 0;
  const target = TARGETS[plan.perfil];

  const lista = useMemo(() => {
    const source = tab === "fiis" ? mercado?.fiis ?? [] : mercado?.acoes ?? [];
    const text = query.trim().toLowerCase();
    return source.filter((item) => {
      if (soLiquidos && item.liquidezBaixa) return false;
      if (!text) return true;
      return item.ticker.toLowerCase().includes(text) || item.nome.toLowerCase().includes(text);
    });
  }, [mercado, query, soLiquidos, tab]);

  const pages = Math.max(1, Math.ceil(lista.length / PAGE_SIZE));
  const visible = lista.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const maisNegociados = (tab === "fiis" ? mercado?.fiis : mercado?.acoes)?.filter((item) => !item.liquidezBaixa).slice(0, 8) ?? [];
  const maioresQuedas = [...(tab === "fiis" ? mercado?.fiis ?? [] : mercado?.acoes ?? [])]
    .filter((item) => !item.liquidezBaixa)
    .sort((a, b) => a.variacaoDia - b.variacaoDia)
    .slice(0, 5);
  const maioresAltas = [...(tab === "fiis" ? mercado?.fiis ?? [] : mercado?.acoes ?? [])]
    .filter((item) => !item.liquidezBaixa)
    .sort((a, b) => b.variacaoDia - a.variacaoDia)
    .slice(0, 5);

  function saveForm(event: React.FormEvent) {
    event.preventDefault();
    persistPlan({
      meta: parseMoney(form.meta) || 500000,
      disponivel: Math.max(0, parseMoney(form.disponivel) || 0),
      aporteMensal: Math.max(0, parseMoney(form.aporteMensal) || 0),
      perfil: form.perfil,
    });
  }

  function addToWallet(item: AtivoMercado) {
    const existing = positions.find((position) => position.ticker === item.ticker);
    if (existing) return;
    const next: Position = {
      id: crypto.randomUUID(),
      nome: item.ticker,
      ticker: item.ticker,
      classe: item.tipo === "fii" ? "FIIs" : "Ações",
      quantidade: 1,
      aplicado: item.preco,
      atual: item.preco,
      preco: item.preco,
      variacaoDia: item.variacaoDia,
      atualizadoEm: new Date().toISOString(),
    };
    const list = [...positions, next];
    setPositions(list);
    savePositions(list);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
            <TrendingUp className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Investimentos no Brasil</h1>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              Ações e units da B3, fundos imobiliários, Tesouro Direto e adequação da carteira no fechamento.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadMarket()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-border)] px-4 py-2 text-sm disabled:opacity-50"
        >
          <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
          {loading ? "Atualizando mercado" : "Atualizar fechamento"}
        </button>
      </header>

      <div className="rounded-2xl border border-[var(--color-warning)]/40 bg-[var(--color-surface)] p-4 text-sm text-[var(--color-muted)]">
        Este painel organiza dados públicos e a sua carteira. Ele não envia ordem para a corretora, não é recomendação
        personalizada e não garante lucro. Ações e FIIs podem cair. Se a prioridade agora é preservar capital, a base da
        carteira fica em renda fixa com liquidez.
      </div>

      <form onSubmit={saveForm} className="grid gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-4">
        <Field label="Meta de patrimônio">
          <TextInput inputMode="decimal" value={form.meta} onChange={(e) => setForm({ ...form, meta: e.target.value })} />
        </Field>
        <Field label="Disponível para investir" hint="Caixa livre, fora do que já está aplicado.">
          <TextInput inputMode="decimal" value={form.disponivel} onChange={(e) => setForm({ ...form, disponivel: e.target.value })} />
        </Field>
        <Field label="Aporte mensal previsto">
          <TextInput inputMode="decimal" value={form.aporteMensal} onChange={(e) => setForm({ ...form, aporteMensal: e.target.value })} />
        </Field>
        <Field label="Perfil">
          <SelectInput value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value as Perfil })}>
            <option value="conservador">Conservador — preservar</option>
            <option value="moderado">Moderado</option>
          </SelectInput>
        </Field>
        <div className="md:col-span-4">
          <button type="submit" className="rounded-xl bg-[var(--color-accent)] px-4 py-2.5 text-sm font-semibold text-white">
            Salvar plano
          </button>
        </div>
      </form>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Patrimônio considerado" value={patrimonio} icon={Landmark} subtitle="Carteira + caixa disponível" />
        <StatCard title="Falta para a meta" value={falta} icon={Target} />
        <article className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <p className="text-sm text-[var(--color-muted)]">Selic meta</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">{formatTaxa(mercado?.indicadores.selicMeta)}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">{mercado?.indicadores.selicData || "Banco Central"}</p>
        </article>
        <article className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <p className="text-sm text-[var(--color-muted)]">IPCA 12 meses</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">{formatTaxa(mercado?.indicadores.ipca12m)}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">{mercado?.indicadores.ipcaData || "Banco Central"}</p>
        </article>
      </section>

      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Caminho até a meta</h2>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              A conta usa a Selic atual como taxa de preservação. Rentabilidade maior exige aceitar oscilação e possível perda.
            </p>
          </div>
          <p className="text-sm font-medium">{progresso.toFixed(1).replace(".", ",")}% da meta</p>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--color-surface-elevated)]">
          <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${progresso}%` }} />
        </div>
        <p className="mt-3 text-sm text-[var(--color-muted)]">
          {meses === 0
            ? "A meta já foi alcançada com o patrimônio informado."
            : meses
              ? `No ritmo atual, com Selic de ${taxaRef.toFixed(2).replace(".", ",")}% ao ano e aporte de ${formatBRL(plan.aporteMensal)}, a meta sai em cerca de ${Math.floor(meses / 12)} anos e ${meses % 12} meses.`
              : "Informe a carteira, o caixa ou o aporte mensal para estimar o prazo."}
        </p>
        {mercado?.indicadores.cdiAnual ? (
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            CDI anualizado de referência: {mercado.indicadores.cdiAnual.toFixed(2).replace(".", ",")}% ({mercado.indicadores.cdiData}).
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="text-lg font-semibold">Adequação da carteira</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Perfil {plan.perfil}: renda fixa {target.rendaFixa}%, FIIs {target.fiis}%, ações {target.acoes}%.
          </p>
          <ul className="mt-5 space-y-4">
            {[
              { label: "Renda fixa", atual: alocacao.shares.rendaFixa, alvo: target.rendaFixa },
              { label: "Caixa disponível", atual: alocacao.shares.caixa, alvo: 0 },
              { label: "FIIs", atual: alocacao.shares.fiis, alvo: target.fiis },
              { label: "Ações, ETFs e BDRs", atual: alocacao.shares.acoes, alvo: target.acoes },
              { label: "Outros", atual: alocacao.shares.outros, alvo: 0 },
            ].map((item) => (
              <li key={item.label}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span>{item.label}</span>
                  <span className="font-medium">
                    {item.atual.toFixed(1)}%{item.label === "Caixa disponível" ? " ainda não aplicado" : ` · alvo ${item.alvo}%`}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-elevated)]">
                  <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${Math.min(100, item.atual)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-[var(--color-muted)]">
            Os ativos já cadastrados vêm da{" "}
            <Link href="/carteira" className="text-[var(--color-accent)]">
              Carteira
            </Link>
            . Incluir na carteira adiciona 1 unidade; ajuste quantidade e preço médio lá.
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="text-lg font-semibold">Relatório do dia</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            {mercado
              ? `Fechamento consultado em ${new Date(mercado.atualizadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.`
              : "Aguardando a primeira atualização."}
          </p>
          <ul className="mt-4 space-y-3">
            {alertas.map((alerta) => (
              <li key={alerta.id} className="rounded-xl bg-[var(--color-surface-elevated)] p-3">
                <p
                  className={`text-sm font-medium ${
                    alerta.nivel === "risco"
                      ? "text-[var(--color-danger)]"
                      : alerta.nivel === "atencao"
                        ? "text-[var(--color-warning)]"
                        : "text-[var(--color-foreground)]"
                  }`}
                >
                  {alerta.titulo}
                </p>
                <p className="mt-1 text-sm text-[var(--color-muted)]">{alerta.detalhe}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {aportes.length > 0 ? (
        <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="text-lg font-semibold">Uso do caixa disponível</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Distribuição para aproximar a carteira do perfil. Confira taxas, liquidez e imposto antes de aplicar.
          </p>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {aportes.map((item) => (
              <li key={item.classe} className="rounded-xl bg-[var(--color-surface-elevated)] p-4">
                <p className="text-sm text-[var(--color-muted)]">{item.classe}</p>
                <p className="mt-1 text-xl font-semibold">{formatBRL(item.valor)}</p>
                <p className="mt-2 text-xs text-[var(--color-muted)]">{item.motivo}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
      {mercado?.avisos.map((aviso) => (
        <p key={aviso} className="text-sm text-[var(--color-warning)]">
          {aviso}
        </p>
      ))}

      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Mercado do dia</h2>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {mercado
                ? `${mercado.acoes.length} ações e units · ${mercado.fiis.length} FIIs · ${mercado.tesouro.length} títulos do Tesouro`
                : "Carregando a lista completa."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["acoes", "fiis", "tesouro"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setTab(item);
                  setPage(1);
                }}
                className={`rounded-xl px-3 py-2 text-sm ${tab === item ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]" : "border border-[var(--color-border)]"}`}
              >
                {item === "acoes" ? "Ações" : item === "fiis" ? "FIIs" : "Renda fixa"}
              </button>
            ))}
          </div>
        </div>

        {tab !== "tesouro" ? (
          <>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <ResumoLista title="Mais negociados" items={maisNegociados} />
              <ResumoLista title="Maiores altas líquidas" items={maioresAltas} />
              <ResumoLista title="Maiores quedas líquidas" items={maioresQuedas} />
            </div>
            <p className="mt-3 text-xs text-[var(--color-muted)]">
              Essas listas mostram o pregão. Alta ou queda no dia, sozinha, não define compra nem venda.
            </p>
            <div className="mt-4 flex flex-col gap-3 md:flex-row">
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--color-muted)]" aria-hidden />
                <TextInput
                  className="pl-9"
                  placeholder="Buscar empresa, fundo ou código"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
                <input
                  type="checkbox"
                  checked={soLiquidos}
                  onChange={(e) => {
                    setSoLiquidos(e.target.checked);
                    setPage(1);
                  }}
                />
                Só com liquidez mínima
              </label>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-[var(--color-muted)]">
                    <th className="py-3 pr-3 font-medium">Código</th>
                    <th className="py-3 pr-3 font-medium">Nome</th>
                    <th className="py-3 pr-3 font-medium">Setor</th>
                    <th className="py-3 pr-3 text-right font-medium">Preço</th>
                    <th className="py-3 pr-3 text-right font-medium">Dia</th>
                    <th className="py-3 pr-3 text-right font-medium">Volume</th>
                    <th className="py-3 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={item.ticker} className="border-b border-[var(--color-border)] last:border-0">
                      <td className="py-3 pr-3 font-medium">{item.ticker}</td>
                      <td className="py-3 pr-3">{item.nome}</td>
                      <td className="py-3 pr-3 text-[var(--color-muted)]">{item.setor}</td>
                      <td className="py-3 pr-3 text-right">{formatBRL(item.preco)}</td>
                      <td className={`py-3 pr-3 text-right ${item.variacaoDia >= 0 ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}`}>
                        {formatPct(item.variacaoDia)}
                      </td>
                      <td className="py-3 pr-3 text-right">{formatVolume(item.volume)}</td>
                      <td className="py-3 text-right">
                        <button type="button" className="text-[var(--color-accent)]" onClick={() => addToWallet(item)}>
                          Incluir na carteira
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted)]">
                {lista.length} ativos · página {page} de {pages}
              </span>
              <div className="flex gap-2">
                <button type="button" className="rounded-lg border border-[var(--color-border)] px-3 py-1.5" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Anterior
                </button>
                <button type="button" className="rounded-lg border border-[var(--color-border)] px-3 py-1.5" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  Próxima
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-3 text-sm text-[var(--color-muted)]">
              Taxas do Tesouro Direto no dia-base {mercado?.tesouroData || "mais recente"}. Fonte: Tesouro Nacional.
              Prefixado é taxa nominal; IPCA+ é taxa real; Selic mostra o ágio sobre a Selic.
            </p>
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-[var(--color-muted)]">
                  <th className="py-3 pr-3 font-medium">Título</th>
                  <th className="py-3 pr-3 font-medium">Vencimento</th>
                  <th className="py-3 pr-3 text-right font-medium">Taxa compra</th>
                  <th className="py-3 pr-3 text-right font-medium">Taxa venda</th>
                  <th className="py-3 text-right font-medium">Preço compra</th>
                </tr>
              </thead>
              <tbody>
                {(mercado?.tesouro ?? []).map((item) => (
                  <tr key={`${item.titulo}-${item.vencimento}`} className="border-b border-[var(--color-border)] last:border-0">
                    <td className="py-3 pr-3 font-medium">{item.titulo}</td>
                    <td className="py-3 pr-3">{new Date(`${item.vencimento}T00:00:00`).toLocaleDateString("pt-BR")}</td>
                    <td className="py-3 pr-3 text-right">{item.taxaCompra.toFixed(2).replace(".", ",")}%</td>
                    <td className="py-3 pr-3 text-right">{item.taxaVenda.toFixed(2).replace(".", ",")}%</td>
                    <td className="py-3 text-right">{formatBRL(item.precoCompra)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ResumoLista({ title, items }: { title: string; items: AtivoMercado[] }) {
  return (
    <div className="rounded-xl bg-[var(--color-surface-elevated)] p-4">
      <p className="text-sm font-medium">{title}</p>
      <ul className="mt-3 space-y-2 text-sm">
        {items.map((item) => (
          <li key={item.ticker} className="flex items-center justify-between gap-3">
            <span>{item.ticker}</span>
            <span className={item.variacaoDia >= 0 ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}>{formatPct(item.variacaoDia)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
