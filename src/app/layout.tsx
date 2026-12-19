import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PitchSight — Matchday Probability Ledger",
  description:
    "Sample football probability app using historical match data as context/training data with the Gemini Decision Model API across 84 hardcoded betting markets.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
