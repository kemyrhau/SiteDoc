"use client";

/**
 * Delt kilde for hovedsidebar-elementene + gating-logikken (G1–G12).
 *
 * Både NavSidebar og mobil-web-hamburgeren filtrerer elementene herfra
 * med nøyaktig samme regler, så de to flatene ikke kan divergere.
 * Arrays og filter-predikatet ligger ett sted.
 */

import type { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardCheck,
  ClipboardList,
  ListTodo,
  Map,
  Box,
  Image,
  FolderOpen,
  Settings,
  Columns2,
  BarChart3,
  FileSearch,
  ShieldCheck,
  ShieldAlert,
  FileCheck,
  HardHat,
  Clock,
  Truck,
  Package,
  Contact,
  Trash2,
} from "lucide-react";
import { useProsjekt } from "@/kontekst/prosjekt-kontekst";
import { useByggeplass } from "@/kontekst/byggeplass-kontekst";
import { trpc } from "@/lib/trpc";
import type { Seksjon } from "@/kontekst/navigasjon-kontekst";
import type { Permission } from "@sitedoc/shared";
import { skjulFirmaModulForGjest } from "@sitedoc/shared";
import { type ModulNavn } from "@/lib/modul-farger";

// Modul-eierskap per sidebar-element (B3): kun disse får fargeaksent
// når den tilsvarende modulen er aktiv. Andre elementer beholder default
// hvit-stil selv på modul-rute.
export const MODUL_EIERSKAP: Partial<Record<Seksjon, ModulNavn>> = {
  timer: "timer",
  "mine-timer": "timer",
  maskin: "maskin",
  vareforbruk: "varelager",
};

export interface SidebarElement {
  id: Seksjon;
  labelKey: string;
  ikon: JSX.Element;
  kreverProsjekt: boolean;
  tillatelse?: Permission;
  kreverIfc?: boolean;
  kreverModul?: string;
  kreverGruppemodul?: string;
  kreverFirmaModul?: "maskin" | "timer" | "varelager"; // Midlertidig flagg per Organization.har<X>Modul — erstattes av OrganizationModule i Fase 0
}

export const hovedelementer: SidebarElement[] = [
  {
    id: "dashbord",
    labelKey: "nav.dashbord",
    ikon: <LayoutDashboard className="h-5 w-5" />,
    kreverProsjekt: false,
  },
  {
    id: "sjekklister",
    labelKey: "nav.sjekklister",
    ikon: <ClipboardCheck className="h-5 w-5" />,
    kreverProsjekt: true,
    // Fundament, ikke gruppemodul (Kenneth-vedtak 2026-08-28): sjekklister er alltid
    // en del av prosjektet. Gates ikke lenger på ProjectGroup.modules (ledd 6).
  },
  {
    id: "oppgaver",
    labelKey: "nav.oppgaver",
    ikon: <ListTodo className="h-5 w-5" />,
    kreverProsjekt: true,
    // Fundament, ikke gruppemodul (Kenneth-vedtak 2026-08-28) — se sjekklister over.
  },
  {
    id: "hms",
    labelKey: "nav.hms",
    ikon: <ShieldAlert className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "hms-avvik",
  },
  {
    // Godkjenning (godkjenning-modul-utredning.md § 8 rad 1): egen dokumenttype, egen side —
    // sakene er tatt ut av Oppgaver. Modulens ikon (`FileCheck`, PROSJEKT_MODULER).
    id: "godkjenning",
    labelKey: "nav.godkjenning",
    ikon: <FileCheck className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "godkjenning",
  },
  // Maler er tilgjengelig via Innstillinger → Oppgavemaler / Sjekklistemaler
  {
    id: "tegninger",
    labelKey: "nav.tegninger",
    ikon: <Map className="h-5 w-5" />,
    kreverProsjekt: true,
    // Fundament, ikke gruppemodul (Kenneth-vedtak 2026-08-28) — se sjekklister over.
    // 3D under er ekte tilvalg og beholder sin kreverGruppemodul.
  },
  {
    id: "3d-visning",
    labelKey: "nav.3d",
    ikon: <Box className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverIfc: true,
    kreverGruppemodul: "3d",
  },
  {
    id: "tegning-3d",
    labelKey: "nav.tegning3d",
    ikon: <Columns2 className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverIfc: true,
  },
  {
    id: "bilder",
    labelKey: "nav.bilder",
    ikon: <Image className="h-5 w-5" />,
    kreverProsjekt: true,
  },
  {
    id: "mapper",
    labelKey: "nav.mapper",
    ikon: <FolderOpen className="h-5 w-5" />,
    kreverProsjekt: true,
  },
  {
    id: "kontrollplan",
    labelKey: "nav.kontrollplan",
    ikon: <ClipboardList className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "kontrollplan",
  },
  {
    id: "okonomi",
    labelKey: "nav.okonomi",
    ikon: <BarChart3 className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "okonomi",
  },
  {
    id: "sok",
    labelKey: "nav.sok",
    ikon: <FileSearch className="h-5 w-5" />,
    kreverProsjekt: true,
  },
  {
    id: "psi",
    labelKey: "nav.psi",
    ikon: <ShieldCheck className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "psi",
  },
  {
    id: "mannskap",
    labelKey: "nav.mannskap",
    ikon: <HardHat className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverModul: "psi",
  },
  {
    id: "mine-timer",
    labelKey: "nav.timerMine",
    ikon: <BarChart3 className="h-5 w-5" />,
    kreverProsjekt: false,
    kreverFirmaModul: "timer",
  },
  {
    id: "timer",
    labelKey: "nav.timer",
    ikon: <Clock className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverFirmaModul: "timer",
  },
  {
    id: "vareforbruk",
    labelKey: "nav.vareforbruk",
    ikon: <Package className="h-5 w-5" />,
    kreverProsjekt: true,
    kreverFirmaModul: "varelager",
  },
  {
    id: "papirkurv",
    labelKey: "nav.papirkurv",
    ikon: <Trash2 className="h-5 w-5" />,
    kreverProsjekt: true,
  },
];

/**
 * P31 Kontakter — read-only lesevisning. Ligger bevisst UTENFOR
 * `hovedelementer`-arrayen; legges til PROSJEKT-sonen av
 * `prosjektSoneElementer`, ikke blant kjerne-modulelementene.
 */
export const kontakterElement: SidebarElement = {
  id: "kontakter",
  labelKey: "nav.kontakter",
  ikon: <Contact className="h-5 w-5" />,
  kreverProsjekt: true,
};

/**
 * PROSJEKT-sonen (NavSidebar + mobil-web-hamburger). Delt kilde så filteret
 * ikke kan divergere mellom de to (T9-avvik 2026-07-07: hamburgeren manglet
 * FM5-filteret). FM5/K2: «Mine timer» hører til brukermenyen, ikke
 * PROSJEKT-sonen — filteret her fjerner den fra sone-listen.
 */
export function prosjektSoneElementer(filtrertHovedelementer: SidebarElement[]): SidebarElement[] {
  return [...filtrertHovedelementer.filter((e) => e.id !== "mine-timer"), kontakterElement];
}

export const bunnelementer: SidebarElement[] = [
  {
    id: "maskin",
    labelKey: "nav.maskin",
    ikon: <Truck className="h-5 w-5" />,
    kreverProsjekt: false,
    kreverFirmaModul: "maskin",
  },
  {
    id: "oppsett",
    labelKey: "nav.oppsett",
    ikon: <Settings className="h-5 w-5" />,
    kreverProsjekt: false,
  },
];

/**
 * Rute-URL for et sidebar-element (eller null når elementet krever prosjekt
 * og ingen er valgt). Ett sted for rutingen — brukes av `navigerSidebar`
 * (klikk) og søkeregistret (`useSokRegistry`).
 */
export function hrefForSidebarElement(
  element: SidebarElement,
  prosjektId: string | null,
): string | null {
  switch (element.id) {
    case "dashbord":
      return prosjektId ? `/dashbord/${prosjektId}` : "/dashbord";
    case "oppsett":
      return "/dashbord/oppsett";
    case "maskin":
      return "/dashbord/maskin";
    case "mine-timer":
      return "/dashbord/timer/mine";
    default:
      return prosjektId ? `/dashbord/${prosjektId}/${element.id}` : null;
  }
}

/**
 * Delt navigasjons-handling for sidebar-elementer. Begge sidebars ruter likt.
 */
export function navigerSidebar(
  router: ReturnType<typeof useRouter>,
  prosjektId: string | null,
  element: SidebarElement,
) {
  const href = hrefForSidebarElement(element, prosjektId);
  if (href) router.push(href);
}

/**
 * Modul- og gjesteregelen for ett element — ÉN kilde for menyen (`useSidebarElementer`) og
 * sidevakta (`ProsjektModulVakt` i `[prosjektId]/layout.tsx`). Kenneth 01.12: «Sider som bare
 * skal finnes når en modul er på, skal selv sjekke modulen, ikke bare menyen.»
 *
 * - `kreverModul`: prosjektmodulen er aktiv (ProjectModule).
 * - `kreverFirmaModul` timer/varelager: ProjectModule aktiv (Steg 1c Fase B), og (15) ikke
 *   skjult for gjest (`skjulFirmaModulForGjest`).
 * Ikke med: tillatelse, IFC og gruppemodul (data/rettighet, ikke modul).
 */
export type ModulKontekst = {
  aktiveModuler: ReadonlyArray<{ moduleSlug: string; status: string }> | undefined;
  valgtGjest: { erGjest: boolean; firmaKoblet: boolean };
};

export function modulSynlig(element: Pick<SidebarElement, "kreverModul" | "kreverFirmaModul">, k: ModulKontekst): boolean {
  const { aktiveModuler, valgtGjest } = k;
  const aktiv = (slug: string) => !!aktiveModuler?.some((m) => m.moduleSlug === slug && m.status === "aktiv");
  if (element.kreverModul && !aktiv(element.kreverModul)) return false;
  if (element.kreverFirmaModul === "timer" || element.kreverFirmaModul === "varelager") {
    if (!aktiv(element.kreverFirmaModul)) return false;
    if (skjulFirmaModulForGjest(element.kreverFirmaModul, valgtGjest)) return false;
  }
  return true;
}

/** Prosjektsida en adresse `/dashbord/[prosjektId]/<id>/…` hører til (`hrefForSidebarElement`). */
export function elementForProsjektSti(pathname: string, prosjektId: string): SidebarElement | null {
  const prefiks = `/dashbord/${prosjektId}/`;
  if (!pathname.startsWith(prefiks)) return null;
  const segment = pathname.slice(prefiks.length).split("/")[0];
  if (!segment) return null;
  return hovedelementer.find((e) => hrefForSidebarElement(e, prosjektId) === prefiks + segment) ?? null;
}

/**
 * Kjør all sidebar-gating (G1–G12) ett sted. Returnerer filtrert
 * hovedelementer + `harMaskinModul` for bunn-elementet.
 */
export function useSidebarElementer(): {
  filtrertHovedelementer: SidebarElement[];
  harMaskinModul: boolean;
} {
  const { prosjektId, valgtGjest } = useProsjekt();
  const { aktivByggeplass } = useByggeplass();

  const { data: tillatelser } = trpc.gruppe.hentMineTillatelser.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );

  const { data: aktiveModuler } = trpc.modul.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );

  const { data: minFlytInfo } = trpc.gruppe.hentMinFlytInfo.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );

  // Firma-flagg brukes for global maskin-bunnelement (peker til /dashbord/maskin).
  // Timer-elementer i prosjekt-sidebar gates via ProjectModule (Steg 1c Fase B).
  // Steg 1e Fase B: aktiveFirmamoduler erstatter har_*_modul-flagg.
  const { data: minOrganisasjon } = trpc.organisasjon.hentMin.useQuery();
  const aktiveFirmamoduler = (minOrganisasjon as { aktiveFirmamoduler?: string[] } | null | undefined)?.aktiveFirmamoduler ?? [];
  const harMaskinModul = aktiveFirmamoduler.includes("maskin");


  // Hent bygninger med tegninger for å sjekke IFC-tilgjengelighet
  const { data: _bygninger } = trpc.bygning.hentForProsjekt.useQuery(
    { projectId: prosjektId! },
    { enabled: !!prosjektId },
  );
  const harIfc = (() => {
    if (!aktivByggeplass || !_bygninger) return false;
    const bygning = (_bygninger as Array<{ id: string; drawings: Array<{ fileType: string | null }> }>)
      .find((b) => b.id === aktivByggeplass.id);
    return bygning?.drawings?.some((d) => d.fileType?.toLowerCase() === "ifc") ?? false;
  })();

  const mineModuler = (minFlytInfo as { moduler?: string[] } | undefined)?.moduler;
  const erAdmin = (minFlytInfo as { erAdmin?: boolean } | undefined)?.erAdmin ?? false;

  const filtrertHovedelementer = hovedelementer.filter((element) => {
    if (element.tillatelse && (!tillatelser || !tillatelser.includes(element.tillatelse))) return false;
    if (element.kreverIfc && !harIfc) return false;
    // Gruppemodulsjekk — admin/registrator ser alt
    if (element.kreverGruppemodul && !erAdmin && mineModuler && !mineModuler.includes(element.kreverGruppemodul)) return false;
    // Prosjektmodul, Timer/Varelager på ProjectModule (Steg 1c Fase B) og gjesteregelen (15):
    // samme funksjon som sidevakta, så menyen og siden ikke kan divergere.
    return modulSynlig(element, { aktiveModuler, valgtGjest });
  });

  return { filtrertHovedelementer, harMaskinModul };
}
