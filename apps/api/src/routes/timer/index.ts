import { router } from "../../trpc/trpc";
import { onboardingRouter } from "./onboarding";
import { lonnsartRouter } from "./lonnsart";
import { aktivitetRouter } from "./aktivitet";
import { tilleggRouter } from "./tillegg";
import { expenseCategoryRouter } from "./expenseCategory";
import { dagsseddelRouter } from "./dagsseddel";
import { rapportRouter } from "./rapport";
import { eksportOppsettRouter } from "./eksportOppsett";
import { dagtypeNormRouter } from "./dagtypeNorm";

export const timerRouter = router({
  onboarding: onboardingRouter,
  lonnsart: lonnsartRouter,
  aktivitet: aktivitetRouter,
  tillegg: tilleggRouter,
  expenseCategory: expenseCategoryRouter,
  dagsseddel: dagsseddelRouter,
  rapport: rapportRouter,
  eksportOppsett: eksportOppsettRouter,
  // H1a (B79): firmaets norm for lørdag og søndag.
  dagtypeNorm: dagtypeNormRouter,
});
