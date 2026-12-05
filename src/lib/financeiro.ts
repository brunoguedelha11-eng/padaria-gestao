import { endOfMonth, format, startOfMonth } from 'date-fns'

export const formas = {
  especie: 'Espécie', pix: 'Pix', debito: 'Débito', credito: 'Crédito',
  boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outra forma',
}

export interface Pagamento {
  forma: keyof typeof formas
  valor: number
  origem: string
  pago: boolean
  vencimento?: string
  data_pagamento?: string
}

export type LinhaPagamento = Omit<Pagamento, 'valor' | 'forma'> & { valor: string; forma: Pagamento['forma'] | '' }

export const novaLinha = (): LinhaPagamento => ({ forma: '', valor: '', origem: '', pago: true })
export const centavos = (value: number | string) => Math.round((Number(value) + Number.EPSILON) * 100)
export const moeda = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const dataBR = (date?: string | null) => date ? format(new Date(date + 'T12:00:00'), 'dd/MM/yyyy') : 'Data não informada'
export const hojeISO = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(new Date())

export function periodoMensal(mes: Date) {
  return { inicio: format(startOfMonth(mes), 'yyyy-MM-dd'), fim: format(endOfMonth(mes), 'yyyy-MM-dd'), referencia: format(mes, 'yyyy-MM') }
}

export function pagamentosDoFormulario(linhas: LinhaPagamento[], total: number, data: string): Pagamento[] | null {
  if (linhas.some(linha => !linha.forma)) return null
  const pagamentos = linhas.map(linha => ({
    ...linha,
    forma: linha.forma as Pagamento['forma'],
    origem: linha.origem.trim(),
    valor: linhas.length === 1 ? total : centavos(linha.valor) / 100,
    vencimento: linha.pago ? undefined : linha.vencimento,
    data_pagamento: linha.pago ? linha.data_pagamento || data : undefined,
  }))
  if (pagamentos.some(p => !Number.isFinite(p.valor) || p.valor <= 0 || (!p.pago && (!p.vencimento || p.vencimento < data)) || (p.forma === 'outro' && !p.origem))) return null
  return pagamentos.reduce((s, p) => s + centavos(p.valor), 0) === centavos(total) ? pagamentos : null
}

export function resumoPagamentos(pagamentos?: Pagamento[] | null) {
  return pagamentos?.map(p => {
    const situacao = p.pago ? `pago em ${dataBR(p.data_pagamento)}` : `vence em ${dataBR(p.vencimento)}`
    return `${formas[p.forma]} ${moeda(Number(p.valor))}${p.origem ? ` (${p.origem})` : ''} · ${situacao}`
  }).join(' | ') || 'Pagamento não detalhado'
}
