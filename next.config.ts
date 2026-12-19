import type { NextConfig } from "next";

const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (publicKey && !publicKey.startsWith("sb_publishable_")) {
  throw new Error("KUMO requiere la clave pública sb_publishable_ de Supabase. No uses claves secretas.");
}

const config: NextConfig = {
  output: "export",
  ...(process.env.KUMO_UI_TEST === "1" ? { distDir: ".kumo-test" } : {}),
  trailingSlash: true,
  images: { unoptimized: true },
  devIndicators: false,
  turbopack: { root: process.cwd() },
};

export default config;

