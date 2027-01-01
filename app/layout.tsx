import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Fredoka, Lilita_One } from "next/font/google";
import { PwaRegister } from "@/components/pwa-register";
import { SoundProvider } from "@/components/sound-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { VillageBackdrop } from "@/components/village-backdrop";
import "./globals.css";

const lilitaOne = Lilita_One({
  variable: "--font-lilita-one",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "CLIMB — Plan 100 marks. Earn your height.",
  description:
    "Plan daily tasks totaling 100 marks, score your progress, earn coins, build streaks, and climb with friends.",
  applicationName: "CLIMB",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CLIMB",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#6bc037" },
    { media: "(prefers-color-scheme: dark)", color: "#1d3a23" },
  ],
};

// Runs before paint to apply stored light/dark override with zero FOUC.
const THEME_INIT_SCRIPT = `(function(){try{var m=document.querySelector('meta[name="color-scheme"]');if(!m)return;var s=localStorage.getItem("color-scheme");m.content=(s==="light"||s==="dark")?s:"light dark";}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${lilitaOne.variable} ${fredoka.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="relative min-h-full flex flex-col overflow-x-clip">
        <VillageBackdrop />
        <PwaRegister />
        <ThemeProvider>
          <SoundProvider>
            <div className="relative z-10 flex min-h-dvh flex-1 flex-col">
              {children}
            </div>
          </SoundProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
