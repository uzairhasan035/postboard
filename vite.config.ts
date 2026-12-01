import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The client lives in client/ (same layout as the Muse original); the built
// site is emitted to dist/, which firebase.json points Firebase Hosting at
// (build "npm run build", public "dist").
export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
