import { headers } from 'next/headers';
import { forbidden } from 'next/navigation';

import { auth } from './auth';

/** Answers with status 403 unless the session belongs to an admin. */
export async function requireAdmin(): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user.role !== 'admin') forbidden();
}
