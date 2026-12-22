import { HttpError } from "./github";
import { errorText, type Key } from "./i18n";

/** Long AI work as NDJSON: the events `work` sends, then its result (or an error). */
export const eventStream = <E extends object>(t: (key: Key) => string, work: (send: (event: E) => void) => Promise<unknown>) => {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      // Not awaited: the adapter only starts sending once start() returns.
      start(controller) {
        const send = (event: object) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        void (async () => {
          try {
            send({ type: "result", data: await work(send) });
          } catch (e: any) {
            if (!(e instanceof HttpError)) console.error(e);
            send({ type: "error", error: errorText(t, e) || t("redirects.wrong") });
          }
          controller.close();
        })();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } },
  );
};
