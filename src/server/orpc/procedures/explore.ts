import { yearsProcedures } from "./explore/years";
import { detailsProcedures } from "./explore/details";
import { rolesProcedures } from "./explore/roles";
import { trendingProcedures } from "./explore/trending";

export const exploreProcedures = {
  ...yearsProcedures,
  ...detailsProcedures,
  ...rolesProcedures,
  ...trendingProcedures,
};
