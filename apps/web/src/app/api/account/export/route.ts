import { callAccountApi, errorResponse } from '@/lib/account-api';
import { isSameOrigin } from '@/lib/same-origin';

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return errorResponse('Cross-site request rejected.', 403);
  }
  try {
    const response = await callAccountApi(req, '/export', { method: 'POST' });
    if (!response) {
      return errorResponse('Your session has expired. Sign in and try again.', 401);
    }
    if (!response.ok) {
      console.error(`Data export request failed with status ${String(response.status)}`);
      return errorResponse('Your export could not be requested. Please try again.', 502);
    }
    return Response.json(await response.json(), { status: 202 });
  } catch (error) {
    console.error('Data export request failed', error);
    return errorResponse('Your export could not be requested. Please try again.', 502);
  }
}
