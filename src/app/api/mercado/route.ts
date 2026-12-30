import type { AtivoMercado, Indicadores, MercadoSnapshot, TituloTesouro } from "@/lib/investimentos";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type BrapiItem = {
  stock?: string;
  name?: string;
  close?: number;
  change?: number;
  volume?: number;
  sector?: string | null;
  subsector?: string | null;
  type?: string;
  subType?: string;
};

type TesouroItem = {
  codigo?: string;
  titulo?: string;
  vencimento?: string;
  taxa_compra_pct?: number;
  taxa_venda_pct?: number;
  pu_compra_rs?: number;
  pu_venda_rs?: number;
};

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      next: { revalidate: 1800 },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function toAtivo(item: BrapiItem, tipo: "acao" | "fii"): AtivoMercado | null {
  const ticker = item.stock?.trim().toUpperCase();
  if (!ticker || !item.close || item.close <= 0) return null;
  const volume = item.volume ?? 0;
  return {
    ticker,
    nome: item.name?.trim() || ticker,
    tipo,
    preco: item.close,
    variacaoDia: item.change ?? 0,
    volume,
    setor: item.subsector || item.sector || "—",
    liquidezBaixa: volume < (tipo === "fii" ? 200_000 : 500_000),
  };
}

async function loadBcb(series: number) {
  const data = await fetchJson<Array<{ data: string; valor: string }>>(
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados/ultimos/1?formato=json`,
  );
  const last = data?.[0];
  if (!last) return { valor: null, data: "" };
  const valor = Number(last.valor.replace(",", "."));
  return { valor: Number.isFinite(valor) ? valor : null, data: last.data };
}

export async function GET() {
  const avisos: string[] = [];
  const [acoesRaw, fiisRaw, tesouroRaw, selic, cdi, ipca] = await Promise.all([
    fetchJson<{ stocks?: BrapiItem[] }>("https://brapi.dev/api/quote/list?type=stock&limit=2000"),
    fetchJson<{ stocks?: BrapiItem[] }>("https://brapi.dev/api/quote/list?type=fund&subType=fii&limit=2000"),
    fetchJson<{ dia_base?: string; taxas?: TesouroItem[] }>("https://dadosb3.com/tesouro/taxas"),
    loadBcb(432),
    loadBcb(4392),
    loadBcb(13522),
  ]);

  const acoes = (acoesRaw?.stocks ?? [])
    .map((item) => toAtivo(item, "acao"))
    .filter((item): item is AtivoMercado => Boolean(item))
    .sort((a, b) => b.volume - a.volume);
  const fiis = (fiisRaw?.stocks ?? [])
    .map((item) => toAtivo(item, "fii"))
    .filter((item): item is AtivoMercado => Boolean(item))
    .sort((a, b) => b.volume - a.volume);
  const tesouro: TituloTesouro[] = (tesouroRaw?.taxas ?? [])
    .filter((item) => item.titulo && item.vencimento)
    .map((item) => ({
      codigo: item.codigo ?? "",
      titulo: item.titulo ?? "",
      vencimento: item.vencimento ?? "",
      taxaCompra: item.taxa_compra_pct ?? 0,
      taxaVenda: item.taxa_venda_pct ?? 0,
      precoCompra: item.pu_compra_rs ?? 0,
      precoVenda: item.pu_venda_rs ?? 0,
    }));

  if (acoes.length === 0) avisos.push("Não foi possível listar as ações da B3 agora.");
  if (fiis.length === 0) avisos.push("Não foi possível listar os fundos imobiliários agora.");
  if (tesouro.length === 0) avisos.push("Não foi possível ler as taxas do Tesouro Direto agora.");

  const indicadores: Indicadores = {
    selicMeta: selic.valor,
    selicData: selic.data,
    cdiAnual: cdi.valor,
    cdiData: cdi.data,
    ipca12m: ipca.valor,
    ipcaData: ipca.data,
  };

  const snapshot: MercadoSnapshot = {
    atualizadoEm: new Date().toISOString(),
    acoes,
    fiis,
    tesouro,
    tesouroData: tesouroRaw?.dia_base ?? "",
    indicadores,
    avisos,
  };

  return Response.json(snapshot);
}
