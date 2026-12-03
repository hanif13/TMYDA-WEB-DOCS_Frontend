import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "react-hot-toast";
import { Providers } from "@/components/Providers";
import NextTopLoader from 'nextjs-toploader';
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
  title: { default: "Fityatulhaq Management", template: "%s | Fityatulhaq Management" },
  description: "ระบบบริหารจัดการเอกสาร โครงการ และสมาชิกของฟิตยะตุลฮัก",
  applicationName: "Fityatulhaq",
  // iPhone/iPad: "Add to Home Screen" opens full screen without Safari's bars
  appleWebApp: { capable: true, title: "Fityatulhaq", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f9fafb",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        <Providers>
          <NextTopLoader color="#2563eb" showSpinner={false} />
          {children}
          <Toaster position="top-right" />
        </Providers>
      </body>
    </html>
  );
}
