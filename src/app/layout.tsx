import type { Metadata } from "next";
import { Fraunces, Space_Grotesk } from "next/font/google";
import "./globals.css";
import AppToaster from "@/components/AppToaster";
import DiscordBotWarningModal from "@/components/DiscordBotWarningModal";
import AuthFetchProvider from "@/components/AuthFetchProvider";
import MaintenanceBanner from "@/components/MaintenanceBanner";
import ThemeProvider from "@/components/ThemeProvider";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ticket Ops",
  description: "Internal dashboard for managing support tickets",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-title" content="Ticket" />
      </head>
      <body className={`${spaceGrotesk.variable} ${fraunces.variable} antialiased`}>
        <ThemeProvider>
          <AuthFetchProvider />
          <MaintenanceBanner />
          {children}
          <DiscordBotWarningModal />
          <AppToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
