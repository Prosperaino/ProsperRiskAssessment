import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@pra/shared'],
  // No rewrites: the client talks to the API server directly. The dev rewrite
  // truncates request bodies at 10 MB which broke uploads of larger PDFs.
};

export default nextConfig;
