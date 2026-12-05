import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const mono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Wickless — perpetuals without a liquidation cliff",
  description:
    "Leveraged perpetuals on Solana where a price band you choose replaces the liquidation price. Positions de-lever through the band and re-lever if price recovers.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} h-full`}>
      <body className="min-h-full font-sans text-[14px] text-fg">{children}</body>
    </html>
  );
}
