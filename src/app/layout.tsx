import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Paper Agent",
  description: "论文推荐与速览 Agent MVP"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
