'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function Formulario({ autorizado }: { autorizado: boolean }) {
  const supabase = createClient()
  const [pronto, setPronto] = useState(autorizado)
  const [enviando, setEnviando] = useState(false)
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [mensagem, setMensagem] = useState(autorizado ? '' : 'Solicite um novo link na tela de login.')

  async function salvar(event: React.FormEvent) {
    event.preventDefault()
    if (!pronto || enviando) return
    if (senha !== confirmacao) { setMensagem('As senhas precisam ser iguais.'); return }
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) { setMensagem(error.message); return }
    await supabase.auth.signOut({ scope: 'local' })
    setSenha('')
    setConfirmacao('')
    setPronto(false)
    setMensagem('Senha atualizada. Volte ao login para entrar.')
  }

  return <main className="mx-auto my-12 max-w-md rounded-xl border bg-white p-6">
    <h1 className="mb-4 text-xl font-bold">Redefinir senha</h1>
    {mensagem && <p role="status" className="mb-4 text-sm">{mensagem}</p>}
    {pronto && <form onSubmit={salvar} className="mb-4 space-y-3">
      <label className="block text-sm">Nova senha<input type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={e => setSenha(e.target.value)} className="block w-full rounded-lg border p-2" /></label>
      <label className="block text-sm">Confirmar nova senha<input type="password" autoComplete="new-password" required minLength={8} value={confirmacao} onChange={e => setConfirmacao(e.target.value)} className="block w-full rounded-lg border p-2" /></label>
      <button disabled={enviando} className="rounded-lg bg-amber-700 px-4 py-2 text-white">Salvar nova senha</button>
    </form>}
    <Link className="text-sm text-amber-800 underline" href="/login">Voltar para o login</Link>
  </main>
}
