import assert from "node:assert/strict";
import test from "node:test";
const { PNPM_ENV_LOCK, PNPM_VERSION, withPnpmEnvLock } = await import("./pnpmEnvLock.ts");

test("PNPM_ENV_LOCK pins the same pnpm version as PNPM_VERSION", () => {
  assert.match(PNPM_ENV_LOCK, new RegExp(`specifier: ${PNPM_VERSION.replace(/\./g, "\\.")}`));
  assert.match(PNPM_ENV_LOCK, new RegExp(`version: ${PNPM_VERSION.replace(/\./g, "\\.")}`));
  assert.equal(PNPM_ENV_LOCK.startsWith("---\n"), true);
  assert.equal(PNPM_ENV_LOCK.endsWith("\n---\n"), true);
  assert.equal(PNPM_VERSION, "12.26.0");
});

test("withPnpmEnvLock prepends the block when the lockfile has no env document", () => {
  const lock = "lockfileVersion: '9.0'\n";
  assert.equal(withPnpmEnvLock(lock), PNPM_ENV_LOCK + lock);
});

test("withPnpmEnvLock prepends the block to an empty lockfile", () => {
  assert.equal(withPnpmEnvLock(""), PNPM_ENV_LOCK);
});

test("withPnpmEnvLock leaves a lockfile that already has packageManagerDependencies alone", () => {
  assert.equal(withPnpmEnvLock(PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n"), null);
  assert.equal(withPnpmEnvLock("lockfileVersion: '9.0'\nimporters:\n  .:\n    packageManagerDependencies:\n      pnpm:\n        specifier: 12.26.0\n"), null);
});
