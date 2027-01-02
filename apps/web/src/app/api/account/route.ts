import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { auth } from '@/lib/auth';
import { callAccountApi, errorResponse } from '@/lib/account-api';
import { sendAccountDeletedEmail } from '@/lib/email';
import { isSameOrigin } from '@/lib/same-origin';

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return errorResponse(translate('PageApiAccount.crossSite'), 403);
  }
  const body = (await req.json().catch(() => null)) as { confirmation?: unknown } | null;
  if (body?.confirmation !== 'DELETE') {
    return errorResponse(translate('PageApiAccount.typeDelete'), 400);
  }

  try {
    const session = await auth.api.getSession({ headers: req.headers });
    const response = await callAccountApi(req, '', {
      method: 'DELETE',
      body: { confirmation: 'DELETE' },
    });
    if (!session || !response) {
      return errorResponse(translate('PageApiAccount.sessionExpired'), 401);
    }
    if (!response.ok) {
      console.error(`Account deletion failed with status ${String(response.status)}`);
      return errorResponse(translate('PageApiAccount.deleteFailed'), 502);
    }
    // The account is already gone, so a mail failure must not be reported as a failed deletion.
    await sendAccountDeletedEmail(session.user.email).catch((error: unknown) => {
      console.error('Account deletion email failed', error);
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Account deletion failed', error);
    return errorResponse(translate('PageApiAccount.deleteFailed'), 502);
  }
}
