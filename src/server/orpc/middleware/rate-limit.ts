import { os, ORPCError } from "@orpc/server";
import type { Ctx } from "../procedures/types";
import { enforceRateLimit, buildRateLimitHeaders } from "@/lib/rate-limit";

export type RateLimitedContext = Ctx & {
  rateLimitHeaders: Record<string, string>;
};

export async function applyRateLimit(context: Ctx): Promise<Record<string, string>> {
  if (!context.user?.id && !context.apiToken?.id) {
    return {};
  }

  let result;
  try {
    result = await enforceRateLimit({
      userId: context.user?.id,
      apiTokenId: context.apiToken?.id,
    });
  } catch {
    // Fail open if Redis is unavailable so public/local requests aren't blocked.
    return {};
  }

  const rateLimitHeaders = buildRateLimitHeaders(result);

  if (!result.allowed) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: `Rate limit exceeded. Limit: ${result.limit}, Remaining: ${result.remaining}, Reset at: ${result.resetAt}`,
    });
  }

  return rateLimitHeaders;
}

export const withRateLimit = os
  .$context<Ctx>()
  .use(async ({ context, next }) => {
    const rateLimitHeaders = await applyRateLimit(context);

    return next({
      context: {
        ...context,
        rateLimitHeaders,
      },
    });
  });
