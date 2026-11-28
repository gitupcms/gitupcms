import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyTag, componentName, insertComponent, missingProps, moveBlock, removeBlock, newPageSource, pageBlocks, pageComponent, setBlockProp, containerClass } from "./blocks.ts";

const ABOUT = `---
import Layout from '@/layouts/Layout.astro'
import InternalHero from '@/components/InternalHero.astro'
import SiteImage from '@/components/SiteImage.astro'
import { siteText } from '@/lib/i18n'

const { locale } = Astro.props
const t = await siteText(locale)
---

<Layout locale={locale} title={t.about.title}><main><InternalHero locale={locale} title="Hakkımızda" /><section class="a"><SiteImage src="/x.webp" /></section></main></Layout>
`;
const HERO = `---\ninterface Props { locale: string; eyebrow: string; size: 1 | 2; image?: string }\n---\n<section />`;
const NEEDY = `---\ntype Props = { items: Item[]; post: Post }\n---\n<div />`;

test("pageBlocks: the layout's <main>, not the layout", () => {
  assert.deepEqual(
    pageBlocks(ABOUT)!.map((b) => b.label),
    ["InternalHero", "section"],
  );
  // A page that is one component has no body of its own.
  assert.equal(pageBlocks(`---\nimport Home from '@/components/Home.astro'\n---\n<Home />`), null);
});

test("insertComponent: before a block, with props the page can fill and the import", () => {
  const out = insertComponent(ABOUT, "src/pages/[...locale]/about.astro", "src/components/CtaBanner.astro", HERO, 1);
  assert.match(out, /<InternalHero locale=\{locale\} title="Hakkımızda" \/><CtaBanner locale=\{locale\} eyebrow="Eyebrow" size=\{1\} \/><section class="a">/);
  assert.match(out, /import \{ siteText \} from '@\/lib\/i18n'\nimport CtaBanner from '@\/components\/CtaBanner.astro'\n\n/);
  assert.deepEqual(pageBlocks(out)!.map((b) => b.label), ["InternalHero", "CtaBanner", "section"]);
});

test("insertComponent: at the end, an already imported component, and a name clash", () => {
  const end = insertComponent(ABOUT, "src/pages/[...locale]/about.astro", "src/components/SiteImage.astro", "<img />", 9);
  assert.match(end, /<\/section><SiteImage \/><\/main>/);
  assert.equal(end.match(/import SiteImage/g)!.length, 1);
  const clash = insertComponent(ABOUT, "src/pages/[...locale]/about.astro", "src/components/blog/InternalHero.astro", "<p />", 0);
  assert.match(clash, /<main><InternalHero2 \/><InternalHero/);
  assert.match(clash, /import InternalHero2 from '@\/components\/blog\/InternalHero.astro'/);
});

test("insertComponent: indented pages, relative imports, no frontmatter", () => {
  const page = `---\nimport Base from "../layouts/Base.astro";\n---\n<Base>\n  <h1>Hi</h1>\n</Base>\n`;
  const out = insertComponent(page, "src/pages/x.astro", "src/components/Cta.astro", "", 1);
  assert.equal(out, `---\nimport Base from "../layouts/Base.astro";\nimport Cta from "../components/Cta.astro";\n---\n<Base>\n  <h1>Hi</h1>\n  <Cta />\n</Base>\n`);
  const first = insertComponent(page, "src/pages/x.astro", "src/components/Cta.astro", "", 0);
  assert.match(first, /<Base>\n {2}<Cta \/>\n {2}<h1>Hi<\/h1>/);
  assert.equal(insertComponent(`<main></main>`, "src/pages/a.astro", "src/components/Cta.astro", "", 0), `---\nimport Cta from "../components/Cta.astro";\n---\n\n<main><Cta /></main>`);
});

test("missingProps: types with no safe placeholder", () => {
  assert.deepEqual(missingProps(ABOUT, NEEDY), ["post"]);
  assert.deepEqual(missingProps(ABOUT, `---\ninterface Props { src: string; heroImage: string; alt: string }\n---`), ["src", "heroImage"]);
  assert.throws(() => insertComponent(ABOUT, "src/pages/a.astro", "src/components/X.astro", NEEDY, 0), /needs post/);
  assert.equal(componentName("src/components/hero-section.astro"), "HeroSection");
});

test("newPageSource: same frontmatter and layout, empty body, unused component imports gone", () => {
  const out = newPageSource(ABOUT);
  assert.match(out, /<Layout locale=\{locale\} title=\{t.about.title\}><main><\/main><\/Layout>/);
  assert.doesNotMatch(out, /InternalHero|SiteImage/);
  assert.match(out, /import Layout from '@\/layouts\/Layout.astro'\nimport \{ siteText \}/);
  assert.deepEqual(pageBlocks(out), []);
});

test("pageComponent and a layout's <script> beside <main>", () => {
  const page = `---\nimport Home from '@/components/Home.astro'\n---\n\n<Home locale={locale} />\n`;
  assert.equal(pageBlocks(page), null);
  assert.equal(pageComponent("src/pages/[...locale]/index.astro", page), "src/components/Home.astro");
  const home = `---\nimport Layout from '@/layouts/Layout.astro'\n---\n<Layout>\n  <script is:inline type="application/ld+json" set:html={x} />\n\n  <main class="home">\n    <section>a</section>\n    <section>b</section>\n  </main>\n</Layout>\n`;
  assert.equal(pageBlocks(home)?.length, 2);
  assert.equal(bodyTag(home), "main");
});

test("moveBlock: reorders body blocks, keeps the text between them and a block's comment with it", () => {
  const page = `---\nimport L from "@/layouts/Layout.astro";\n---\n<L>\n  <A />\n  <!-- keep -->\n  <B x="1" />\n  <section>c</section>\n</L>\n`;
  const labels = (src: string) => pageBlocks(src)!.map((b) => b.label);
  assert.deepEqual(labels(moveBlock(page, 0, 3)), ["B", "section", "A"]);
  assert.deepEqual(labels(moveBlock(page, 2, 0)), ["section", "A", "B"]);
  assert.equal(moveBlock(page, 1, 1), page);
  assert.equal(moveBlock(page, 1, 2), page);
  assert.equal(moveBlock(page, 0, 3), `---\nimport L from "@/layouts/Layout.astro";\n---\n<L>\n  <!-- keep -->\n  <B x="1" />\n  <section>c</section>\n  <A />\n</L>\n`);
  assert.equal(moveBlock(page, 1, 0), `---\nimport L from "@/layouts/Layout.astro";\n---\n<L>\n  <!-- keep -->\n  <B x="1" />\n  <A />\n  <section>c</section>\n</L>\n`);
  // A comment after a blank line is not the block's: it stays.
  const loose = `<main>\n  <A />\n  <!-- note -->\n\n  <B />\n</main>`;
  assert.equal(moveBlock(loose, 1, 0), `<main>\n  <B />\n  <!-- note -->\n\n  <A />\n</main>`);
  assert.deepEqual(labels(moveBlock(ABOUT, 1, 0)), ["section", "InternalHero"]);
  assert.throws(() => moveBlock(page, 3, 0), /No such block/);
});

test("insertComponent: goes above the comment of the block it is put before", () => {
  const page = `<main>\n  <A />\n  <!-- FAQ -->\n  <Faq />\n</main>`;
  assert.match(insertComponent(page, "src/pages/a.astro", "src/components/Cta.astro", "", 1), /<A \/>\n  <Cta \/>\n  <!-- FAQ -->\n  <Faq \/>/);
});

test("setBlockProp: adds, changes and removes a string attribute", () => {
  const page = `---\nimport L from "@/layouts/Layout.astro";\n---\n<L>\n  <A />\n  <B x="1" y={2} />\n</L>\n`;
  const props = (src: string, i: number) => pageBlocks(src)![i].props;
  assert.deepEqual(props(page, 1), [{ name: "x", value: "1" }]);
  assert.match(setBlockProp(page, 0, "width", "64rem"), /<A width="64rem" \/>/);
  assert.match(setBlockProp(page, 1, "z", "q"), /<B x="1" y=\{2\} z="q" \/>/);
  assert.match(setBlockProp(page, 1, "x", "9"), /<B x="9" y=\{2\} \/>/);
  assert.match(setBlockProp(page, 1, "x", null), /<B y=\{2\} \/>/);
  assert.equal(setBlockProp(page, 0, "nope", null), page);
  assert.throws(() => setBlockProp(page, 1, "y", "3"), /expression/);
  assert.throws(() => setBlockProp(page, 0, "a b", "1"), /starts with a letter/);
  assert.throws(() => setBlockProp(page, 0, "a", 'x"y'), /starts with a letter/);
  assert.throws(() => setBlockProp(page, 5, "a", "1"), /No such/);
});

test("containerClass: the site's centred width class, else Tailwind's container", () => {
  assert.equal(containerClass([".btn { margin: 0 auto }\n.hero .x { width: 1px; margin-inline: auto }\n.shell { width: min(90rem, calc(100% - 2.5rem)); margin-inline: auto; }"]), "shell");
  assert.equal(containerClass([".wrap{max-width:72rem;margin:0 auto}"]), "wrap");
  assert.equal(containerClass([".a { color: red }"]), "container");
});

test("removeBlock: takes the block, its comment and its line; the import goes when nothing else uses it", () => {
  const page = `---\nimport L from "@/layouts/Layout.astro";\nimport Cta from "@/components/Cta.astro";\nimport Faq from "@/components/Faq.astro";\n---\n<L>\n  <Faq />\n  <!-- cta -->\n  <Cta x="1" />\n  <Faq />\n  <section>c</section>\n</L>\n`;
  const labels = (src: string) => pageBlocks(src)!.map((b) => b.label);
  const noCta = removeBlock(page, 1);
  assert.deepEqual(labels(noCta), ["Faq", "Faq", "section"]);
  assert.doesNotMatch(noCta, /Cta|cta/);
  assert.match(noCta, /import Faq from/);
  // Another use of the same component keeps its import.
  assert.match(removeBlock(page, 0), /import Faq from/);
  assert.equal(removeBlock(removeBlock(page, 0), 1 + 0).includes("import Faq"), false);
  // Last block: the closing tag stays on its own line.
  assert.match(removeBlock(page, 3), /<Faq \/>\n<\/L>/);
  assert.throws(() => removeBlock(page, 9), /No such block/);
  // Insert then remove gives the page back.
  const added = insertComponent(page, "src/pages/a.astro", "src/components/New.astro", "", 1);
  assert.equal(removeBlock(added, 1), page);
});
