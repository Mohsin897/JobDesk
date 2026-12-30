import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:5199" } },
  // The API serves the built portal, so one command runs everything.
  build: { outDir: "../src/JobDesk.Api/wwwroot", emptyOutDir: true },
});
