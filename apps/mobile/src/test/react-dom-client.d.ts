// Bare for testharnessen (`renderHook.ts`): mobil har `react-dom` 19 (via expo) men ikke typene.
declare module "react-dom/client" {
  import type { ReactNode } from "react";
  export interface Root {
    render(children: ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element): Root;
}
