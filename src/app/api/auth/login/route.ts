import { NextResponse } from 'next/server';
import { getAuthUrl, generatePKCEChallenge } from '@/lib/spotify';

export async function GET() {
  try {
    const { codeVerifier, codeChallenge } = await generatePKCEChallenge();
    const state = crypto.randomUUID();
    const authUrl = getAuthUrl(codeChallenge, state);
    
    // Detect production (HTTPS) vs development (HTTP)
    const baseUrl = process.env.NEXT_PUBLIC_REDIRECT_URI?.replace('/api/auth/callback', '') || 'http://127.0.0.1:3000';
    const isProduction = baseUrl.startsWith('https://');
    
    // Extract domain for cookie (e.g., duosync-tau.vercel.app)
    const cookieDomain = isProduction ? new URL(baseUrl).hostname : undefined;
    
    // Store codeVerifier and state in cookies (non-httpOnly for cross-origin callback)
    const response = NextResponse.redirect(authUrl);
    const cookieOptions = {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'none' as const : 'lax' as const,
      maxAge: 60 * 10, // 10 minutes
      path: '/',
      ...(cookieDomain && { domain: cookieDomain }),
    };
    response.cookies.set('spotify_code_verifier', codeVerifier, cookieOptions);
    response.cookies.set('spotify_auth_state', state, cookieOptions);
    
    return response;
  } catch (error) {
    console.error('Login error:', error);
    const baseUrl = process.env.NEXT_PUBLIC_REDIRECT_URI?.replace('/api/auth/callback', '') || 'http://127.0.0.1:3000';
    return NextResponse.redirect(new URL('/?error=login_failed', baseUrl));
  }
}