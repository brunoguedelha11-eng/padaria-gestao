'use client'

import { useEffect, useState } from 'react'
import { Wallet } from 'lucide-react'
import { centavos, dataBR, hojeISO, moeda } from '@/lib/financeiro'
import { createClient } from '@/lib/supabase/client'

const eletronicPayment = { pix: 'Pix', debito: 'Débito', credito: 'Crédito' }
type Meio = keyof typeof eletronicPayment
type Conciliacao = {
  troco: number
  saidasAvulsas: number
  saidasRegistradas: number
  dinheiroEsperado: number
  eletronicos: Record<Meio, { registrado: number; conferido: number | null }>
}
type Fechamento = {
  id: string; data: string; valor_fisico: number | null; diferenca: number | null; conciliacao: Conciliacao | null
  total_vendas: number; observacoes: string | null
}
const campo = 'mt-1 block w-full rounded-lg border px-3 py-2 text-sm'

export default function CaixaPage() {
  const supabase = createClient()
  const hoje = hojeISO()
  const [vendas, setVendas] = useState({ total: 0, dinheiro: 0, pix: 0, debito: 0, credito: 0, saidas: 0 })
  const [pagos, setPagos] = useState({ especie: 0, compras: 0, custos: 0, pessoais: 0 })
  const [troco, setTroco] = useState('0')
  const [fisico, setFisico] = useState('')
  const [eletronicos, setEletronicos] = useState({ pix: '', debito: '', credito: '' })
  const [observacoes, setObservacoes] = useState('')
  const [historico, setHistorico] = useState<Fechamento[]>([])
  const [refazer, setRefazer] = useState(false)
  const [pronto, setPronto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const dias = Object.keys(eletronicPayment) as Meio[]

  useEffect(() => {
    let ativo = true
    Promise.all([
      supabase.from('vendas').select('total,dinheiro,pix,debito,credito,saidas').eq('data', hoje),
      supabase.rpc('pagamentos_do_dia', { p_data: hoje }),
      supabase.from('caixa_diario').select('*').order('data', { ascending: false }).limit(30),
    ]).then(([v, p, h]) => {
      if (!ativo) return
      if (v.error || p.error || h.error) { setErro('O movimento do dia não pôde ser carregado. Recarregue antes de fechar o caixa.'); return }
      const soma = (campo: keyof typeof vendas) => (v.data || []).reduce((s, linha) => s + Number(linha[campo] || 0), 0)
      setVendas({ total: soma('total'), dinheiro: soma('dinheiro'), pix: soma('pix'), debito: soma('debito'), credito: soma('credito'), saidas: soma('saidas') })
      const linhas: { grupo: string; forma: string; valor: number }[] = p.data || []
      const total = (filtro: (l: typeof linhas[number]) => boolean) => linhas.filter(filtro).reduce((s, l) => s + Number(l.valor), 0)
      setPagos({ especie: total(l => l.forma === 'especie'), compras: total(l => l.grupo === 'compras'), custos: total(l => ['fixos', 'variaveis'].includes(l.grupo)), pessoais: total(l => l.grupo === 'pessoais') })
      setHistorico(h.data || [])
      setPronto(true)
    })
    return () => { ativo = false }
  }, [hoje, supabase])

  const esperado = (centavos(troco) + centavos(vendas.dinheiro) - centavos(vendas.saidas) - centavos(pagos.especie)) / 100
  const diferenca = (centavos(fisico) - centavos(esperado)) / 100
  const atual = historico.find(f => f.data === hoje)

  async function fechar(event: React.FormEvent) {
    event.preventDefault()
    if (!pronto || salvando) return
    const conciliacao: Conciliacao = {
      troco: Number(troco), saidasAvulsas: vendas.saidas, saidasRegistradas: pagos.especie, dinheiroEsperado: esperado,
      eletronicos: {
        pix: { registrado: vendas.pix, conferido: eletronicos.pix === '' ? null : Number(eletronicos.pix) },
        debito: { registrado: vendas.debito, conferido: eletronicos.debito === '' ? null : Number(eletronicos.debito) },
        credito: { registrado: vendas.credito, conferido: eletronicos.credito === '' ? null : Number(eletronicos.credito) },
      },
    }
    setSalvando(true)
    setErro('')
    const { data, error } = await supabase.from('caixa_diario').upsert({
      data: hoje, total_vendas: vendas.total, total_compras: pagos.compras, total_custos: pagos.custos,
      valor_fisico: Number(fisico), diferenca, observacoes, conciliacao, fechado_em: new Date().toISOString(),
    }, { onConflict: 'data' }).select('*').single()
    setSalvando(false)
    if (error) { setErro(error.message); return }
    setHistorico([data, ...historico.filter(f => f.data !== hoje)])
    setRefazer(false)
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header><h1 className="flex items-center gap-2 text-2xl font-bold"><Wallet className="text-amber-700" /> Fechamento do Caixa</h1><p className="text-sm text-gray-600">{dataBR(hoje)}</p></header>
      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{erro}</p>}
      {atual && !refazer ? (
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Caixa fechado hoje</h2>
          <p className="mt-2">Valor conferido: {moeda(Number(atual.valor_fisico))} · Diferença: {moeda(Number(atual.diferenca))}</p>
          <button type="button" className="mt-3 text-sm text-amber-800 underline" onClick={() => {
            setTroco(String(atual.conciliacao?.troco ?? 0))
            setFisico(atual.conciliacao ? String(atual.valor_fisico ?? '') : '')
            setObservacoes(atual.observacoes || '')
            const e = atual.conciliacao?.eletronicos
            setEletronicos({ pix: String(e?.pix.conferido ?? ''), debito: String(e?.debito.conferido ?? ''), credito: String(e?.credito.conferido ?? '') })
            setRefazer(true)
          }}>Refazer fechamento</button>
        </section>
      ) : (
        <form onSubmit={fechar} className="space-y-4">
          <section className="space-y-3 rounded-xl border bg-white p-5">
            <h2 className="font-semibold">Dinheiro na gaveta</h2>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt>Vendas em espécie</dt><dd className="text-right">{moeda(vendas.dinheiro)}</dd>
              <dt>Saídas avulsas informadas em Vendas</dt><dd className="text-right">{moeda(vendas.saidas)}</dd>
              <dt>Compras e gastos pagos em espécie</dt><dd className="text-right">{moeda(pagos.especie)}</dd>
            </dl>
            <p className="text-xs text-gray-600">Use a saída avulsa para movimentos que ainda não foram lançados em Compras ou Balanço.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Troco inicial (R$)<input type="number" className={campo} required min="0" step="0.01" value={troco} onChange={e => setTroco(e.target.value)} /></label>
              <label className="text-sm">Dinheiro contado (R$)<input type="number" className={campo} required min="0" step="0.01" value={fisico} onChange={e => setFisico(e.target.value)} /></label>
            </div>
            <p className="text-sm font-semibold">Esperado na gaveta: {moeda(esperado)}{fisico !== '' && ` · Diferença: ${moeda(diferenca)}`}</p>
          </section>
          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-3 font-semibold">Pix e cartões</h2>
            <p className="mb-3 text-sm text-gray-600">Compare as vendas lançadas com os comprovantes. Deixe em branco os meios que ainda não conferiu.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {dias.map(meio => <label key={meio} className="text-sm">
                {eletronicPayment[meio]} conferido (R$)
                <span className="block text-xs text-gray-600">Registrado: {moeda(vendas[meio])}</span>
                <input type="number" className={campo} min="0" step="0.01" value={eletronicos[meio]} onChange={e => setEletronicos({ ...eletronicos, [meio]: e.target.value })} />
                {eletronicos[meio] !== '' && <span className="text-xs">Diferença: {moeda((centavos(eletronicos[meio]) - centavos(vendas[meio])) / 100)}</span>}
              </label>)}
            </div>
          </section>
          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-2 font-semibold">Movimento identificado no dia</h2>
            <p className="text-sm">Vendas: {moeda(vendas.total)} · Compras pagas: {moeda(pagos.compras)} · Custos pagos: {moeda(pagos.custos)} · Gastos pessoais pagos: {moeda(pagos.pessoais)}</p>
            <p className="mb-3 mt-1 text-xs text-gray-600">Os pagamentos históricos sem detalhamento ficam no balanço correspondente e não entram nesta conferência.</p>
            <label className="text-sm">Observações<textarea className={campo} rows={2} value={observacoes} onChange={e => setObservacoes(e.target.value)} /></label>
          </section>
          <button disabled={!pronto || salvando} className="rounded-lg bg-amber-700 px-4 py-2.5 font-medium text-white disabled:opacity-50">{salvando ? 'Salvando…' : 'Fechar caixa do dia'}</button>
        </form>
      )}
      {historico.length > 0 && <section className="rounded-xl border bg-white p-5">
        <h2 className="mb-3 font-semibold">Histórico de fechamentos</h2>
        {historico.map(f => <details key={f.id} className="border-t py-3 text-sm">
          <summary className="cursor-pointer">{dataBR(f.data)} · {f.conciliacao ? 'Conferência de gaveta' : 'Fechamento anterior'} · Diferença: {moeda(Number(f.diferenca))}</summary>
          <p className="mt-1">Vendas: {moeda(Number(f.total_vendas))} · Valor conferido: {moeda(Number(f.valor_fisico))}</p>
          {f.conciliacao && dias.map(meio => <p key={meio}>{eletronicPayment[meio]}: {f.conciliacao?.eletronicos[meio].conferido == null ? 'Não conferido' : moeda(f.conciliacao.eletronicos[meio].conferido!)}</p>)}
          {f.observacoes && <p>{f.observacoes}</p>}
        </details>)}
      </section>}
    </div>
  )
}
