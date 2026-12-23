import type { components, paths } from './schema';

export type HealthStatus = components['schemas']['HealthStatus'];
export type ReadinessStatus = components['schemas']['ReadinessStatus'];
export type FeatureFlagStatus = components['schemas']['FeatureFlagStatus'];
export type ApiPaths = paths;

export interface ApiClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  requestId?: string;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly requestId: string | undefined;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.requestId = options.requestId;
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json', ...extra };
    if (this.requestId) {
      headers['X-Request-ID'] = this.requestId;
    }
    return headers;
  }

  async getHealth(): Promise<HealthStatus> {
    const response = await this.fetchImpl(`${this.baseUrl}/healthz`, {
      headers: this.buildHeaders(),
    });
    if (!response.ok) {
      throw new Error(`API health check failed with status ${String(response.status)}`);
    }
    return (await response.json()) as HealthStatus;
  }

  async getReady(): Promise<ReadinessStatus> {
    const response = await this.fetchImpl(`${this.baseUrl}/readyz`, {
      headers: this.buildHeaders(),
    });
    if (!response.ok) {
      throw new Error(`API readiness check failed with status ${String(response.status)}`);
    }
    return (await response.json()) as ReadinessStatus;
  }

  async getFeatureFlag(flagKey: string, userId?: string): Promise<FeatureFlagStatus> {
    const query = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
    const response = await this.fetchImpl(
      `${this.baseUrl}/v1/feature-flags/${encodeURIComponent(flagKey)}${query}`,
      { headers: this.buildHeaders() },
    );
    if (!response.ok) {
      throw new Error(`Feature flag check failed with status ${String(response.status)}`);
    }
    return (await response.json()) as FeatureFlagStatus;
  }
}
