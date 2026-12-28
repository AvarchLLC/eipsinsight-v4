import { proposalsAnalyticsProcedures } from "./analytics/proposals";
import { prsAnalyticsProcedures } from "./analytics/prs";
import { contributorsAnalyticsProcedures } from "./analytics/contributors";
import { editorsAnalyticsProcedures } from "./analytics/editors";

export { getLifecycleDataCached, getStandardsCompositionCached } from "./analytics/shared";

export const analyticsProcedures = {
  ...proposalsAnalyticsProcedures,
  ...prsAnalyticsProcedures,
  ...contributorsAnalyticsProcedures,
  ...editorsAnalyticsProcedures,
};
