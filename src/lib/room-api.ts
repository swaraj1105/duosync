import { refreshBrowserAccessToken } from '@/lib/spotify';

interface ApiErrorBody {
  error?: string;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return typeof value === 'object'
    && value !== null
    && 'error' in value
    && (typeof value.error === 'string' || value.error === undefined);
}

export async function roomApiRequest<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const request: RequestInit = {
    ...init,
    headers,
    cache: 'no-store',
  };
  let response = await fetch(path, request);
  if (response.status === 401 && typeof document !== 'undefined') {
    try {
      headers.set('Authorization', `Bearer ${await refreshBrowserAccessToken()}`);
      response = await fetch(path, request);
    } catch {
      throw new Error('Your Spotify session expired. Reconnect Spotify and try again.');
    }
  }
  let responseBody: unknown = null;
  try {
    responseBody = await response.json();
  } catch {
    if (response.ok) throw new Error('The room server returned an invalid response.');
  }

  if (!response.ok) {
    const message = isApiErrorBody(responseBody) && responseBody.error
      ? responseBody.error
      : 'The room request failed. Please try again.';
    throw new Error(message);
  }

  return responseBody as T;
}
