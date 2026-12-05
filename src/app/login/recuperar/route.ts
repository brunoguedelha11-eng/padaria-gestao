import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const destino = new URL('/login/redefinir', request.url)
  const response = NextResponse.redirect(destino)
  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error && data.session && data.user) {
      response.cookies.set('padaria-recuperacao', data.user.id, {
        httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:',
        maxAge: 600, path: '/login/redefinir',
      })
    }
  }
  return response
}
