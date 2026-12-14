'use client'

import { useEffect, useState } from 'react'
import { BarChart3, Download, Pencil, Trash2 } from 'lucide-react'
import ConciliacaoMensal from '@/components/ConciliacaoMensal'
import { calcularBalancoMensal } from '@/lib/balancoMensal'
import MonthNav from '@/components/MonthNav'
import Pagamentos from '@/components/Pagamentos'
import { createClient } from '@/lib/supabase/client'
import { exportToCsv } from '@/lib/exportCsv'
import { centavos, dataBR, hojeISO, LinhaPagamento, moeda, novaLinha, Pagamento, pagamentosDoFormulario, periodoMensal, resumoPagamentos } from '@/lib/financeiro'

const grupos = {
  gastos_fixos: { nome: 'Gastos fixos', categorias: ['Aluguel', 'Energia', 'Internet', 'Salários', 'Impostos', 'Outros'] },
  custos_fixos: { nome: 'Custos fixos', categorias: ['Salários', 'Vales', 'Aluguel', 'Energia', 'Internet', 'Impostos', 'Taxas de cartão', 'Outros'] },
  custos_variaveis: { nome: 'Custos variáveis', categorias: ['Manutenção', 'Embalagens', 'Combustível', 'Frete', 'Marketing', 'Limpeza', 'Serviços terceiros', 'Outros'] },
  gastos_pessoais: { nome: 'Gastos pessoais', categorias: [] },
}

type Grupo = keyof typeof grupos
interface Lancamento {
  id: string
  data?: string | null
  categoria?: string
  descricao?: string | null
  observacoes?: string | null
  valor: number
  pagamentos?: Pagamento[] | null
  tipo?: string
}
const tabela = (tipo: Grupo) => tipo === 'gastos_fixos' ? 'custos_fixos' : tipo
const chaves = Object.keys(grupos) as Grupo[]
const campo = 'w-full rounded-lg border px-3 py-2 text-sm'

export default function BalancoPage() {
  const supabase = createClient()
  const [mes, setMes] = useState(new Date())
  const [lancamentos, setLancamentos] = useState<Record<Grupo, Lancamento[]>>({ gastos_fixos: [], custos_fixos: [], custos_variaveis: [], gastos_pessoais: [] })
  const [movimento, setMovimento] = useState(() => calcularBalancoMensal([], [], [], [], []))
  const [grupo, setGrupo] = useState<Grupo>('custos_fixos')
  const [form, setForm] = useState({ data: hojeISO(), categoria: grupos.custos_fixos.categorias[0], descricao: '', observacoes: '', valor: '' })
  const [linhas, setLinhas] = useState<LinhaPagamento[]>([novaLinha()])
  const [editando, setEditando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [recarregar, setRecarregar] = useState(0)

  useEffect(() => {
    let cancelado = false
    const { inicio, fim, referencia } = periodoMensal(mes)
    setCarregando(true)
    Promise.all([
      supabase.from('custos_fixos').select('*').eq('mes_referencia', referencia),
      supabase.from('custos_variaveis').select('*').gte('data', inicio).lte('data', fim),
      supabase.from('gastos_pessoais').select('*').gte('data', inicio).lte('data', fim),
      supabase.from('vendas').select('total,dinheiro,pix,debito,credito,saidas').gte('data', inicio).lte('data', fim),
      supabase.from('compras').select('pago,forma_pagamento,pagamentos,data_vencimento,itens_compra(total)').gte('data', inicio).lte('data', fim),
    ]).then(([fixos, variaveis, pessoais, vendas, compras]) => {
      if (cancelado) return
      if ([fixos, variaveis, pessoais, vendas, compras].some(r => r.error)) {
        setErro('Não foi possível carregar o balanço deste mês.')
        return
      }
      const fixosDoMes: Lancamento[] = fixos.data || []
      setErro('')
      setLancamentos({ gastos_fixos: fixosDoMes.filter(r => r.tipo === 'gasto_fixo'), custos_fixos: fixosDoMes.filter(r => r.tipo !== 'gasto_fixo'), custos_variaveis: variaveis.data || [], gastos_pessoais: pessoais.data || [] })
      setMovimento(calcularBalancoMensal(vendas.data || [], compras.data || [], fixosDoMes, variaveis.data || [], pessoais.data || []))
      setCarregando(false)
    })
    return () => { cancelado = true }
    // The browser client is shared by Supabase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes, recarregar])

  async function salvar(event: React.FormEvent) {
    event.preventDefault()
    if (salvando) return
    const valor = centavos(form.valor) / 100
    const pagamentos = pagamentosDoFormulario(linhas.map(linha => ({ ...linha, data_pagamento: form.data })), valor, form.data)
    if (!pagamentos || !form.descricao.trim()) {
      setErro('Informe a descrição e confira se os pagamentos somam o valor do lançamento.')
      return
    }
    setSalvando(true)
    setErro('')
    const registro = {
      data: form.data, valor, pagamentos, descricao: form.descricao.trim(), observacoes: form.observacoes.trim() || null,
      ...(grupo !== 'gastos_pessoais' ? { categoria: form.categoria } : {}),
      ...(tabela(grupo) === 'custos_fixos' ? { mes_referencia: form.data.slice(0, 7), tipo: grupo === 'gastos_fixos' ? 'gasto_fixo' : 'custo_fixo' } : {}),
    }
    const { error } = editando
      ? await supabase.from(tabela(grupo)).update(registro).eq('id', editando)
      : await supabase.from(tabela(grupo)).insert(registro)
    setSalvando(false)
    if (error) { setErro(error.message); return }
    setEditando(null)
    setForm(f => ({ ...f, descricao: '', observacoes: '', valor: '' }))
    setLinhas([novaLinha()])
    if (periodoMensal(mes).referencia !== form.data.slice(0, 7)) setMes(new Date(form.data + 'T12:00:00'))
    setRecarregar(n => n + 1)
  }

  async function remover(tipo: Grupo, item: Lancamento) {
    if (!confirm(`Excluir o lançamento de ${moeda(Number(item.valor))}?`)) return
    const { error } = await supabase.from(tabela(tipo)).delete().eq('id', item.id)
    if (error) { setErro(error.message); return }
    setRecarregar(n => n + 1)
  }

  const somar = (tipo: Grupo) => lancamentos[tipo].reduce((s, r) => s + Number(r.valor), 0)


  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800"><BarChart3 className="text-amber-700" /> Balanço Financeiro</h1>
        <div className="flex items-center gap-3">
          <MonthNav mes={mes} onChange={setMes} />
          <button disabled={carregando} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
            onClick={() => exportToCsv('balanco', [
              ...[
                ['Vendas', movimento.totalVendas], ['Compras pagas do mês', movimento.comprasPagas],
                ['Contas a pagar das compras do mês', movimento.contasAPagar], ['Gastos pessoais', movimento.gastosPessoais],
                ['Saldo financeiro do mês', movimento.saldo], ['Saldo após contas a pagar', movimento.saldoAposContas],
                ['Saídas avulsas (controle)', movimento.saidasControle],
              ].map(([descricao, valor]) => ({ Tipo: 'Resumo', Data: '', Categoria: '', Descrição: String(descricao), Observações: '', Valor: Number(valor), Pagamentos: '' })),
              ...chaves.flatMap(tipo => lancamentos[tipo].map(r => ({
              Tipo: grupos[tipo].nome, Data: r.data || '', Categoria: r.categoria || '', Descrição: r.descricao || '',
              Observações: r.observacoes || '', Valor: r.valor, Pagamentos: resumoPagamentos(r.pagamentos),
            }))),
            ])}><Download className="h-4 w-4" /> CSV</button>
        </div>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <p className="text-sm text-amber-900">Saldo financeiro do mês</p>
        <p className="text-3xl font-bold">{carregando ? '—' : moeda(movimento.saldo)}</p>
        <p className="mt-2 text-sm text-gray-600">Vendas menos compras pagas, custos e gastos pessoais do mês. As saídas avulsas já estão refletidas no dinheiro informado; as compras pendentes aparecem separadamente.</p>
      </section>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ['Vendas', movimento.totalVendas], ['Compras registradas', movimento.totalCompras], ['Compras pagas', movimento.comprasPagas], ['Contas a pagar das compras do mês', movimento.contasAPagar], ['Custos fixos', somar('custos_fixos')], ['Gastos fixos', somar('gastos_fixos')],
          ['Custos variáveis', somar('custos_variaveis')], ['Gastos pessoais', somar('gastos_pessoais')], ['Resultado operacional estimado', movimento.operacional], ['Saldo após todas as contas do mês', movimento.saldoAposContas], ['Saídas avulsas (controle)', movimento.saidasControle],
        ].map(([label, valor]) => <div key={label} className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-600">{label}</p><p className="text-xl font-bold">{carregando ? '—' : moeda(Number(valor))}</p>
        </div>)}
      </div>

      {!carregando && <ConciliacaoMensal key={periodoMensal(mes).referencia} balanco={movimento} />}
      <section className="rounded-xl border bg-white p-5">
        <h2 className="mb-4 font-semibold">{editando ? 'Editar lançamento' : 'Novo gasto ou custo'}</h2>
        <form id="form-lancamento" onSubmit={salvar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Tipo<select className={campo} disabled={Boolean(editando)} value={grupo} onChange={e => {
              const novo = e.target.value as Grupo
              setGrupo(novo)
              setForm(f => ({ ...f, categoria: grupos[novo].categorias[0] || '' }))
            }}>{chaves.map(tipo => <option key={tipo} value={tipo}>{grupos[tipo].nome}</option>)}</select></label>
            <label className="text-sm">Data do gasto<input className={campo} type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></label>
            {grupos[grupo].categorias.length > 0 && <label className="text-sm">Categoria<select className={campo} value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>
              {grupos[grupo].categorias.map(cat => <option key={cat}>{cat}</option>)}</select></label>}
            <label className="text-sm">Valor total (R$)<input className={campo} type="number" min="0.01" step="0.01" required value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Descrição<input className={campo} required value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} placeholder="Ex.: Conta de energia da loja" /></label>
            <label className="text-sm sm:col-span-2">Observações (opcional)<textarea className={campo} rows={2} value={form.observacoes} onChange={e => setForm({ ...form, observacoes: e.target.value })} /></label>
          </div>
          <Pagamentos linhas={linhas} onChange={setLinhas} total={Number(form.valor)} data={form.data} />
          {editando && <button type="button" className="mr-3 text-sm text-amber-800 underline" onClick={() => {
            setEditando(null)
            setForm({ data: hojeISO(), categoria: grupos[grupo].categorias[0] || '', descricao: '', observacoes: '', valor: '' })
            setLinhas([novaLinha()])
          }}>Cancelar edição</button>}
          <button className="rounded-lg bg-amber-700 px-4 py-2 font-medium text-white disabled:opacity-50" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar lançamento'}</button>
        </form>
      </section>

      {!carregando && chaves.map(tipo => (
        <section key={tipo} className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 font-semibold">{grupos[tipo].nome}</h2>
          {lancamentos[tipo].length === 0 && <p className="text-sm text-gray-600">Nenhum lançamento neste mês.</p>}
          {[...lancamentos[tipo]].sort((a, b) => (b.data || '').localeCompare(a.data || '')).map(r => (
            <article key={r.id} className="flex justify-between gap-3 border-t py-3 text-sm">
              <div className="min-w-0 break-words">
                <p className="font-medium">{r.descricao || r.categoria || 'Sem descrição'}</p>
                <p className="text-gray-600">{dataBR(r.data)}{r.categoria ? ` · ${r.categoria}` : ''}</p>
                <p className="text-gray-600">{resumoPagamentos(r.pagamentos)}</p>
                {r.observacoes && <p className="mt-1">{r.observacoes}</p>}
              </div>
              <div className="flex shrink-0 items-start gap-2">
                <strong>{moeda(Number(r.valor))}</strong>
                <button type="button" aria-label="Editar lançamento" className="text-amber-800" onClick={() => {
                  setGrupo(tipo)
                  setEditando(r.id)
                  setForm({ data: r.data || '', categoria: r.categoria || grupos[tipo].categorias[0] || '', descricao: r.descricao || '', observacoes: r.observacoes || '', valor: String(r.valor) })
                  setLinhas(r.pagamentos?.map(p => ({ ...p, valor: String(p.valor) })) || [novaLinha()])
                  document.getElementById('form-lancamento')?.scrollIntoView({ behavior: 'smooth' })
                }}><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label="Excluir lançamento" onClick={() => remover(tipo, r)} className="text-gray-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}
