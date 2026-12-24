import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@resumeai/ui', '@resumeai/api-client'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
