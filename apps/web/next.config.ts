import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  transpilePackages: ['@resumeai/ui', '@resumeai/api-client'],
  reactStrictMode: true,
  poweredByHeader: false,
  // For forbidden(), which answers with status 403.
  experimental: { authInterrupts: true },
};

export default createNextIntlPlugin()(nextConfig);
