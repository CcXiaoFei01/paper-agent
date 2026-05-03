import type { Metadata } from "next";
import { Suspense } from "react";
import { NavigationProgressProvider } from "@/components/navigation-progress";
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
      <body>
        <Suspense fallback={children}>
          <NavigationProgressProvider>{children}</NavigationProgressProvider>
        </Suspense>
      </body>
    </html>
  );
}
