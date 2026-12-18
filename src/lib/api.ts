import { HttpError, isRateLimited } from "./github";

/** Wraps an API handler so thrown errors become JSON responses. */
export const json = async (fn: () => Promise<unknown>) => {
  try {
    return Response.json({ data: await fn() });
  } catch (error: any) {
    if (isRateLimited(error)) {
      const reset = Number(error.response?.headers?.["x-ratelimit-reset"]);
      const at = reset ? ` after ${new Date(reset * 1000).toISOString().slice(11, 16)} UTC` : " in a few minutes";
      return Response.json({ error: `GitHub's request limit was reached. Try again${at}.` }, { status: 429 });
    }
    const expired = !(error instanceof HttpError) && error.status === 401;
    const status = error instanceof HttpError ? error.status : expired ? 401 : error.status === 409 || error.status === 422 ? 409 : 500;
    if (status === 500) console.error(error);
    // GitHub's own 409/422 on a file write means the sha is stale; our HttpErrors keep their message.
    const message =
      expired
        ? "GitHub no longer accepts your sign-in. Sign in with GitHub again."
        : status === 409 && !(error instanceof HttpError)
        ? "The file changed on GitHub since you opened it. Reload and try again."
        : error.message || "Something went wrong.";
    return Response.json({ error: message }, { status });
  }
};

export const commitMessage = (action: "Create" | "Update" | "Delete" | "Upload", path: string) => `${action} ${path} (via Gitupcms)`;

/** Rejects paths that could escape a folder (`..`, absolute, empty segments). */
export const safeRelativePath = (path: unknown) => {
  if (typeof path !== "string" || !path || path.startsWith("/") || path.split("/").some((s) => !s || s === "." || s === ".."))
    throw new HttpError("Invalid path.", 400);
  return path;
};
