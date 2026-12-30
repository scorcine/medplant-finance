import { DATA_EVENT } from "@/lib/records";
import type { Position } from "@/lib/types";

export const PLAN_KEY = "medplant-plano-investimento";

export type Perfil = "conservador" | "moderado";

export type PlanoInvestimento = {
  meta: number;
  disponivel: number;
  aporteMensal: number;
  perfil: Perfil;
};

export type AtivoMercado = {
  ticker: string;
  nome: string;
  tipo: "acao" | "fii";
  preco: number;
  variacaoDia: number;
  volume: number;
  setor: string;
  liquidezBaixa: boolean;
};

export type TituloTesouro = {
  codigo: string;
  titulo: string;
  vencimento: string;
  taxaCompra: number;
  taxaVenda: number;
  precoCompra: number;
  precoVenda: number;
};

export type Indicadores = {
  selicMeta: number | null;
  selicData: string;
  cdiAnual: number | null;
  cdiData: string;
  ipca12m: number | null;
  ipcaData: string;
};

export type MercadoSnapshot = {
  atualizadoEm: string;
  acoes: AtivoMercado[];
  fiis: AtivoMercado[];
  tesouro: TituloTesouro[];
  tesouroData: string;
  indicadores: Indicadores;
  avisos: string[];
};

export type AlertaCarteira = {
  id: string;
  nivel: "info" | "atencao" | "risco";
  titulo: string;
  detalhe: string;
};

export const DEFAULT_PLAN: PlanoInvestimento = {
  meta: 500000,
  disponivel: 0,
  aporteMensal: 0,
  perfil: "conservador",
};

export const TARGETS: Record<Perfil, { rendaFixa: number; fiis: number; acoes: number }> = {
  conservador: { rendaFixa: 80, fiis: 10, acoes: 10 },
  moderado: { rendaFixa: 50, fiis: 20, acoes: 30 },
};

export const LIMITE_ATIVO: Record<Perfil, number> = {
  conservador: 8,
  moderado: 12,
};

export function loadPlan(): PlanoInvestimento {
  if (typeof window === "undefined") return DEFAULT_PLAN;
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return DEFAULT_PLAN;
    const parsed = JSON.parse(raw) as Partial<PlanoInvestimento>;
    return {
      meta: Number(parsed.meta) > 0 ? Number(parsed.meta) : DEFAULT_PLAN.meta,
      disponivel: Number(parsed.disponivel) >= 0 ? Number(parsed.disponivel) : 0,
      aporteMensal: Number(parsed.aporteMensal) >= 0 ? Number(parsed.aporteMensal) : 0,
      perfil: parsed.perfil === "moderado" ? "moderado" : "conservador",
    };
  } catch {
    return DEFAULT_PLAN;
  }
}

export function savePlan(plan: PlanoInvestimento) {
  localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  window.dispatchEvent(new Event(DATA_EVENT));
}

export function bucketOf(classe: string): "rendaFixa" | "fiis" | "acoes" | "outros" {
  if (classe === "Renda fixa" || classe === "Previdência") return "rendaFixa";
  if (classe === "FIIs") return "fiis";
  if (classe === "Ações" || classe === "ETFs" || classe === "BDRs") return "acoes";
  return "outros";
}

export function patrimonioAtual(positions: Position[], disponivel: number) {
  return positions.reduce((sum, item) => sum + item.atual, 0) + disponivel;
}

export function alocacaoAtual(positions: Position[], disponivel: number) {
  const invested = positions.reduce((sum, item) => sum + item.atual, 0);
  const total = invested + disponivel;
  const buckets = { rendaFixa: 0, fiis: 0, acoes: 0, outros: 0, caixa: disponivel };
  for (const item of positions) buckets[bucketOf(item.classe)] += item.atual;
  const share = (value: number) => (total > 0 ? (value / total) * 100 : 0);
  return {
    total,
    invested,
    buckets,
    shares: {
      rendaFixa: share(buckets.rendaFixa),
      fiis: share(buckets.fiis),
      acoes: share(buckets.acoes),
      outros: share(buckets.outros),
      caixa: share(buckets.caixa),
      preservacao: share(buckets.rendaFixa + buckets.caixa),
    },
  };
}

export function mesesParaMeta(atual: number, meta: number, aporteMensal: number, taxaAnual: number) {
  if (atual >= meta) return 0;
  if (atual <= 0 && aporteMensal <= 0) return null;
  const monthly = Math.pow(1 + taxaAnual / 100, 1 / 12) - 1;
  let value = atual;
  for (let month = 1; month <= 600; month += 1) {
    value = value * (1 + monthly) + aporteMensal;
    if (value >= meta) return month;
  }
  return null;
}

export function analisarCarteira(
  positions: Position[],
  plan: PlanoInvestimento,
  mercado: MercadoSnapshot | null,
): AlertaCarteira[] {
  const alerts: AlertaCarteira[] = [];
  const { total, shares, buckets } = alocacaoAtual(positions, plan.disponivel);
  const target = TARGETS[plan.perfil];
  const limite = LIMITE_ATIVO[plan.perfil];

  if (positions.length === 0 && plan.disponivel <= 0) {
    alerts.push({
      id: "vazio",
      nivel: "info",
      titulo: "Cadastre a carteira e o valor disponível",
      detalhe: "Com o que você já tem e o caixa livre, o painel compara a alocação com o perfil escolhido.",
    });
    return alerts;
  }

  if (shares.preservacao + 5 < target.rendaFixa) {
    const falta = Math.max(0, (target.rendaFixa / 100) * total - buckets.rendaFixa - buckets.caixa);
    alerts.push({
      id: "rf-baixa",
      nivel: plan.perfil === "conservador" ? "risco" : "atencao",
      titulo: "Reserva e renda fixa abaixo do perfil",
      detalhe: `Renda fixa e caixa somam ${shares.preservacao.toFixed(1)}% e o perfil pede cerca de ${target.rendaFixa}%. Faltam cerca de ${falta.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} para chegar nessa faixa. Tesouro Selic é a referência de preservação com liquidez.`,
    });
  }

  if (shares.acoes > target.acoes + 5) {
    alerts.push({
      id: "acoes-alta",
      nivel: "atencao",
      titulo: "Ações acima do perfil",
      detalhe: `Ações, ETFs e BDRs somam ${shares.acoes.toFixed(1)}%, acima da faixa de ${target.acoes}%. Isso aumenta a chance de perda no curto prazo.`,
    });
  }

  if (shares.fiis > target.fiis + 5) {
    alerts.push({
      id: "fiis-alta",
      nivel: "atencao",
      titulo: "FIIs acima do perfil",
      detalhe: `Os fundos imobiliários estão em ${shares.fiis.toFixed(1)}%, acima da faixa de ${target.fiis}%.`,
    });
  }

  if (shares.outros > 5) {
    alerts.push({
      id: "outros",
      nivel: "risco",
      titulo: "Há ativos de risco elevado",
      detalhe: `Exterior, cripto e outros somam ${shares.outros.toFixed(1)}% do patrimônio. Esses ativos podem cair com força e atrasar a meta.`,
    });
  }

  if (plan.disponivel > 0) {
    alerts.push({
      id: "caixa",
      nivel: "info",
      titulo: "Há caixa para adequar a carteira",
      detalhe: `Você informou ${plan.disponivel.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} disponíveis. No perfil ${plan.perfil}, o primeiro uso desse valor é completar a reserva e a renda fixa até a faixa-alvo.`,
    });
  }

  for (const item of positions) {
    const share = total > 0 ? (item.atual / total) * 100 : 0;
    if (share > limite) {
      alerts.push({
        id: `conc-${item.id}`,
        nivel: "risco",
        titulo: `${item.nome} está concentrado`,
        detalhe: `Esse ativo representa ${share.toFixed(1)}% do patrimônio. No perfil ${plan.perfil}, o teto de atenção é ${limite}% por ativo.`,
      });
    }
    if (item.aplicado > 0 && item.atual < item.aplicado * 0.85) {
      const queda = ((item.atual / item.aplicado) - 1) * 100;
      alerts.push({
        id: `queda-${item.id}`,
        nivel: "atencao",
        titulo: `${item.nome} caiu mais de 15% sobre o preço médio`,
        detalhe: `O resultado está em ${queda.toFixed(1)}%. Isso pede revisão do motivo da posição. Não é uma ordem automática de venda.`,
      });
    }
    if ((item.variacaoDia ?? 0) <= -5) {
      alerts.push({
        id: `dia-${item.id}`,
        nivel: "atencao",
        titulo: `${item.nome} caiu ${(item.variacaoDia ?? 0).toFixed(2).replace(".", ",")}% no pregão`,
        detalhe: "Movimento forte no dia. Confira o fato relevante antes de qualquer decisão.",
      });
    }
  }

  if (mercado?.tesouro.some((titulo) => titulo.codigo === "selic")) {
    alerts.push({
      id: "selic-ref",
      nivel: "info",
      titulo: "Referência de preservação do dia",
      detalhe: "O Tesouro Selic acompanha a taxa básica e tem liquidez. Ele não impede oscilação de marcação em outros títulos, mas é a base mais estável da renda fixa pública.",
    });
  }

  return alerts;
}

export function sugestaoAporte(positions: Position[], plan: PlanoInvestimento) {
  const { total, buckets } = alocacaoAtual(positions, plan.disponivel);
  const target = TARGETS[plan.perfil];
  if (plan.disponivel <= 0 || total <= 0) return [];

  const faltaRf = Math.max(0, (target.rendaFixa / 100) * total - buckets.rendaFixa);
  const paraRf = Math.min(plan.disponivel, faltaRf);
  let restante = plan.disponivel - paraRf;
  const itens: Array<{ classe: string; valor: number; motivo: string }> = [];

  if (paraRf > 1) {
    itens.push({
      classe: "Renda fixa",
      valor: paraRf,
      motivo: `Primeiro complete a faixa de ${target.rendaFixa}% em reserva e renda fixa.`,
    });
  }

  const gaps = [
    { classe: "FIIs", falta: Math.max(0, (target.fiis / 100) * total - buckets.fiis), alvo: target.fiis },
    { classe: "Ações", falta: Math.max(0, (target.acoes / 100) * total - buckets.acoes), alvo: target.acoes },
  ].filter((item) => item.falta > 1);
  const soma = gaps.reduce((sum, item) => sum + item.falta, 0);

  if (restante > 1 && soma > 0) {
    gaps.forEach((item, index) => {
      const valor = index === gaps.length - 1 ? restante : Math.min(restante, (item.falta / soma) * restante);
      restante -= valor;
      if (valor > 1) {
        itens.push({
          classe: item.classe,
          valor,
          motivo: `Depois da reserva, aproxime ${item.classe} da faixa de ${item.alvo}%.`,
        });
      }
    });
  } else if (restante > 1) {
    itens.push({
      classe: "Renda fixa",
      valor: (itens.find((item) => item.classe === "Renda fixa")?.valor ?? 0) + restante,
      motivo: "A carteira já está perto da faixa-alvo. O caixa restante permanece na reserva.",
    });
    const unique = new Map<string, { classe: string; valor: number; motivo: string }>();
    for (const item of itens) unique.set(item.classe, item);
    return [...unique.values()];
  }

  if (itens.length === 0) {
    return [{ classe: "Renda fixa", valor: plan.disponivel, motivo: "A carteira já está perto da faixa-alvo. O caixa permanece na reserva." }];
  }
  return itens;
}
