import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import Formulario from './Formulario'

export default async function RedefinirSenhaPage() {
  const recuperacao = cookies().get('padaria-recuperacao')?.value
  if (!recuperacao) return <Formulario autorizado={false} />
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return <Formulario autorizado={data.user?.id === recuperacao} />
}
