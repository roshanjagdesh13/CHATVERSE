import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CHATVERSE - Where Conversations Come Alive",
  description:
    "AI-Powered Real-Time Interactive Social Messaging & Cartoon Gaming Platform",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
