import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ToolChecker } from "@/components/tool-checker";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Crossfade",
  description: "TIDAL upload formatter and quality control tool for RED",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ToolChecker>{children}</ToolChecker>
      </body>
    </html>
  );
}
