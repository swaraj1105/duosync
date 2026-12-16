import { NextRequest, NextResponse } from 'next/server';
import { refreshAccessToken } from '@/lib/spotify';

export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get('spotify_refresh_token')?.value;
    
    if (!refreshToken) {
      return NextResponse.json({ error: 'No refresh token' }, { status: 401 });
    }
    
    const tokens = await refreshAccessToken(refreshToken);
    
    const response = NextResponse.json({ success: true });
    
    // Detect production from referer or origin
    const origin = request.headers.get('origin') || '';
    const isProduction = origin.startsWith('https://');
    const cookieDomain = isProduction ? new URL(origin).hostname : undefined;
    
    const cookieOptions = {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'none' as const : 'lax' as const,
      path: '/',
      ...(cookieDomain && { domain: cookieDomain }),
    };
    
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
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    
    return response;
  } catch (error) {
    console.error('Token refresh error:', error);
    return NextResponse.json({ error: 'Token refresh failed' }, { status: 500 });
  }
}