'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { addDays, format } from 'date-fns'
import { calcularBalancoMensal } from '@/lib/balancoMensal'
import { hojeISO, periodoMensal } from '@/lib/financeiro'
import { ptBR } from 'date-fns/locale'
import { TrendingUp, Package, Recycle, BarChart3, ChefHat, AlertTriangle, MessageCircle, Copy, Check } from 'lucide-react'
import Link from 'next/link'

export default function DashboardPage() {
  const supabase = createClient()
  const hoje = hojeISO()
  const dataLocal = new Date(hoje + 'T12:00:00')
  const { inicio: inicioMes, fim: fimMes, referencia: mesAtual } = periodoMensal(dataLocal)
  const [vendaHoje, setVendaHoje] = useState(0)
  const [vendasMes, setVendasMes] = useState(0)
  const [metaVendas, setMetaVendas] = useState(0)
  const [balanco, setBalanco] = useState(() => calcularBalancoMensal([], [], [], [], []))
  const [producaoHoje, setProducaoHoje] = useState<{ produto: string; produzido: number; descartado: number }[]>([])

  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [pendencias, setPendencias] = useState({ caixaFechado: false, compras: 0, encomendas: 0, estoque: 0 })

  useEffect(() => { fetchData() }, [])

  async function fetchData() {
    const ate = format(addDays(dataLocal, 7), 'yyyy-MM-dd')
    const [
      { data: vendasHojeData },
      { data: vendasMesData, error: erroVendas },
      { data: metaData },
      { data: comprasData, error: erroCompras },
      { data: producaoData },
      { data: custosFixosData, error: erroFixos },
      { data: custosVarData, error: erroVariaveis },
      { data: pessoaisData, error: erroPessoais },
      { count: caixaFechado },
      { count: comprasAVencer },
      { count: encomendas },
      { data: estoque },
    ] = await Promise.all([
      supabase.from('vendas').select('total').eq('data', hoje),
      supabase.from('vendas').select('total,pix,debito,credito,saidas').gte('data', inicioMes).lte('data', fimMes),
      supabase.from('metas').select('meta_vendas').eq('mes_referencia', mesAtual).single(),
      supabase.from('compras').select('pago,forma_pagamento,pagamentos,data_vencimento,itens_compra(total)').gte('data', inicioMes).lte('data', fimMes),
      supabase.from('producao').select('produto, produzido, descartado').eq('data', hoje),
      supabase.from('custos_fixos').select('valor,pagamentos,categoria,descricao').eq('mes_referencia', mesAtual),
      supabase.from('custos_variaveis').select('valor,pagamentos,categoria,descricao').gte('data', inicioMes).lte('data', fimMes),
      supabase.from('gastos_pessoais').select('valor,pagamentos').gte('data', inicioMes).lte('data', fimMes),
      supabase.from('caixa_diario').select('id', { count: 'exact', head: true }).eq('data', hoje),
      supabase.from('compras').select('id', { count: 'exact', head: true }).eq('pago', false).gte('data', inicioMes).lte('data', fimMes).lte('data_vencimento', ate),
      supabase.from('encomendas').select('id', { count: 'exact', head: true }).eq('status', 'pendente').lte('data_entrega', ate),
      supabase.from('estoque_ingredientes').select('quantidade_atual, quantidade_minima'),
    ])

    if (erroVendas || erroCompras || erroFixos || erroVariaveis || erroPessoais) setErro('Os totais do mês não puderam ser atualizados.')
    setPendencias({
      caixaFechado: Boolean(caixaFechado), compras: comprasAVencer || 0, encomendas: encomendas || 0,
      estoque: (estoque || []).filter(i => Number(i.quantidade_atual) < Number(i.quantidade_minima)).length,
    })
    setVendaHoje(vendasHojeData?.reduce((s, v) => s + v.total, 0) || 0)
    setVendasMes(vendasMesData?.reduce((s, v) => s + v.total, 0) || 0)
    setMetaVendas(metaData?.meta_vendas || 0)
    setBalanco(calcularBalancoMensal(vendasMesData || [], comprasData || [], custosFixosData || [], custosVarData || [], pessoaisData || []))
    setProducaoHoje(producaoData || [])
    setLoading(false)
  }

  const [copiado, setCopiado] = useState(false)

  function gerarResumoWhatsApp() {
    const diaNomeFull = format(dataLocal, "EEEE, dd/MM/yyyy", { locale: ptBR })
    const linhasProd = producaoHoje.map(p => {
      const taxa = p.produzido > 0 ? ((p.descartado / p.produzido) * 100).toFixed(1) : '0'
      return `  • ${p.produto}: ${p.produzido} produzidos, ${p.descartado} descartados (${taxa}%)`
    }).join('\n')

    const texto = `📊 *Resumo do dia — ${diaNomeFull}*

💰 *Vendas hoje:* ${fmt(vendaHoje)}
📈 *Vendas no mês:* ${fmt(vendasMes)}${metaVendas > 0 ? ` (${((vendasMes / metaVendas) * 100).toFixed(0)}% da meta)` : ''}
🛒 *Compras registradas no mês:* ${fmt(comprasMes)}
📉 *Custos no mês:* ${fmt(custosMes)}
👤 *Gastos pessoais:* ${fmt(balanco.gastosPessoais)}
💳 *Contas a pagar das compras do mês:* ${fmt(balanco.contasAPagar)}
✅ *Saldo financeiro do mês:* ${fmt(balanco.saldo)}
📊 *Resultado operacional estimado:* ${fmt(lucroEstimado)}

🍞 *Produção de hoje:*
${linhasProd || '  Nenhuma produção lançada'}

_Gerado pela Gestão Padaria_`

    navigator.clipboard.writeText(texto)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 3000)
  }

  const progressoMeta = metaVendas > 0 ? Math.min((vendasMes / metaVendas) * 100, 100) : 0
  const comprasMes = balanco.totalCompras
  const custosMes = balanco.custosFixos + balanco.custosVariaveis
  const lucroEstimado = balanco.operacional
  const fmt = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
  const diaNome = format(dataLocal, "EEEE, dd 'de' MMMM", { locale: ptBR })

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-gray-400 text-sm">Carregando...</div>
    </div>
  )

  if (erro) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{erro}</p>

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <ChefHat className="w-6 h-6 text-amber-700" />
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Bom dia!</h1>
          <p className="text-gray-400 text-sm capitalize">{diaNome}</p>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Acompanhar nesta semana">
        {[
          { href: '/caixa', texto: pendencias.caixaFechado ? 'Caixa fechado' : 'Fechar caixa de hoje' },
          { href: '/compras', texto: `${pendencias.compras} compras com vencimento até ${format(addDays(dataLocal, 7), 'dd/MM')}` },
          { href: '/encomendas', texto: `${pendencias.encomendas} encomendas até ${format(addDays(dataLocal, 7), 'dd/MM')}` },
          { href: '/estoque', texto: `${pendencias.estoque} ingredientes abaixo do mínimo` },
        ].map(item => <Link key={item.href} href={item.href} className="rounded-lg border bg-white p-3 text-sm font-medium text-amber-900 hover:border-amber-600">{item.texto}</Link>)}
      </section>

      {/* Vendas de hoje */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border col-span-2 md:col-span-1">
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Vendas de hoje</p>
          <p className="text-3xl font-bold text-green-600 mt-2">{fmt(vendaHoje)}</p>
          {vendaHoje === 0 && (
            <p className="text-xs text-gray-400 mt-1">Nenhuma venda lançada ainda</p>
          )}
          <Link href="/vendas" className="text-xs text-amber-700 hover:underline mt-2 inline-block">
            Lançar venda →
          </Link>
        </div>

        <div className="bg-white rounded-xl p-5 shadow-sm border col-span-2 md:col-span-1">
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Saldo financeiro do mês</p>
          <p className={`text-3xl font-bold mt-2 ${balanco.saldo >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {fmt(balanco.saldo)}
          </p>
          <p className="text-xs text-gray-400 mt-1">Vendas − compras pagas − custos − gastos pessoais · {format(dataLocal, 'MM/yyyy')}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Resultado operacional estimado', balanco.operacional],
          ['Contas a pagar das compras do mês', balanco.contasAPagar],
          ['Gastos pessoais', balanco.gastosPessoais],
          ['Saldo após contas do mês', balanco.saldoAposContas],
        ].map(([texto, valor]) => <Link key={texto} href="/balanco" className="rounded-xl border bg-white p-3">
          <p className="text-xs text-gray-600">{texto}</p><p className="mt-1 text-lg font-semibold">{fmt(Number(valor))}</p>
        </Link>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/balanco" className="rounded-xl border bg-white p-4"><p className="text-sm text-gray-600">Espécie estimada</p><p className="text-xl font-bold">{fmt(balanco.saldoEspecie)}</p></Link>
        <Link href="/balanco" className="rounded-xl border bg-white p-4"><p className="text-sm text-gray-600">Conta estimada (antes de ajustes)</p><p className="text-xl font-bold">{fmt(balanco.saldoEletronico)}</p></Link>
        <p className="text-xs text-gray-600 sm:col-span-2">Estimativas do movimento do mês, antes do saldo inicial, recebimentos pendentes e taxas ainda não lançadas. {balanco.semMeioIdentificado !== 0 && `Pagamentos sem meio identificado: ${fmt(balanco.semMeioIdentificado)}. `} <Link href="/balanco" className="underline">Conferir com os saldos reais</Link>.</p>
      </div>
      {/* Meta do mês */}
      {metaVendas > 0 && (
        <div className="bg-white rounded-xl p-5 shadow-sm border">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-700" />
              <span className="font-medium text-gray-800 text-sm">Meta de vendas do mês</span>
            </div>
            <span className="text-sm text-gray-500">{fmt(vendasMes)} / {fmt(metaVendas)}</span>
          </div>
          <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: `${progressoMeta}%` }} />
          </div>
          <div className="flex justify-between mt-2">
            <span className="text-xs text-gray-400">{progressoMeta.toFixed(1)}% da meta</span>
            {progressoMeta < 80 && metaVendas > 0 && (
              <span className="text-xs text-orange-500 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Falta {fmt(metaVendas - vendasMes)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Cards resumo do mês */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="bg-white rounded-xl p-4 shadow-sm border">
          <div className="flex items-center gap-2 mb-2">
            <Package className="w-4 h-4 text-orange-500" />
            <p className="text-xs text-gray-500 font-medium">Compras registradas no mês</p>
          </div>
          <p className="text-xl font-bold text-orange-600">{fmt(comprasMes)}</p>
          <Link href="/compras" className="text-xs text-amber-700 hover:underline mt-1 inline-block">Ver compras →</Link>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 className="w-4 h-4 text-red-500" />
            <p className="text-xs text-gray-500 font-medium">Custos no mês</p>
          </div>
          <p className="text-xl font-bold text-red-600">{fmt(custosMes)}</p>
          <Link href="/balanco" className="text-xs text-amber-700 hover:underline mt-1 inline-block">Ver balanço →</Link>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-green-500" />
            <p className="text-xs text-gray-500 font-medium">Receita no mês</p>
          </div>
          <p className="text-xl font-bold text-green-600">{fmt(vendasMes)}</p>
          <Link href="/vendas" className="text-xs text-amber-700 hover:underline mt-1 inline-block">Ver vendas →</Link>
        </div>
      </div>

      {/* Botão WhatsApp */}
      <button onClick={gerarResumoWhatsApp}
        className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-medium transition-all border ${
          copiado ? 'bg-green-50 border-green-300 text-green-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-green-50 hover:border-green-300 hover:text-green-700'
        }`}>
        {copiado ? <><Check className="w-4 h-4" /> Copiado! Cole no WhatsApp</> : <><MessageCircle className="w-4 h-4 text-green-600" /> Copiar resumo do dia para WhatsApp</>}
      </button>

      {/* Produção de hoje */}
      <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
        <div className="p-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Recycle className="w-4 h-4 text-amber-700" />
            <h2 className="font-semibold text-gray-800 text-sm">Produção de hoje</h2>
          </div>
          <Link href="/producao" className="text-xs text-amber-700 hover:underline">Ver tudo →</Link>
        </div>
        {producaoHoje.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-gray-400 text-sm">Nenhuma produção lançada hoje</p>
            <Link href="/producao" className="text-amber-700 text-sm hover:underline mt-1 inline-block">
              Lançar produção →
            </Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                {['Produto', 'Produzido', 'Descartado', 'Taxa'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-medium text-gray-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {producaoHoje.map((p, i) => {
                const taxa = p.produzido > 0 ? (p.descartado / p.produzido) * 100 : 0
                return (
                  <tr key={i} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium">{p.produto}</td>
                    <td className="px-4 py-3">{p.produzido} un</td>
                    <td className="px-4 py-3">{p.descartado} un</td>
                    <td className={`px-4 py-3 font-semibold ${taxa > 10 ? 'text-red-600' : 'text-green-600'}`}>
                      {taxa.toFixed(1)}%
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
