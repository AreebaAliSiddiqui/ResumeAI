import type { ApiClient } from '@resumeai/api-client';

export async function isEnabled(
  client: Pick<ApiClient, 'getFeatureFlag'>,
  flagKey: string,
  userId?: string,
): Promise<boolean> {
  try {
    const status = await client.getFeatureFlag(flagKey, userId);
    return status.enabled;
  } catch {
    return false;
  }
}
