export default function manifest() {
  return {
    name: "Evertwo", short_name: "Evertwo", description: "A private space for two",
    start_url: "/", display: "standalone", orientation: "portrait",
    background_color: "#0b0408", theme_color: "#0b0408",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
