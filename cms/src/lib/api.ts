import { HttpError } from "./github";

/** Wraps an API handler so thrown errors become JSON responses. */
export const json = async (fn: () => Promise<unknown>) => {
  try {
    return Response.json({ data: await fn() });
  } catch (error: any) {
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

export const commitMessage = (action: "Create" | "Update" | "Delete" | "Upload", path: string) => `${action} ${path} (via WuppyCMS)`;

/** Rejects paths that could escape a folder (`..`, absolute, empty segments). */
export const safeRelativePath = (path: unknown) => {
  if (typeof path !== "string" || !path || path.startsWith("/") || path.split("/").some((s) => !s || s === "." || s === ".."))
    throw new HttpError("Invalid path.", 400);
  return path;
};
