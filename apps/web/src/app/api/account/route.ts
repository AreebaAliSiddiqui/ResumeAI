import { auth } from '@/lib/auth';
import { callAccountApi, errorResponse } from '@/lib/account-api';
import { sendAccountDeletedEmail } from '@/lib/email';
import { isSameOrigin } from '@/lib/same-origin';

export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) {
    return errorResponse('Cross-site request rejected.', 403);
  }
  const body = (await req.json().catch(() => null)) as { confirmation?: unknown } | null;
  if (body?.confirmation !== 'DELETE') {
    return errorResponse('Type DELETE to confirm account deletion.', 400);
  }

  try {
    const session = await auth.api.getSession({ headers: req.headers });
    const response = await callAccountApi(req, '', {
      method: 'DELETE',
      body: { confirmation: 'DELETE' },
    });
    if (!session || !response) {
      return errorResponse('Your session has expired. Sign in and try again.', 401);
    }
    if (!response.ok) {
      console.error(`Account deletion failed with status ${String(response.status)}`);
      return errorResponse('Your account could not be deleted. Please try again.', 502);
    }
    // The account is already gone, so a mail failure must not be reported as a failed deletion.
    await sendAccountDeletedEmail(session.user.email).catch((error: unknown) => {
      console.error('Account deletion email failed', error);
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Account deletion failed', error);
    return errorResponse('Your account could not be deleted. Please try again.', 502);
  }
}
