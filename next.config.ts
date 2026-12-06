import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/**": ["./data/index/**/*", "./data/persona/**/*", "./eval/results/**/*"],
    "/": ["./data/index/**/*", "./data/persona/**/*", "./eval/results/**/*"],
  },
};

export default nextConfig;
