import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";

/**
 * Minimal renderHook for mobil-hookene i vitest (node), uten nye pakker (runde 40 RETUR 2,
 * 2026-12-05). Hooket rendres av `react-dom/client` (samme React 19 som appen) i en stub-container
 * — komponenten returnerer `null`, så ingen DOM trengs utover det React leser ved montering.
 * Avhengigheter som `react-native`, tRPC og SQLite mockes i testfila. Importeres aldri av
 * produksjonskode, så den havner ikke i Metro-bundelen.
 */
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
if (g.window === undefined) g.window = globalThis;

function stubContainer(): unknown {
  const noop = () => {};
  const dokument: Record<string, unknown> = { nodeType: 9, addEventListener: noop, removeEventListener: noop };
  dokument.defaultView = { document: dokument, HTMLIFrameElement: class {} };
  return {
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    ownerDocument: dokument,
    addEventListener: noop,
    removeEventListener: noop,
    childNodes: [],
    firstChild: null,
    appendChild: noop,
    removeChild: noop,
  };
}

export interface HookResultat<T> {
  result: { readonly current: T };
  rerender: () => Promise<void>;
  unmount: () => Promise<void>;
}

export async function renderHook<T>(bruk: () => T): Promise<HookResultat<T>> {
  const ref: { current: T | undefined } = { current: undefined };
  function Vert(): null {
    ref.current = bruk();
    return null;
  }
  const root: Root = createRoot(stubContainer() as Element);
  await act(async () => root.render(createElement(Vert)));
  return {
    result: {
      get current() {
        return ref.current as T;
      },
    },
    rerender: () => act(async () => root.render(createElement(Vert))),
    unmount: () => act(async () => root.unmount()),
  };
}

export { act };
