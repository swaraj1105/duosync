import { NextResponse } from 'next/server';
import { getAuthUrl, generatePKCEChallenge } from '@/lib/spotify';

export async function GET() {
  try {
    const { codeVerifier, codeChallenge } = await generatePKCEChallenge();
    const state = crypto.randomUUID();
    const authUrl = getAuthUrl(codeChallenge, state);
    
    // Store codeVerifier and state in cookies (non-httpOnly for cross-origin callback)
    const response = NextResponse.redirect(authUrl);
    response.cookies.set('spotify_code_verifier', codeVerifier, {
      httpOnly: false,
      secure: false,
      sameSite: 'lax',
      maxAge: 60 * 10, // 10 minutes
      path: '/',
    });
    response.cookies.set('spotify_auth_state', state, {
      httpOnly: false,
      secure: false,
      sameSite: 'lax',
      maxAge: 60 * 10, // 10 minutes
      path: '/',
    });
    
    return response;
  } catch (error) {
    console.error('Login error:', error);
    const baseUrl = process.env.NEXT_PUBLIC_REDIRECT_URI?.replace('/api/auth/callback', '') || 'http://127.0.0.1:3000';
    return NextResponse.redirect(new URL('/?error=login_failed', baseUrl));
  }
}