-- B118 leveranse 2 (timer-attestering-pr-dag-spec.md § 4 B, Kenneth 2026-12-06 «Som anbefalt», S2 B):
-- firmavalg «Rekkefølge for attestering». Additiv, ingen backfill: 'ett' er dagens atferd for hvert
-- firma. Kjøres av Kenneth.
ALTER TABLE "organization_settings" ADD COLUMN "attestering_trinn" TEXT NOT NULL DEFAULT 'ett';
