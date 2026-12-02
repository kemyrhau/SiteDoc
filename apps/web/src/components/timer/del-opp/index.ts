/** «Del opp»-familien (§ 4.21 E): én versjon for attesteringen og prosjektkortet. */
export { DelOppVindu, DelOppKnapp, tallTekst, timerTekst, lesTall } from "./DelOppVindu";
export { DelOppKortPar, KortRolleMerke, LaastParMerke } from "./DelOppKortPar";
export { FlyttTilKort, FlyttKnapp, MengdeFlyttSkjema, useFlyttTilKort, maalTekst, type FlyttRadType, type FlyttMengde } from "./FlyttTilKort";
export { AngreDelOpp } from "./AngreDelOpp";
export { useDelOppPar, synligePar, rolleIPar, partnerIPar, type DelPar, type ParRolle, type DelOppParServer, type DelOppParTilstand } from "./useDelOppPar";
export { StedVelger, nyReiseTid, type SkjemaReise } from "./StedVelger";
export { DeltLinjeFelt, DeltMerke, finnDelt, type DeltLinjeServer, type DeltOppslag, type DeltRadType } from "./DeltLinjeFelt";
