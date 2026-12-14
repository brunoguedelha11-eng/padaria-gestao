import { centavos, Pagamento } from './financeiro'

type Dinheiro = number | string
type Venda = { total: Dinheiro; pix: Dinheiro; debito: Dinheiro; credito: Dinheiro; saidas?: Dinheiro }
export type CompraFinanceira = {
  pago: boolean
  data_vencimento?: string | null
  forma_pagamento: string
  pagamentos?: Pagamento[] | null
  itens_compra?: { total: Dinheiro }[] | null
}
type Despesa = { valor: Dinheiro; pagamentos?: Pagamento[] | null; categoria?: string | null; descricao?: string | null }

const soma = (valores: Dinheiro[]) => valores.reduce<number>((total, valor) => total + centavos(valor), 0) / 100

export function parcelasEmAberto(compra: CompraFinanceira) {
  if (compra.pagamentos?.length) return compra.pagamentos.flatMap((p, indice) =>
    p.pago ? [] : [{ indice, valor: Number(p.valor), forma: p.forma, vencimento: p.vencimento || null }])
  return compra.pago ? [] : [{
    indice: null, valor: soma((compra.itens_compra || []).map(i => i.total)),
    forma: compra.forma_pagamento, vencimento: compra.data_vencimento || null,
  }]
}

// The input collections are scoped to the month of the original transaction.
// The current payment status of each purchase determines its paid and pending portions.
export function calcularBalancoMensal(vendas: Venda[], compras: CompraFinanceira[], fixos: Despesa[], variaveis: Despesa[], pessoais: Despesa[]) {
  const totalVendas = soma(vendas.map(v => v.total))
  const vendasEletronicas = soma(vendas.flatMap(v => [v.pix, v.debito, v.credito]))
  // Use the stored total, including the historical sales rule before August 2026.
  const dinheiro = soma([totalVendas, -vendasEletronicas])
  const saidasControle = soma(vendas.map(v => v.saidas || 0))
  const totalCompras = soma(compras.flatMap(c => (c.itens_compra || []).map(i => i.total)))
  const contasAPagar = soma(compras.flatMap(c => parcelasEmAberto(c).map(p => p.valor)))
  const comprasPagas = soma([totalCompras, -contasAPagar])
  const custosFixos = soma(fixos.map(c => c.valor))
  const custosVariaveis = soma(variaveis.map(c => c.valor))
  const gastosPessoais = soma(pessoais.map(c => c.valor))
  const despesas = [...fixos, ...variaveis, ...pessoais]
  const taxasRegistradas = soma([...fixos, ...variaveis].filter(c =>
    /taxas?\s.*(cart[aã]o|pag\s*seguro|maquininha|operadora)|taxas? de cart[aã]o/i.test(`${c.categoria || ''} ${c.descricao || ''}`)
  ).map(c => c.valor))

  const pagos = [
    ...compras.flatMap(c => c.pagamentos?.length
      ? c.pagamentos.filter(p => p.pago)
      : c.pago ? [{ forma: c.forma_pagamento, valor: soma((c.itens_compra || []).map(i => i.total)) }] : []),
    ...despesas.flatMap(c => (c.pagamentos || []).filter(p => p.pago)),
  ]
  const especiePago = soma(pagos.filter(p => ['especie', 'dinheiro'].includes(p.forma)).map(p => p.valor))
  const eletronicoPago = soma(pagos.filter(p => ['pix', 'debito', 'credito', 'boleto', 'transferencia'].includes(p.forma)).map(p => p.valor))
  const totalDesembolsado = soma([comprasPagas, custosFixos, custosVariaveis, gastosPessoais])
  const semMeioIdentificado = soma([totalDesembolsado, -especiePago, -eletronicoPago])
  const saldo = soma([totalVendas, -totalDesembolsado])
  const operacional = soma([totalVendas, -totalCompras, -custosFixos, -custosVariaveis])
  return {
    totalVendas, totalCompras, contasAPagar, comprasPagas, custosFixos, custosVariaveis, gastosPessoais,
    taxasRegistradas, saidasControle, saldo, operacional,
    saldoAposContas: soma([saldo, -contasAPagar]),
    saldoEspecie: soma([dinheiro, -especiePago]), saldoEletronico: soma([vendasEletronicas, -eletronicoPago]),
    semMeioIdentificado, vendasEletronicas,
  }
}

export type BalancoMensal = ReturnType<typeof calcularBalancoMensal>
