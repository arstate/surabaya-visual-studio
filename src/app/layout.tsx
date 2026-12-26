import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Surabaya Visual Studio — Ruang Kerja Konten @surabaya",
  description:
    "Ruang kerja lokal Bidang IKP Diskominfo Kota Surabaya untuk menyusun brief, memeriksa draf visual, memantau isu netral, dan ruang review konten @surabaya.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${jakarta.variable} ${jetbrains.variable}`}>
      <body className="font-sans antialiased bg-[#F2EFEA] text-[#141414] min-h-screen lg:h-dvh lg:min-h-0 lg:overflow-hidden">
        {children}
      </body>
    </html>
  );
}
