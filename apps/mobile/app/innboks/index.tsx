import { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  ClipboardCheck,
  ListTodo,
  Search,
  SlidersHorizontal,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "../../src/lib/trpc";
import { useProsjekt } from "../../src/kontekst/ProsjektKontekst";
import { useFirma } from "../../src/kontekst/FirmaKontekst";
import { ReturForesporselInnboks } from "../../src/components/ReturForesporselInnboks";
import { useByggeplass } from "../../src/kontekst/ByggeplassKontekst";
import { StatusMerkelapp } from "../../src/components/StatusMerkelapp";
import { StatusFilterRad } from "../../src/components/StatusFilterRad";
import { ByggeplassChip } from "../../src/components/ByggeplassChip";
import { VelgByggeplassTom, useMaaVelgeByggeplass } from "../../src/components/VelgByggeplassTom";
import { FilterOgSorteringSheet } from "../../src/components/dokumentliste/FilterOgSorteringSheet";
import { AktiveFilterChips } from "../../src/components/dokumentliste/AktiveFilterChips";
import {
  MedUtheving,
  formaterNummer,
} from "../../src/components/dokumentliste/DokumentRadHjelpere";
import {
  byggAlternativer,
  filtrerOgSorter,
  tilgjengeligeSorteringer,
  type DokumentRad,
} from "../../src/components/dokumentliste/dokumentlisteFilter";
import {
  useAktiveFilter,
  useDokumentlisteFilter,
} from "../../src/components/dokumentliste/useDokumentlisteFilter";
import { useListeLogg } from "../../src/hooks/useListeLogg";

// Samme definisjon av «aktivt» som hjem-innboksen (hjem.tsx). Endres den, endres
// begge fra samme sted — denne skjermen ER hjem-innboksen utfoldet.
const AKTIVE_STATUSER = ["sent", "received", "in_progress"];

type DokType = "sjekkliste" | "oppgave";

export default function InnboksListe() {
  const { t } = useTranslation();
  const { valgtProsjektId } = useProsjekt();
  const { valgtFirmaId } = useFirma();
  const { valgtBygningId } = useByggeplass();
  const maaVelgeByggeplass = useMaaVelgeByggeplass();
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();

  const [statusFilter, settStatusFilter] = useState<string | null>(null);
  const {
    søkeAktiv,
    settSøkeAktiv,
    søketekst,
    settSøketekst,
    søkerNaa,
    søkeTokens,
    filterVerdier: råFilter,
    sortering,
    trykkSortering,
    nullstillSortering,
    periode,
    settPeriode,
    visSheet,
    settVisSheet,
    ballenBrukerNett,
    settFilter,
    fjernChip,
    nullstillFilter,
  } = useDokumentlisteFilter(valgtProsjektId);

  // Status nullstilles også ved prosjektbytte (hooken eier resten).
  useEffect(() => settStatusFilter(null), [valgtProsjektId]);

  // Innboksen leser kun serverrader (React Query, ingen lokal katalog), så
  // «ballen» kan brukes når brukerens flyt-identitet er kjent (på nett).
  const { filterVerdier, antallFilter, aktiveChips } = useAktiveFilter(
    råFilter,
    periode,
    ballenBrukerNett,
  );

  // Gjenbruker de to eksisterende per-type-kallene (som hjem-innboksen) — ingen
  // eget endepunkt. Under søk droppes byggeplass for sjekklister så hele
  // prosjektet treffes (speiler sjekkliste/index.tsx). Oppgaver er ikke
  // byggeplass-scopet i hjem-innboksen, så heller ikke her.
  const sjekklisteQuery = trpc.sjekkliste.hentForProsjekt.useQuery(
    {
      projectId: valgtProsjektId!,
      byggeplassId: søkerNaa ? undefined : valgtBygningId ?? undefined,
    },
    { enabled: !!valgtProsjektId },
  );
  useListeLogg(sjekklisteQuery, "innboks");
  const oppgaveQuery = trpc.oppgave.hentForProsjekt.useQuery(
    { projectId: valgtProsjektId! },
    { enabled: !!valgtProsjektId },
  );

  const sjekklister = sjekklisteQuery.data as DokumentRad[] | undefined;
  const oppgaver = oppgaveQuery.data as DokumentRad[] | undefined;

  // Slå sammen til én aktiv liste + hold en id→type-oppslag for rad-ikonet
  // (filtrerOgSorter returnerer DokumentRad[] og bærer ikke typen videre).
  const { aktive, typeMap } = useMemo(() => {
    const map = new Map<string, DokType>();
    const rader: DokumentRad[] = [];
    for (const s of sjekklister ?? []) {
      if (!AKTIVE_STATUSER.includes(s.status)) continue;
      map.set(s.id, "sjekkliste");
      rader.push(s);
    }
    for (const o of oppgaver ?? []) {
      if (!AKTIVE_STATUSER.includes(o.status)) continue;
      map.set(o.id, "oppgave");
      rader.push(o);
    }
    return { aktive: rader, typeMap: map };
  }, [sjekklister, oppgaver]);

  const tilgjengeligeStatuser = useMemo(
    () => Array.from(new Set(aktive.map((r) => r.status))),
    [aktive],
  );
  const effektivStatus =
    statusFilter && tilgjengeligeStatuser.includes(statusFilter) ? statusFilter : null;

  const alternativer = useMemo(() => byggAlternativer(aktive), [aktive]);

  const etterStatus = useMemo(
    () => (effektivStatus ? aktive.filter((r) => r.status === effektivStatus) : aktive),
    [aktive, effektivStatus],
  );

  const synlige = useMemo(
    () =>
      filtrerOgSorter(etterStatus, filterVerdier, søkerNaa ? søketekst : "", sortering, {
        periode,
        bruker: ballenBrukerNett,
      }),
    [etterStatus, filterVerdier, søkerNaa, søketekst, sortering, periode, ballenBrukerNett],
  );

  const totalt = aktive.length;
  const laster = sjekklisteQuery.isLoading || oppgaveQuery.isLoading;
  const refresher = sjekklisteQuery.isRefetching || oppgaveQuery.isRefetching;

  const onRefresh = useCallback(() => {
    queryClient.invalidateQueries();
  }, [queryClient]);

  const renderElement = useCallback(
    ({ item }: { item: DokumentRad }) => {
      const type = typeMap.get(item.id) ?? "sjekkliste";
      const nummer = formaterNummer(item.template?.prefix, item.number);
      const undertekst = [
        item.template?.name === item.title ? null : item.template?.name,
        item.utforerFaggruppe?.name,
      ]
        .filter(Boolean)
        .join(" · ");

      return (
        <Pressable
          onPress={() =>
            router.push(type === "oppgave" ? `/oppgave/${item.id}` : `/sjekkliste/${item.id}`)
          }
          className="flex-row items-center border-b border-gray-100 bg-white px-4 py-3"
        >
          <View className="mr-3">
            {type === "sjekkliste" ? (
              <ClipboardCheck size={18} color="#6b7280" />
            ) : (
              <ListTodo size={18} color="#6b7280" />
            )}
          </View>
          <View className="flex-1">
            <View className="flex-row">
              {nummer ? <Text className="text-sm font-bold text-gray-900">{nummer} </Text> : null}
              <MedUtheving tekst={item.title} tokens={søkeTokens} className="flex-1 text-sm text-gray-900" />
            </View>
            {undertekst ? (
              <MedUtheving tekst={undertekst} tokens={søkeTokens} className="mt-0.5 text-xs text-gray-500" />
            ) : null}
          </View>
          <StatusMerkelapp status={item.status} />
        </Pressable>
      );
    },
    [router, typeMap, søkeTokens],
  );

  return (
    <View className="flex-1 bg-gray-50" style={{ paddingTop: insets.top }}>
      {/* Header — søkefeltet ERSTATTER header-raden (samme mønster som sjekklistelista). */}
      {søkeAktiv ? (
        <View className="flex-row items-center gap-2 bg-sitedoc-blue px-4 py-2.5">
          <View className="flex-1 flex-row items-center rounded-lg bg-white px-3 py-2">
            <Search size={16} color="#9ca3af" />
            <TextInput
              value={søketekst}
              onChangeText={settSøketekst}
              placeholder={t("dokumentsok.sokPlaceholder")}
              placeholderTextColor="#9ca3af"
              className="ml-2 flex-1 py-0 text-sm text-gray-900"
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
          <Pressable onPress={() => { settSøkeAktiv(false); settSøketekst(""); }} hitSlop={10}>
            <Text className="text-sm text-white">{t("handling.avbryt")}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="flex-row items-center justify-between bg-sitedoc-blue px-4 py-3">
          <View className="flex-row items-center">
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <ArrowLeft size={22} color="#ffffff" />
            </Pressable>
            <Text className="ml-3 text-lg font-semibold text-white">{t("nav.innboks")}</Text>
          </View>
          <Pressable onPress={() => settSøkeAktiv(true)} hitSlop={12}>
            <Search size={22} color="#ffffff" />
          </Pressable>
        </View>
      )}

      {/* Global byggeplass-chip — skjules under søk (søk treffer hele prosjektet). */}
      {!søkerNaa && <ByggeplassChip />}

      {/* Status-trakt (chips) + filter-trakt. */}
      <View className="flex-row items-center border-b border-gray-100 bg-white">
        <View className="flex-1">
          <StatusFilterRad
            statuser={tilgjengeligeStatuser}
            valgt={effektivStatus}
            onVelg={settStatusFilter}
          />
        </View>
        <Pressable
          onPress={() => settVisSheet(true)}
          hitSlop={8}
          className={`mr-3 flex-row items-center gap-1 rounded-full px-3 py-1.5 ${
            antallFilter > 0 ? "bg-sitedoc-primary" : "border border-gray-300"
          }`}
        >
          <SlidersHorizontal size={14} color={antallFilter > 0 ? "#ffffff" : "#374151"} />
          {antallFilter > 0 && (
            <Text className="text-xs font-semibold text-white">{antallFilter}</Text>
          )}
        </Pressable>
      </View>

      {/* Fjernbare filter-chips + «Viser N av M». */}
      {(antallFilter > 0 || sortering.length > 0) && (
        <AktiveFilterChips
          chips={aktiveChips}
          synlige={synlige.length}
          totalt={totalt}
          onFjern={fjernChip}
          onNullstill={nullstillFilter}
          sortering={sortering}
          onNullstillSortering={nullstillSortering}
        />
      )}

      {/* (22) Uten byggeplassvalg: «Velg byggeplass». Søk gjelder
          fortsatt hele prosjektet. */}
      {!søkerNaa && maaVelgeByggeplass ? (
        <VelgByggeplassTom />
      ) : laster ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#1e40af" />
          <Text className="mt-3 text-sm text-gray-500">{t("handling.laster")}</Text>
        </View>
      ) : (
        <FlatList
          data={synlige}
          keyExtractor={(item) => item.id}
          renderItem={renderElement}
          // R33-B: attestantens «ber om retur»-poster øverst (tegnes bare når de finnes).
          ListHeaderComponent={<ReturForesporselInnboks organizationId={valgtFirmaId} />}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refresher} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View className="items-center px-4 pt-20">
              <Text className="text-base text-gray-500">
                {søkerNaa
                  ? t("dokumentsok.ingenTreff")
                  : effektivStatus || antallFilter > 0
                    ? t("tom.ingenMatcherFilter")
                    : t("hjem.ingenInnboks")}
              </Text>
            </View>
          }
        />
      )}

      <FilterOgSorteringSheet
        synlig={visSheet}
        alternativer={alternativer}
        filterVerdier={filterVerdier}
        sortering={sortering}
        antallTreff={synlige.length}
        onSettFilter={settFilter}
        sorteringsnokler={tilgjengeligeSorteringer(aktive, sortering)}
        onTrykkSortering={trykkSortering}
        onNullstill={nullstillFilter}
        onLukk={() => settVisSheet(false)}
        periode={periode}
        onSettPeriode={settPeriode}
        visBallen={!!ballenBrukerNett}
      />
    </View>
  );
}
