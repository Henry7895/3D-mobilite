import { route } from "@/lib/server/api";
import { hasKey } from "@/lib/server/prim";
export const GET = route("meta", (s) => ({ ...s.meta, primConfigured: hasKey(), lines: s.lines }));
