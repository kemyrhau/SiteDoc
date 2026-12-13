import { NextResponse } from "next/server";
import { testpanelPå } from "@/components/testpanel/schema";
import { lagreVedlegg, lesVedlegg, TestpanelFeil } from "@/components/testpanel/lagring";

// Skjermbilder pr. gjennomgangspunkt (lokal-dev.md § 7 «Gjennomgang»). Som testpanel-ruten: finnes i
// prod-bygget, men svarer alltid 404 der — vilkåret sjekkes før noe annet, og ingen fil leses eller skrives.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ikkeFunnet = () => new NextResponse(null, { status: 404 });

function feilsvar(e: unknown) {
  if (e instanceof TestpanelFeil) return NextResponse.json({ feil: e.message }, { status: e.status });
  return NextResponse.json({ feil: String(e) }, { status: 500 });
}

/** Bildet fra den aktive rundens vedleggsmappe. `nosniff` + CSP `sandbox`: vises bare som bilde. */
export async function GET(request: Request) {
  if (!testpanelPå()) return ikkeFunnet();
  const navn = new URL(request.url).searchParams.get("fil") ?? "";
  try {
    const { data, type } = await lesVedlegg(navn);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": type,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return feilsvar(e);
  }
}

/** Multipart `nr` + `fil` (+ valgfritt `punkt`) fra panelets mottak. Størrelse og type sjekkes i `lagreVedlegg`. Svarer `{ fil }` = navnet agenten fører i `bilder`. */
export async function POST(request: Request) {
  if (!testpanelPå()) return ikkeFunnet();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ feil: "Forventet multipart med nr og fil" }, { status: 400 });
  }
  const nr = Number(form.get("nr"));
  const fil = form.get("fil");
  if (!Number.isInteger(nr) || nr <= 0) return NextResponse.json({ feil: "Ugyldig nr" }, { status: 400 });
  // `punkt` er valgfritt (RETUR hull 2026-12-13): agenten oppgir punktet bildet hører til.
  const punktFelt = form.get("punkt");
  const punkt = punktFelt === null || punktFelt === "" ? undefined : Number(punktFelt);
  if (punkt !== undefined && (!Number.isInteger(punkt) || punkt <= 0)) {
    return NextResponse.json({ feil: "Ugyldig punkt" }, { status: 400 });
  }
  if (!(fil instanceof Blob)) return NextResponse.json({ feil: "Mangler fil" }, { status: 400 });
  try {
    const navn = await lagreVedlegg(nr, new Uint8Array(await fil.arrayBuffer()), punkt);
    return NextResponse.json({ fil: navn });
  } catch (e) {
    return feilsvar(e);
  }
}
