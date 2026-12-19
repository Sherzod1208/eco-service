import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { getLang } from "@/lib/i18n/server";
import { supabasePublicConfig } from "@/lib/supabase/public-config";
import "./globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin", "cyrillic"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "ECO SERVICE", template: "%s · ECO SERVICE" },
  description: "Chiqindini eshigingizdan olib ketamiz",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/logo.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "ECO SERVICE", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#102C25" },
    { media: "(prefers-color-scheme: dark)", color: "#07140f" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${manrope.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full font-sans">
        <script
          // Public Supabase config for the browser client (see public-config.ts).
          dangerouslySetInnerHTML={{
            __html: `window.__ECO_SUPABASE__=${JSON.stringify(supabasePublicConfig()).replace(/</g, "\\u003c")}`,
          }}
        />
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
          <Toaster richColors position="top-center" closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
