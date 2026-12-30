/**
 * Copyright (c) 2026 João Vitor de Lima Pellegrini Braga. All rights reserved.
 * This software is the confidential and proprietary information of João Vitor de Lima Pellegrini Braga.
 * System: HidroCare
 */

import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "HidroCare | Balanço Hídrico Clínico UTI",
  description: "Sistema clínico responsivo para acompanhamento de balanço hídrico e gestão de pacientes.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}>
      <body className="font-sans antialiased bg-canvas text-slate-900 flex flex-col min-h-screen">
        <div className="flex-1 flex flex-col">{children}</div>
        <footer className="w-full py-3.5 px-4 mt-auto border-t border-slate-200/85 bg-white/80 text-center text-xs text-slate-500 print:hidden">
          &copy; {new Date().getFullYear()} HidroCare. Todos os direitos reservados. Desenvolvido por João Vitor Braga.
        </footer>
      </body>
    </html>
  );
}
