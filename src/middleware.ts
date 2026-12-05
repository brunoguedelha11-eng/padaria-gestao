import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  if (['/login/redefinir', '/login/recuperar'].includes(request.nextUrl.pathname)) return supabaseResponse

  const isAuthPage = request.nextUrl.pathname.startsWith('/login')
  const isPublic = request.nextUrl.pathname === '/'
  const isFuncionarioPage = request.nextUrl.pathname.startsWith('/funcionario')
  const isDashboard = !isAuthPage && !isPublic && !isFuncionarioPage

  if (!user && !isAuthPage && !isPublic) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && isAuthPage) {
    const { data: perfil } = await supabase
      .from('users')
      .select('perfil')
      .eq('id', user.id)
      .single()

    if (perfil?.perfil === 'funcionario') {
      return NextResponse.redirect(new URL('/funcionario', request.url))
    }
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  if (user && isFuncionarioPage) {
    const { data: perfil } = await supabase
      .from('users')
      .select('perfil')
      .eq('id', user.id)
      .single()

    if (perfil?.perfil === 'proprietario') {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
  }

  if (user && isDashboard) {
    const { data: perfil } = await supabase
      .from('users')
      .select('perfil')
      .eq('id', user.id)
      .single()

    if (perfil?.perfil !== 'proprietario') {
      return NextResponse.redirect(new URL('/funcionario', request.url))
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
