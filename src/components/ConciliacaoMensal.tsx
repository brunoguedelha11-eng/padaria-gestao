'use client'

import { useState } from 'react'
import { BalancoMensal } from '@/lib/balancoMensal'
import { centavos, moeda } from '@/lib/financeiro'

const campos = [
  { id: 'inicioEspecie', label: 'Saldo inicial em espécie' },
  { id: 'inicioConta', label: 'Saldo inicial na conta' },
  { id: 'taxas', label: 'Taxas adicionais ainda não lançadas' },
  { id: 'receber', label: 'Recebimentos líquidos ainda a receber' },
  { id: 'transferencias', label: 'Transferência líquida da gaveta para a conta (negativa no sentido inverso)' },
  { id: 'realEspecie', label: 'Dinheiro contado' },
  { id: 'realConta', label: 'Saldo real da conta' },
] as const

export default function ConciliacaoMensal({ balanco }: { balanco: BalancoMensal }) {
  const [valores, setValores] = useState<Record<string, string>>({})
  const num = (id: string) => centavos(valores[id] || 0) / 100
  const especie = (centavos(balanco.saldoEspecie) + centavos(num('inicioEspecie')) - centavos(num('transferencias'))) / 100
  const conta = (centavos(balanco.saldoEletronico) + centavos(num('inicioConta')) + centavos(num('transferencias')) - centavos(num('taxas')) - centavos(num('receber'))) / 100
  const disponivel = (centavos(especie) + centavos(conta) - centavos(balanco.semMeioIdentificado)) / 100
  const informado = valores.realEspecie !== undefined && valores.realEspecie !== '' && valores.realConta !== undefined && valores.realConta !== ''
  const diferenca = (centavos(num('realEspecie')) + centavos(num('realConta')) - centavos(disponivel)) / 100

  return <section className="space-y-4 rounded-xl border bg-white p-5">
    <h2 className="font-semibold">Conciliação do saldo do mês</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      {[
        ['Espécie estimada', especie],
        ['Conta estimada', conta],
        ['Saldo disponível estimado', disponivel],
        ['A receber (informado)', valores.receber ? num('receber') : null],
        ['Taxas já lançadas nos custos', balanco.taxasRegistradas],
        ['Diferença: real menos estimado', informado ? diferenca : null],
      ].map(([label, valor]) => <div key={String(label)} className="rounded-lg border bg-gray-50 p-3">
        <p className="text-xs text-gray-600">{label}</p>
        <p className="text-lg font-semibold">{valor === null ? 'Não informado' : moeda(Number(valor))}</p>
      </div>)}
    </div>
    {balanco.semMeioIdentificado !== 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      {moeda(balanco.semMeioIdentificado)} em despesas sem meio de pagamento identificado entram no saldo total, mas precisam ser classificados para conferir espécie e conta individualmente.
    </p>}
    <p className="text-sm text-gray-600">Informe os valores reais e os ajustes do mês para comparar. Sem saldo inicial e recebimentos pendentes informados, a estimativa considera saldo inicial zero e todas as vendas eletrônicas recebidas. As taxas já lançadas foram descontadas nos custos. Preencha apenas taxas adicionais. Os campos abaixo servem para conferência e não criam lançamentos.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {campos.map(campo => <label key={campo.id} className="text-sm">{campo.label} (R$)
        <input className="mt-1 block w-full rounded-lg border px-3 py-2" type="number" min={campo.id === 'transferencias' ? undefined : '0'} step="0.01" value={valores[campo.id] || ''} onChange={e => setValores(v => ({ ...v, [campo.id]: e.target.value }))} />
      </label>)}
    </div>
  </section>
}
