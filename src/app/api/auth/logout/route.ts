import { NextResponse } from 'next/server';

export async function POST() {
  const response = NextResponse.json({ success: true });
  const redirectUri = process.env.NEXT_PUBLIC_REDIRECT_URI;
  const baseUrl = redirectUri?.replace('/api/auth/callback', '');
  const isProduction = baseUrl?.startsWith('https://') ?? false;
  const cookieDomain = isProduction && baseUrl ? new URL(baseUrl).hostname : undefined;
  const cookieNames = [
    'spotify_access_token',
    'spotify_access_token_expires_at',
    'spotify_refresh_token',
    'spotify_user',
    'spotify_code_verifier',
    'spotify_auth_state',
    'spotify_auth_redirect',
  ];
  const cookieOptions = {
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    secure: isProduction,
    sameSite: isProduction ? 'none' as const : 'lax' as const,
  };

  for (const name of cookieNames) {
    response.cookies.set(name, '', cookieOptions);
  }

  if (cookieDomain) {
    for (const name of ['spotify_access_token', 'spotify_access_token_expires_at', 'spotify_refresh_token', 'spotify_user']) {
      response.cookies.set(name, '', { ...cookieOptions, domain: cookieDomain });
    }
  }

  return response;
}
