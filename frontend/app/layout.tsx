import type { Metadata } from "next";
import "./globals.css";
import "./interactions.css";
import { AuthProvider } from "@/context/AuthContext";
import ThemeInitializer from "@/components/settings/ThemeInitializer";

export const metadata: Metadata = {
  title: "Studyflow",
  description: "A thoughtful workspace for your courses, notes and goals.",
};

export default function RootLayout({ children, }: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <AuthProvider>
          <ThemeInitializer />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
