/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The API host is never hardcoded. In dev, /api is proxied to API_PROXY_TARGET
// (see .env.example). In production the app is served from the same origin as the API.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.API_PROXY_TARGET;
  if (!target && mode === "development") {
    console.warn("API_PROXY_TARGET is not set; /api requests will not be proxied. See web/.env.example.");
  }
  return {
    plugins: [react()],
    server: {
      host: true,
      port: Number(env.WEB_PORT) || undefined,
      proxy: target ? { "/api": { target, changeOrigin: true } } : undefined,
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test-setup.ts"],
      globals: true,
    },
  };
});
