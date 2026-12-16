import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Frontier Jobs", template: "%s · Frontier Jobs" },
  description: "Verified opportunities for Women into Frontier Tech Fellows.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#4c2fd8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <a href="#main" className="skip-link">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
