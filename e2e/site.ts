// The test site (a repo the logged-in account can push to). Override with E2E_SITE=owner/repo/branch.
export const site = `/${process.env.E2E_SITE ?? "fuatcangnc/kadikoy-adiyaman-cig-kofte/main"}`;
export const langs = ["en", "de", "fr", "es", "pt", "it", "tr"];
