/**
 * Sends email through Resend when RESEND_API_KEY is set. Without it (local dev)
 * the message is printed to the server console instead.
 */

const env = (name: string) => process.env[name] ?? import.meta.env[name];

export const sendEmail = async ({ to, subject, text, html }: { to: string; subject: string; text: string; html?: string }) => {
  const key = env("RESEND_API_KEY");
  if (!key) {
    console.log(`\n[email] To: ${to}\n[email] Subject: ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("EMAIL_FROM") || "WuppyCMS <onboarding@resend.dev>", to, subject, text, ...(html ? { html } : {}) }),
  });
  if (!res.ok) throw new Error(`Email to ${to} failed: ${res.status} ${await res.text()}`);
};
