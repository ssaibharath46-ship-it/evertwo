import "./globals.css";
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "http://localhost:3000";
export const metadata = {
  metadataBase: new URL(site),
  title: "Evertwo — a private space for two",
  description: "Chat, calls, memories, live map and more — just for the two of you.",
  openGraph: { title: "Evertwo", description: "A private space for two.", siteName: "Evertwo", type: "website" },
  twitter: { card: "summary_large_image", title: "Evertwo", description: "A private space for two." },
};
export default function RootLayout({ children }) {
  return (<html lang="en"><head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <meta name="theme-color" content="#0b0408" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Evertwo" />
      </head><body>{children}</body></html>);
}
