import { addDays, format } from 'date-fns'
import { centavos, formas, LinhaPagamento, moeda, novaLinha } from '@/lib/financeiro'

const campo = 'min-w-0 w-full border rounded-lg px-3 py-2 text-sm'

export default function Pagamentos({ linhas, onChange, total, data, permitePendente = false }: {
  linhas: LinhaPagamento[]
  onChange: (linhas: LinhaPagamento[]) => void
  total: number
  data: string
  permitePendente?: boolean
}) {
  const restante = centavos(total) - linhas.reduce((s, l) => s + centavos(l.valor), 0)
  function atualizar(index: number, patch: Partial<LinhaPagamento>) {
    onChange(linhas.map((linha, i) => i === index ? { ...linha, ...patch } : linha))
  }

  return (
    <fieldset className="space-y-2 rounded-lg border bg-amber-50/40 p-3">
      <legend className="px-1 text-sm font-semibold text-gray-800">Pagamento</legend>
      {linhas.map((linha, i) => (
        <div key={i} className="grid gap-2 border-b pb-2 last:border-0 sm:grid-cols-2">
          <label className="text-xs">Forma
            <select className={campo} required value={linha.forma} onChange={e => {
              const forma = e.target.value as LinhaPagamento['forma']
              const prazo = forma === 'credito' ? 30 : forma === 'boleto' ? 7 : 0
              atualizar(i, { forma, pago: !permitePendente || !prazo, vencimento: prazo && data ? format(addDays(new Date(data + 'T12:00:00'), prazo), 'yyyy-MM-dd') : '' })
            }}>
              <option value="">Escolha a forma</option>
              {Object.entries(formas).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs">Valor (R$)
            <input className={campo} type="number" min="0.01" step="0.01" required={linhas.length > 1} readOnly={linhas.length === 1}
              value={linhas.length === 1 ? total || '' : linha.valor} onChange={e => atualizar(i, { valor: e.target.value })} />
          </label>
          <label className="text-xs sm:col-span-2">Conta, cartão, maquininha ou caixa de origem
            <input className={campo} value={linha.origem} required={linha.forma === 'outro'} onChange={e => atualizar(i, { origem: e.target.value })} placeholder="Ex.: Conta da padaria" />
          </label>
          {permitePendente && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={linha.pago} onChange={e => atualizar(i, { pago: e.target.checked, data_pagamento: undefined })} /> Já pago
            </label>
          )}
          {permitePendente && !linha.pago && (
            <label className="text-xs">Vencimento
              <input className={campo} type="date" min={data} required value={linha.vencimento || ''} onChange={e => atualizar(i, { vencimento: e.target.value })} />
            </label>
          )}
          {linhas.length > 1 && <button type="button" className="text-left text-xs text-red-700" onClick={() => onChange(linhas.filter((_, index) => index !== i))}>Remover forma</button>}
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <button type="button" className="font-medium text-amber-800" onClick={() => onChange([...linhas, { ...novaLinha(), valor: linhas.length > 1 && restante > 0 ? (restante / 100).toFixed(2) : '' }])}>
          + Dividir entre formas
        </button>
        {linhas.length > 1 && <span aria-live="polite" className={restante ? 'text-red-700' : 'text-green-700'}>
          {restante > 0 ? 'Falta ' + moeda(restante / 100) : restante < 0 ? 'Excede ' + moeda(-restante / 100) : 'Valores conferidos'}
        </span>}
      </div>
    </fieldset>
  )
}
