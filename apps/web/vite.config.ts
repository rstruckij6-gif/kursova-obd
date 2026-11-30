import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const demo = Boolean(process.env.VITE_DEMO);

export default defineConfig({
  plugins: [react()],
  base: demo ? process.env.DEMO_BASE ?? "/kursova-obd/" : "/",
  publicDir: demo ? "demo" : false,
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    proxy: { "/media": { target: "http://127.0.0.1:3001", changeOrigin: true }, "/api": { target: "http://127.0.0.1:3001", changeOrigin: true } },
  },
  build: { target: "es2022", sourcemap: false },
});
