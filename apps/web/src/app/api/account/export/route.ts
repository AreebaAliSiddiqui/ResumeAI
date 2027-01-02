import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { callAccountApi, errorResponse } from '@/lib/account-api';
import { isSameOrigin } from '@/lib/same-origin';

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return errorResponse(translate('PageApiAccount.crossSite'), 403);
  }
  try {
    const response = await callAccountApi(req, '/export', { method: 'POST' });
    if (!response) {
      return errorResponse(translate('PageApiAccount.sessionExpired'), 401);
    }
    if (!response.ok) {
      console.error(`Data export request failed with status ${String(response.status)}`);
      return errorResponse(translate('PageApiAccount.exportFailed'), 502);
    }
    return Response.json(await response.json(), { status: 202 });
  } catch (error) {
    console.error('Data export request failed', error);
    return errorResponse(translate('PageApiAccount.exportFailed'), 502);
  }
}
