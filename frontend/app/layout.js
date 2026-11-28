import "@fontsource/cormorant-garamond/400.css";
import "@fontsource/cormorant-garamond/400-italic.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/600-italic.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import "./globals.css";

export const metadata = {
  title: { default: "Voithos · Say it once. Help is on the way.", template: "%s · Voithos" },
  description:
    "A bedside voice assistant for people with limited mobility. Speak a need; Claude sorts it by urgency; the caregiver dashboard, family, or the room itself responds.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#050506",
  colorScheme: "dark",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      style={{
        "--font-display": '"Cormorant Garamond", Georgia, serif',
        "--font-ui": '"DM Sans", system-ui, sans-serif',
        "--font-mono": '"DM Mono", "Fira Code", monospace',
      }}
    >
      <head>
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
