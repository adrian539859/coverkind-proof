import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://coverkind-proof.adrianc.pro"),
  title: "CoverKind Proof — Makeup, with receipts",
  description:
    "A makeup fitting room that helps you find the lightest look that still feels like you.",
  applicationName: "CoverKind Proof",
  keywords: [
    "YouCam API",
    "makeup virtual try-on",
    "skin analysis",
    "coverage audit",
    "beauty retail",
  ],
  openGraph: {
    title: "CoverKind Proof",
    description: "Choose your focus. Compare four looks. Find your lightest match.",
    type: "website",
    images: [
      {
        url: "/coverkind-cover-1500x1000.jpg",
        width: 1500,
        height: 1000,
        alt: "CoverKind Proof comparing Mina's Bare and Veil looks",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "CoverKind Proof",
    description: "Choose your focus. Compare four looks. Find your lightest match.",
    images: ["/coverkind-cover-1500x1000.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#f4f0e8",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
