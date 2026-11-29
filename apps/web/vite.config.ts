import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Load root .env variables (including VITE_API_URL) from the monorepo root.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "../../",
  server: {
    port: 5173,
    strictPort: true,
  },
});
