import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { SwRegister } from "@/components/sw-register";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

const themeScript = `
try {
  var t = localStorage.getItem("b2b-theme");
  var root = document.documentElement;
  if (t === "light") root.classList.remove("dark");
  else root.classList.add("dark");
} catch (e) {}
`;

export const metadata: Metadata = {
  title: "B2B Plan",
  description: "Slobodan Eric’s Burj2Burj half marathon and fat-loss plan.",
  applicationName: "B2B Plan",
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "B2B Plan",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#121714" },
    { media: "(prefers-color-scheme: light)", color: "#f4f0e6" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${outfit.variable} ${fraunces.variable}`} suppressHydrationWarning>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
