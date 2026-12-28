import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function chunkOf(id: string): string | undefined {
  if (!id.includes("node_modules")) return undefined;
  if (id.includes("node_modules/echarts") || id.includes("node_modules/zrender")) return "charts";
  if (
    id.includes("@heroui") ||
    id.includes("@react-aria") ||
    id.includes("@react-stately") ||
    id.includes("framer-motion") ||
    id.includes("@react-types") ||
    id.includes("tailwind-variants")
  ) {
    return "heroui";
  }
  if (
    id.includes("node_modules/react/") ||
    id.includes("node_modules/react-dom/") ||
    id.includes("node_modules/react-router") ||
    id.includes("node_modules/scheduler/")
  ) {
    return "react-vendor";
  }
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: chunkOf,
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
