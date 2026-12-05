'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { ChefHat } from 'lucide-react'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [recuperar, setRecuperar] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const router = useRouter()
  const supabase = createClient()

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (recuperar) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: new URL('/login/recuperar', window.location.origin).href,
      })
      setLoading(false)
      if (error) setError('O envio não foi concluído. Tente novamente em alguns minutos.')
      else setMensagem('Se o e-mail estiver cadastrado, você receberá o link. Abra-o neste mesmo navegador.')
      return
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setError('Email ou senha incorretos.')
    } else {
      router.push('/vendas')
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-amber-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-md">
        <div className="flex flex-col items-center mb-8">
          <div className="bg-amber-100 p-4 rounded-full mb-4">
            <ChefHat className="w-10 h-10 text-amber-700" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800">Gestão Padaria</h1>
          <p className="text-gray-500 text-sm mt-1">Faça login para continuar</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              placeholder="seu@email.com"
            />
          </div>
          {!recuperar && <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Senha</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              placeholder="••••••••"
            />
          </div>}

          {mensagem && <p role="status" className="text-sm text-gray-700">{mensagem}</p>}
          {error && <p className="text-red-500 text-sm">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-amber-700 text-white py-2.5 rounded-lg font-medium hover:bg-amber-800 transition-colors disabled:opacity-50"
          >
            {loading ? 'Aguarde…' : recuperar ? 'Enviar link de recuperação' : 'Entrar'}
          </button>
          <button type="button" disabled={loading} className="text-sm text-amber-800 underline" onClick={() => {
            setRecuperar(!recuperar); setError(''); setMensagem(''); setPassword('')
          }}>{recuperar ? 'Voltar ao login' : 'Esqueci minha senha'}</button>
        </form>
      </div>
    </div>
  )
}
