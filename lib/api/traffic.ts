import { route } from "@/lib/server/api";
import { getAlerts } from "@/lib/server/traffic";
export const GET = route("traffic", (s) => getAlerts(s));
