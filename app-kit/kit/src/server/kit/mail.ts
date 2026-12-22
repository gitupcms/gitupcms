/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import { env, need } from "./env";

/** Sends one e-mail through Resend. `text` is plain text; links in it stay clickable in mail apps. */
export const sendMail = async (to: string, subject: string, text: string) => {
  const res = await fetch(`${env.RESEND_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${need("RESEND_API_KEY")}`, "content-type": "application/json" },
    body: JSON.stringify({ from: need("MAIL_FROM"), to: [to], subject, text }),
  });
  if (!res.ok) throw new Error(`The e-mail was not sent (${res.status}).`);
};
