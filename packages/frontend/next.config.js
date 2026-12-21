/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: require("node:path").resolve(__dirname, "../.."),
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { cpus: 2 },
  transpilePackages: ["@chatverse/shared"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=(self)",
          },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
  images: {
    domains: ["localhost"],
  },
};

module.exports = nextConfig;
