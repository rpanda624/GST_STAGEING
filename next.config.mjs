/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  devIndicators: false,
  experimental: {
    optimizePackageImports: ['@mui/material', '@tanstack/react-table'],
  },
  allowedDevOrigins: [
    '192.168.1.35',
    '192.168.1.41',
    '192.168.29.42',
    'localhost',
    '127.0.0.1',
    '*.trycloudflare.com',
  ],
  async redirects() {
    return [
      {
        source: '/',
        destination: '/payment-details',
        permanent: false,
      },
      {
        source: '/en',
        destination: '/payment-details',
        permanent: false,
      },
      {
        source: '/admin/users',
        destination: '/admin-settings',
        permanent: false,
      },
      {
        source: '/react-table',
        destination: '/payment-details',
        permanent: false,
      },
      {
        source: '/dashboards/crm',
        destination: '/dashboard',
        permanent: false,
      },
      {
        source: '/en/dashboards/crm',
        destination: '/dashboard',
        permanent: false,
      },
      {
        source: '/en/react-table',
        destination: '/payment-details',
        permanent: false,
      },
      {
        source: '/en/:path*',
        destination: '/:path*',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return {
      fallback: [
        {
          source: '/:path*',
          destination: '/en/:path*',
        },
      ],
    };
  },
};

export default nextConfig;
