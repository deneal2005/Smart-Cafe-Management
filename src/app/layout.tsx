import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/schibsted-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import { Providers } from "@/components/providers";

const platformName = process.env.PLATFORM_NAME ?? "Regulars";

export const metadata: Metadata = {
  title: { default: platformName, template: `%s · ${platformName}` },
  description: "Table portal, loyalty, reservations and guest CRM that turn first-time diners into regulars.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6f6f4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
