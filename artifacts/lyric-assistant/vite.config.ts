import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import type { Plugin } from "vite";

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? "/";

// The Replit preview proxy terminates WebSocket connections on a fixed timer
// (~3 s) regardless of data flow.  Vite's HMR client calls location.reload()
// after it reconnects from "server connection lost" polling mode, causing a
// visible page flash.  This plugin surgically removes that single reload call
// from the compiled @vite/client bundle while leaving all other HMR reloads
// (e.g. full-reload on file change) untouched.
function suppressWsDisconnectReload(): Plugin {
  return {
    name: "suppress-ws-disconnect-reload",
    transform(code, id) {
      if (!id.includes("@vite/client") && !id.includes("vite/dist/client")) {
        return null;
      }
      const patched = code.replace(
        /await waitForSuccessfulPing\(url\.href\);\s*location\.reload\(\);/,
        "await waitForSuccessfulPing(url.href); /* reload suppressed: Replit proxy WS timeout */",
      );
      if (patched === code) return null;
      return { code: patched, map: null };
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss({ optimize: false }),
    suppressWsDisconnectReload(),
    ...(process.env.NODE_ENV !== "production" && process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          // React core + Clerk + all React-dependent libs — grouped to prevent
          // circular chunk references (Rollup requires all react-importing modules
          // to be in the same output chunk as react itself)
          if (
            id.includes("/react-dom/") ||
            id.includes("/react/") ||
            id.includes("/scheduler/") ||
            id.includes("/@clerk/") ||
            id.includes("/react-hook-form/") ||
            id.includes("/@hookform/") ||
            id.includes("/react-resizable-panels/") ||
            id.includes("/react-day-picker/") ||
            id.includes("/react-icons/") ||
            id.includes("/wouter/") ||
            id.includes("/framer-motion/") ||
            id.includes("/next-themes/") ||
            id.includes("/sonner/") ||
            id.includes("/cmdk/") ||
            id.includes("/vaul/") ||
            id.includes("/embla-carousel") ||
            id.includes("/input-otp/")
          ) {
            return "vendor-react";
          }
          if (id.includes("/@tanstack/")) {
            return "vendor-tanstack";
          }
          if (id.includes("/@radix-ui/")) {
            return "vendor-radix";
          }
          if (id.includes("/lucide-react/")) {
            return "vendor-lucide";
          }
          // Return undefined for everything else — let Rollup place remaining
          // node_modules alongside the code that imports them, avoiding any
          // forced circular grouping between chunks.
          return undefined;
        },
      },
    },
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
