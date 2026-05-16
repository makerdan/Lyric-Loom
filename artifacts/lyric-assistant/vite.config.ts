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
    chunkSizeWarningLimit: 300,
    rollupOptions: {
      onwarn(warning, defaultHandler) {
        if (
          warning.code === "SOURCEMAP_ERROR" &&
          warning.message.includes("suppress-ws-disconnect-reload")
        ) {
          return;
        }
        defaultHandler(warning);
      },
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          // Extract the true package name by taking the segment after the
          // *last* node_modules/ in the path.  This is pnpm-safe: pnpm's
          // virtual store embeds paths like
          //   .pnpm/@clerk+react@5.x/node_modules/@clerk/react/...
          // so a simple id.includes("/@clerk/") check would also match
          // react-dom installed *inside* @clerk's virtual subtree, creating a
          // circular chunk edge.  Using the last segment avoids that.
          const afterLast = id.split("/node_modules/").at(-1) ?? "";
          const parts = afterLast.split("/");
          const pkg = parts[0]?.startsWith("@")
            ? `${parts[0]}/${parts[1] ?? ""}`
            : (parts[0] ?? "");

          // React runtime only — keeps this chunk under 300 kB
          if (pkg === "react" || pkg === "react-dom" || pkg === "scheduler") {
            return "vendor-react";
          }
          // Clerk auth library in its own chunk
          if (pkg.startsWith("@clerk/")) return "vendor-clerk";
          if (pkg.startsWith("@tanstack/")) return "vendor-tanstack";
          if (pkg.startsWith("@radix-ui/")) return "vendor-radix";
          if (pkg === "lucide-react") return "vendor-lucide";
          // Everything else: let Rollup co-locate with its importers
          return undefined;
        },
      },
    },
  },
  server: {
    // Port ownership: lyric-assistant owns 22361.
    // The dev script hardcodes PORT=22361 so this is almost always free.
    // strictPort is intentionally false: if the port is momentarily taken
    // (e.g. previous process still releasing), Vite picks the next free one
    // and stays up rather than crashing and triggering the watchdog.
    // To change this port, update the "dev" script in package.json too.
    port,
    strictPort: false,
    host: "0.0.0.0",
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    fs: {
      strict: true,
    },
  },
  worker: {
    // Web Workers inlined via `new Worker(new URL(..., import.meta.url))` must
    // be bundled as ES modules when the build uses manualChunks (code-splitting).
    // Vite defaults to "iife" for workers, which Rollup rejects with
    // "Invalid value 'iife' for option worker.format" in that scenario.
    format: "es",
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
