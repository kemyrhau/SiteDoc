"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * Modal-mal (Kenneth 2026-11-28 «6.ja. Ta utgangspunkt i en av kodens større modaler. Modalen må
 * ikke skjules under vinduet. Hvis noe informasjon i modalen er større enn vinduet i bredde eller
 * lengde, benytt scroll»). Utgangspunkt: `RedigerRadModal` (`max-w-4xl max-h-[90vh]`, eneste modal
 * som allerede holdt seg innenfor vinduet og rullet). Regel: `ui-standarder.md` § Modalstørrelse.
 */
export type ModalStorrelse = "liten" | "middels" | "stor" | "ekstraStor";

/** Bredde pr. størrelse. `middels` = `max-w-lg`, samme som før malen (alle kallere uten `storrelse`). */
export const MODAL_BREDDE: Record<ModalStorrelse, string> = {
  liten: "max-w-md",
  middels: "max-w-lg",
  stor: "max-w-2xl",
  ekstraStor: "max-w-5xl",
};

/** Høyden følger innholdet, men aldri høyere enn vinduet med marg (dvh = synlig flate på mobil). */
export const MODAL_MAKS_HOYDE = "max-h-[min(85vh,calc(100dvh-2rem))]";
/** Bredden aldri bredere enn vinduet med 1 rem marg på hver side (også mobil-web). */
export const MODAL_VINDU_BREDDE = "w-[calc(100vw-2rem)]";

/**
 * Klassene på `<dialog>`. `className` med `max-w-*` / `max-h-*` overstyrer malen (T7-5b-fiks: i
 * Tailwind taper en senere arbitrary value mot en tidligere standard utility, så malens klasse
 * legges bare til når kalleren ikke selv har en). `open:flex` — ikke `flex`: en lukket `<dialog>`
 * med `display:flex` ville vises.
 */
export function modalKlasser(className: string, storrelse: ModalStorrelse): string {
  const bredde = /\bmax-w-/.test(className) ? "" : ` ${MODAL_BREDDE[storrelse]}`;
  const hoyde = /\bmax-h-/.test(className) ? "" : ` ${MODAL_MAKS_HOYDE}`;
  return `${MODAL_VINDU_BREDDE} ${className}${bredde}${hoyde} flex-col overflow-hidden open:flex rounded-lg border-0 p-0 shadow-xl backdrop:bg-black/50`;
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  /** Bredde fra malen. Standard `middels` (= bredden før malen). `className` med `max-w-*` vinner. */
  storrelse?: ModalStorrelse;
  /** Knapperaden. Står fast nederst mens midtfeltet ruller. Udefinert = ingen fast rad (som før). */
  bunn?: ReactNode;
  // T7-5b-3 (2026-05-17): klikk på backdrop (utenfor dialog-innhold)
  // kaller onClose. Default false for bakover-kompatibilitet.
  lukkVedBackdropKlikk?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  className = "",
  storrelse = "middels",
  bunn,
  lukkVedBackdropKlikk = false,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      dialog.showModal();
    } else {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={
        lukkVedBackdropKlikk
          ? (e) => {
              if (e.target === dialogRef.current) onClose();
            }
          : undefined
      }
      suppressHydrationWarning
      className={modalKlasser(className, storrelse)}
    >
      {/* Tittel står fast øverst. Avstanden til innholdet (16 px, som før malen) deles pb-2 + pt-2,
          så innhold med negativ toppmarg (`-m-2` i RedigerRadModal, `-mt-2` i HentFraArkivModal)
          ikke klippes av midtfeltets rulling. */}
      <div data-modal-tittel="" className="flex shrink-0 items-center justify-between px-6 pb-2 pt-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      {/* Midtfeltet ruller loddrett og vannrett når innholdet er større enn plassen. */}
      <div data-modal-innhold="" className={`min-h-0 flex-1 overflow-auto px-6 pt-2 ${bunn ? "pb-4" : "pb-6"}`}>
        {children}
      </div>
      {bunn && (
        <div
          data-modal-bunn=""
          className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-100 px-6 py-4"
        >
          {bunn}
        </div>
      )}
    </dialog>
  );
}
