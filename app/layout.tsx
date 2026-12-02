import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MUJABOT — AI Image Studio",
  description: "Deskripsikan dan edit gambar dengan bantuan AI.",
  applicationName: "MUJABOT"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
