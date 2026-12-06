import "./globals.css";
export const metadata = { title: "Evertwo", description: "A private space for two." };
export default function RootLayout({ children }) {
  return (<html lang="en"><head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <meta name="theme-color" content="#0b0408" />
      </head><body>{children}</body></html>);
}
