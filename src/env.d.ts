/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    lang: import("@/lib/i18n").Lang;
    t: ReturnType<typeof import("@/lib/i18n").translator>;
    user: import("better-auth").User & { githubUsername?: string | null } | null;
    session: import("better-auth").Session | null;
    editToken: import("@/lib/edittoken").EditTokenPayload | null;
  }
}
