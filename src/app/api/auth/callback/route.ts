import { NextRequest, NextResponse } from 'next/server';
import { exchangeCodeForTokens, getUserProfile } from '@/lib/spotify';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');
  
  // Use consistent origin for redirects (avoid 0.0.0.0)
  const baseUrl = process.env.NEXT_PUBLIC_REDIRECT_URI?.replace('/api/auth/callback', '') || 'http://127.0.0.1:3000';
  const redirectUrl = new URL('/', baseUrl);
  
  // Detect production (HTTPS) vs development (HTTP)
  const isProduction = baseUrl.startsWith('https://');
  const cookieDomain = isProduction ? new URL(baseUrl).hostname : undefined;
  
  if (error) {
    console.error('Spotify auth error:', error);
    redirectUrl.searchParams.set('error', 'auth_failed');
    return NextResponse.redirect(redirectUrl);
  }
  
  if (!code) {
    redirectUrl.searchParams.set('error', 'no_code');
    return NextResponse.redirect(redirectUrl);
  }
  
  // Verify state
  const storedState = request.cookies.get('spotify_auth_state')?.value;
  if (!state || !storedState || state !== storedState) {
    console.error('State mismatch', { state, storedState });
    redirectUrl.searchParams.set('error', 'state_mismatch');
    return NextResponse.redirect(redirectUrl);
  }
  
  // Get code verifier from cookie
  const codeVerifier = request.cookies.get('spotify_code_verifier')?.value;
  if (!codeVerifier) {
    console.error('Code verifier not found');
    redirectUrl.searchParams.set('error', 'no_code_verifier');
    return NextResponse.redirect(redirectUrl);
  }
  
  try {
    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code, codeVerifier);
    
    // Get user profile
    const user = await getUserProfile(tokens.access_token);
    
    // Create response with tokens in cookies
    const redirectPath = request.cookies.get('spotify_auth_redirect')?.value || '/';
    const safeRedirectPath = redirectPath.startsWith('/') && !redirectPath.startsWith('//')
      ? redirectPath
      : '/';
    const response = NextResponse.redirect(new URL(safeRedirectPath, baseUrl));
    
    const cookieOptions = {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'none' as const : 'lax' as const,
      path: '/',
      ...(cookieDomain && { domain: cookieDomain }),
    };
    
    // Set auth cookies
    response.cookies.set('spotify_access_token', tokens.access_token, {
      ...cookieOptions,
      maxAge: tokens.expires_in,
    });
    response.cookies.set('spotify_access_token_expires_at', String(Date.now() + tokens.expires_in * 1000), {
      ...cookieOptions,
      maxAge: tokens.expires_in,
    });
    
    if (tokens.refresh_token) {
      response.cookies.set('spotify_refresh_token', tokens.refresh_token, {
        ...cookieOptions,
        maxAge: 60 * 60 * 24 * 30, // 30 days
      });
    }
    
    response.cookies.set('spotify_user', JSON.stringify(user), {
      ...cookieOptions,
      maxAge: 60 * 60 * 24 * 30,
    });
    
    // Clear temporary cookies
    response.cookies.delete('spotify_code_verifier');
    response.cookies.delete('spotify_auth_state');
    response.cookies.delete('spotify_auth_redirect');
    
    console.log('Auth cookies set, redirecting to:', baseUrl);
    return response;
  } catch (error) {
    console.error('Callback error:', error);
    redirectUrl.searchParams.set('error', 'token_exchange_failed');
    return NextResponse.redirect(redirectUrl);
  }
}