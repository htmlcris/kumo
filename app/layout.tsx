import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource-variable/archivo/standard.css";
import "./globals.css";

const title = "KUMO";
const description = "Explora las camisetas, sudaderas y calentadores de KUMO. Añade tus prendas al carrito y prepara tu pedido por WhatsApp.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title, description,
  icons: { icon: "/spider.svg" },
  openGraph: { title, description, type: "website", images: ["/campana.webp"] },
  other: { "page-type": "product", "site-kind": "other" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" data-type="product" data-motion="on" data-radius="sharp" data-buttons="arrow">
      <head>
        <meta name="theme-color" content="#ffffff" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
      </head>
      <body suppressHydrationWarning>
        <a className="skip-link" href="#contenido">Saltar al contenido</a>
        {children}
        <Script type="module" crossOrigin="anonymous" src="/assets/motion/motion.js" />
      </body>
    </html>
  );
}

