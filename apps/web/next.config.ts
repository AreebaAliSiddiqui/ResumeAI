import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@resumeai/ui', '@resumeai/api-client'],
  reactStrictMode: true,
  poweredByHeader: false,
  // For forbidden(), which answers with status 403.
  experimental: { authInterrupts: true },
};

export default nextConfig;
