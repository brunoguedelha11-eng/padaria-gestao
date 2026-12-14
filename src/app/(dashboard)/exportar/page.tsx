'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { format } from 'date-fns'
import { calcularBalancoMensal } from '@/lib/balancoMensal'
import { periodoMensal, resumoPagamentos } from '@/lib/financeiro'
import { ptBR } from 'date-fns/locale'
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react'
import MonthNav from '@/components/MonthNav'
import { exportToExcel } from '@/lib/exportExcel'
import { exportToPdf, ChartData } from '@/lib/exportPdf'

const fmtMoeda = (v: number) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
const fmtData = (d: string) => d ? format(new Date(d + 'T12:00:00'), 'dd/MM/yyyy') : '-'

export default function ExportarPage() {
  const supabase = createClient()
  const [mes, setMes] = useState(new Date())
  const [loading, setLoading] = useState<'excel' | 'pdf' | null>(null)

  async function fetchTudo() {
    const { inicio, fim, referencia: mesRef } = periodoMensal(mes)

    const [
      { data: vendas },
      { data: compras },
      { data: custosFixos },
      { data: custosVar },
      { data: gastosPessoais },
      { data: producao },
    ] = await Promise.all([
      supabase.from('vendas').select('*').gte('data', inicio).lte('data', fim).order('data'),
      supabase.from('compras').select('*, itens_compra(*)').gte('data', inicio).lte('data', fim).order('data'),
      supabase.from('custos_fixos').select('*').eq('mes_referencia', mesRef),
      supabase.from('custos_variaveis').select('*').gte('data', inicio).lte('data', fim).order('data'),
      supabase.from('gastos_pessoais').select('*').gte('data', inicio).lte('data', fim).order('data'),
      supabase.from('producao').select('*').gte('data', inicio).lte('data', fim).order('data'),
    ])

    return { vendas, compras, custosFixos, custosVar, gastosPessoais, producao }
  }

  async function handleExcel() {
    setLoading('excel')
    const { vendas, compras, custosFixos, custosVar, gastosPessoais, producao } = await fetchTudo()
    const periodo = format(mes, 'MMMM-yyyy')

    const resumo = calcularBalancoMensal(vendas || [], compras || [], custosFixos || [], custosVar || [], gastosPessoais || [])
    exportToExcel([
      { nome: 'Resumo financeiro', dados: [
        { Indicador: 'Vendas', Valor: resumo.totalVendas },
        { Indicador: 'Compras pagas do mês', Valor: resumo.comprasPagas },
        { Indicador: 'Contas a pagar das compras do mês', Valor: resumo.contasAPagar },
        { Indicador: 'Custos fixos', Valor: resumo.custosFixos },
        { Indicador: 'Custos variáveis', Valor: resumo.custosVariaveis },
        { Indicador: 'Gastos pessoais', Valor: resumo.gastosPessoais },
        { Indicador: 'Saldo financeiro do mês', Valor: resumo.saldo },
        { Indicador: 'Saldo após contas a pagar', Valor: resumo.saldoAposContas },
        { Indicador: 'Saídas avulsas (controle)', Valor: resumo.saidasControle },
      ] },
      {
        nome: 'Vendas',
        dados: (vendas || []).map(v => ({
          Data: fmtData(v.data), Dinheiro: v.dinheiro, Débito: v.debito, Crédito: v.credito,
          Pix: v.pix, Saídas: v.saidas, Total: v.total, Observações: v.ob…1185 tokens truncated…gamento', 'Observações'],
        linhas: (custosFixos || []).map((c: any) => [fmtData(c.data), c.tipo === 'gasto_fixo' ? 'Gasto fixo' : 'Custo fixo', c.categoria, c.descricao || '-', fmtMoeda(c.valor), resumoPagamentos(c.pagamentos), c.observacoes || '-']),
        total: `Total: ${fmtMoeda(totalCF)}`
      },
      {
        titulo: `Custos Variáveis — Total: ${fmtMoeda(totalCV)}`,
        colunas: ['Data', 'Categoria', 'Descrição', 'Valor', 'Pagamento', 'Observações'],
        linhas: (custosVar || []).map((c: any) => [fmtData(c.data), c.categoria, c.descricao || '-', fmtMoeda(c.valor), resumoPagamentos(c.pagamentos), c.observacoes || '-']),
        total: `Total: ${fmtMoeda(totalCV)}`
      },
      {
        titulo: `Gastos Pessoais — Total: ${fmtMoeda(totalGP)}`,
        colunas: ['Data', 'Descrição', 'Valor', 'Pagamento', 'Observações'],
        linhas: (gastosPessoais || []).map((g: any) => [fmtData(g.data), g.descricao, fmtMoeda(g.valor), resumoPagamentos(g.pagamentos), g.observacoes || '-']),
        total: `Total: ${fmtMoeda(totalGP)}`
      },
      {
        titulo: 'Produção e Desperdício',
        colunas: ['Data', 'Produto', 'Produzido', 'Descartado', 'Taxa %', 'Custo Desperdício'],
        linhas: (producao || []).map((p: any) => [fmtData(p.data), p.produto, p.produzido, p.descartado, p.produzido > 0 ? ((p.descartado / p.produzido) * 100).toFixed(1) + '%' : '0%', fmtMoeda(p.custo_estimado)]),
      },
      {
        titulo: 'Resultado do Mês',
        colunas: ['Item', 'Valor'],
        linhas: [
          ['Receita (vendas)', fmtMoeda(totalVendas)],
          ['Compras pagas do mês', `- ${fmtMoeda(resumo.comprasPagas)}`],
          ['Custos fixos', `- ${fmtMoeda(totalCF)}`],
          ['Custos variáveis', `- ${fmtMoeda(totalCV)}`],
          ['Gastos pessoais', `- ${fmtMoeda(totalGP)}`],
          ['Contas a pagar das compras do mês (separadas)', fmtMoeda(resumo.contasAPagar)],
          ['Saldo após contas a pagar', fmtMoeda(resumo.saldoAposContas)],
          ['Saídas avulsas (controle)', fmtMoeda(resumo.saidasControle)],
        ],
        total: `Saldo financeiro do mês: ${fmtMoeda(resultado)}`
      },
    ], periodo, chartData)

    setLoading(null)
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Download className="w-6 h-6 text-amber-700" />
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Exportar Dados</h1>
          <p className="text-sm text-gray-400">Baixe todas as informações da plataforma em PDF ou Excel</p>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
        💡 <strong>Dica:</strong> Exporte regularmente para ter um backup dos seus dados. O Excel é ideal para planilhas e o PDF para arquivo ou impressão.
      </div>

      <div className="bg-white rounded-xl p-5 shadow-sm border">
        <p className="text-sm font-medium text-gray-700 mb-3">Selecione o mês:</p>
        <MonthNav mes={mes} onChange={setMes} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-6 shadow-sm border text-center space-y-4">
          <div className="w-14 h-14 bg-green-100 rounded-2xl flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-7 h-7 text-green-700" />
          </div>
          <div>
            <h2 className="font-bold text-gray-800">Excel (.xlsx)</h2>
            <p className="text-xs text-gray-400 mt-1">Todas as abas: vendas, compras, custos, produção</p>
          </div>
          <button onClick={handleExcel} disabled={loading !== null}
            className="w-full bg-green-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {loading === 'excel' ? <><Loader2 className="w-4 h-4 animate-spin" /> Gerando...</> : <><Download className="w-4 h-4" /> Baixar Excel</>}
          </button>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border text-center space-y-4">
          <div className="w-14 h-14 bg-red-100 rounded-2xl flex items-center justify-center mx-auto">
            <FileText className="w-7 h-7 text-red-700" />
          </div>
          <div>
            <h2 className="font-bold text-gray-800">PDF</h2>
            <p className="text-xs text-gray-400 mt-1">Relatório completo formatado para impressão</p>
          </div>
          <button onClick={handlePdf} disabled={loading !== null}
            className="w-full bg-red-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {loading === 'pdf' ? <><Loader2 className="w-4 h-4 animate-spin" /> Gerando...</> : <><Download className="w-4 h-4" /> Baixar PDF</>}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl p-5 shadow-sm border">
        <h3 className="font-semibold text-gray-800 text-sm mb-3">O que está incluído na exportação:</h3>
        <ul className="space-y-1.5 text-sm text-gray-600">
          {[
            'Vendas diárias (dinheiro, débito, crédito, pix, saídas)',
            'Compras com itens, fornecedor, forma de pagamento e status',
            'Custos fixos e variáveis',
            'Gastos pessoais',
            'Produção e desperdício',
            'Resultado líquido do mês',
          ].map(item => (
            <li key={item} className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
