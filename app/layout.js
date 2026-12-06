import "./globals.css";
export const metadata = { title: "Evertwo", description: "A private space for two." };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
