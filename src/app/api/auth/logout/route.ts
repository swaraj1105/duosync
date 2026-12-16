import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ success: true });
  const cookieOptions = {
    httpOnly: false,
    path: '/',
  };

  response.cookies.delete('spotify_access_token');
  response.cookies.delete('spotify_refresh_token');
  response.cookies.delete('spotify_user');
  response.cookies.delete('spotify_code_verifier');
  response.cookies.delete('spotify_auth_state');
  response.cookies.delete('spotify_auth_redirect');

  return response;
}
