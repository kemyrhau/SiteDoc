import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// CI (2026-12-08): tidstestene (firmaets 07:00–16:00, «i dag», dagsgrenser) er skrevet i norsk tid.
// GitHub-runneren går i UTC og ga 5 feil som aldri viste seg lokalt (Oslo). Tidssonen settes her —
// ikke i workflow-fila — så `pnpm test` gir samme svar lokalt og i CI. `test.env` tar arbeiderne.
const TIDSSONE = "Europe/Oslo";
process.env.TZ = TIDSSONE;

/**
 * Minimal vitest-oppsett for web. `@vitejs/plugin-react` gir automatisk
 * JSX-runtime slik at testen kan importere komponent-moduler som evaluerer
 * lucide-ikoner (JSX) på modulnivå (filene importerer ikke React selv — Next
 * auto-injiserer). Node-miljø: dekningstesten leser filsystem + rene rutelister,
 * ingen DOM. `@`-alias speiler tsconfig.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    env: { TZ: TIDSSONE },
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
