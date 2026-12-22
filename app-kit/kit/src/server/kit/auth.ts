/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";
import { env, need } from "./env";
import { sendMail } from "./mail";

export type User = { id: string; email: string; name: string };

/** Sign-in with a link sent by e-mail; no passwords are stored. */
export const auth = (origin: string) =>
  betterAuth({
    database: env.DB as never,
    secret: need("AUTH_SECRET"),
    baseURL: origin,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    rateLimit: { enabled: true, storage: "database", customRules: { "/sign-in/magic-link": { window: 60, max: 5 } } },
    plugins: [
      magicLink({
        expiresIn: 15 * 60,
        storeToken: "hashed",
        sendMagicLink: ({ email, url }) => sendMail(email, "Giriş bağlantınız", `Giriş yapmak için bağlantıya tıklayın (15 dakika geçerli):\n\n${url}\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayın.`),
      }),
    ],
  });

export const userOf = async (request: Request): Promise<User | null> => {
  const session = await auth(new URL(request.url).origin).api.getSession({ headers: request.headers });
  return session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null;
};

/** Only an address on this site: "//evil.com" and "/\\evil.com" would leave it. */
export const localPath = (path: string | null, otherwise = "/") => (path && /^\/(?![/\\])/.test(path) ? path : otherwise);

/** E-mails a sign-in link that opens `next`. Goes through Better Auth's own endpoint, so its rate limit counts. */
export const sendSignInLink = async (request: Request, email: string, next: string) => {
  const { origin } = new URL(request.url);
  const headers = new Headers({ "content-type": "application/json", origin });
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) headers.set("cf-connecting-ip", ip);
  const body = JSON.stringify({ email, callbackURL: localPath(next), errorCallbackURL: "/giris/" });
  const res = await auth(origin).handler(new Request(`${origin}/api/auth/sign-in/magic-link`, { method: "POST", headers, body }));
  return res.ok ? ("sent" as const) : res.status === 429 ? ("wait" as const) : ("failed" as const);
};
