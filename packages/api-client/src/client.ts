import type { components, paths } from './schema';

export type HealthStatus = components['schemas']['HealthStatus'];
export type ApiPaths = paths;

export interface ApiClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async getHealth(): Promise<HealthStatus> {
    const response = await this.fetchImpl(`${this.baseUrl}/healthz`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`API health check failed with status ${String(response.status)}`);
    }
    return (await response.json()) as HealthStatus;
  }
}
