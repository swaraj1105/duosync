import { NextRequest, NextResponse } from 'next/server';
import { getAuthUrl, generatePKCEChallenge } from '@/lib/spotify';

export async function GET(request: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_REDIRECT_URI?.replace('/api/auth/callback', '') || 'http://127.0.0.1:3000';

  try {
    const redirectParam = request.nextUrl.searchParams.get('redirect');
    const safeRedirect = redirectParam?.startsWith('/') && !redirectParam.startsWith('//')
      ? redirectParam
      : '/';

    // The login cookies are only readable on the address Spotify sends the user back to.
    // If the login was started on another address (a Vercel deployment URL, 127.0.0.1 vs
    // localhost, a phone on the LAN), the browser would drop them and the callback would
    // fail with state_mismatch. So start over on the configured address.
    const requestHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (requestHost && requestHost !== new URL(baseUrl).host) {
      const loginUrl = new URL('/api/auth/login', baseUrl);
      loginUrl.searchParams.set('redirect', safeRedirect);
      return NextResponse.redirect(loginUrl);
    }

    const { codeVerifier, codeChallenge } = await generatePKCEChallenge();
    const state = crypto.randomUUID();
    const authUrl = getAuthUrl(codeChallenge, state);

    // Host-only, httpOnly cookies. Lax is enough: Spotify sends the user back with a normal
    // top-level navigation, which carries Lax cookies.
    const response = NextResponse.redirect(authUrl);
    const cookieOptions = {
      httpOnly: true,
      secure: baseUrl.startsWith('https://'),
      sameSite: 'lax' as const,
      maxAge: 60 * 10, // 10 minutes
      path: '/',
    };
    response.cookies.set('spotify_code_verifier', codeVerifier, cookieOptions);
    response.cookies.set('spotify_auth_state', state, cookieOptions);
    response.cookies.set('spotify_auth_redirect', safeRedirect, cookieOptions);

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.redirect(new URL('/?error=login_failed', baseUrl));
  }
}
