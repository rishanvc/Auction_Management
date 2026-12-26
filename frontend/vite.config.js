import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the Python API runs on port 8000; in production FastAPI serves this build.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
