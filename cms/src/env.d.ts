/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user: import("better-auth").User & { githubUsername?: string | null } | null;
    session: import("better-auth").Session | null;
  }
}
