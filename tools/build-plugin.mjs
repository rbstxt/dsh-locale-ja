#!/usr/bin/env node
/**
 * Merge the translated parts into `locales/ja.json`, validate them against the
 * captured English source, and generate the browser half `lib/client.js`.
 *
 * Validation is deliberately strict: a language pack that ships a missing key
 * silently falls back to English, so a gap would only show up in the UI long
 * after the build. Failures are reported per namespace/key.
 *
 * Usage: node tools/build-plugin.mjs [--check]
 *   --check  validate and report without writing any file.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const checkOnly = process.argv.includes('--check');

const source = JSON.parse(readFileSync(join(root, 'translation', 'source-en-zh.json'), 'utf8'));
const sourceNs = Object.keys(source).filter((k) => !k.startsWith('__'));

const outDir = join(root, 'translation', 'out');
const parts = readdirSync(outDir).filter((f) => f.endsWith('.json')).sort();
if (parts.length === 0) throw new Error(`no translated parts in ${outDir}`);

const ja = {};
for (const file of parts) {
	const part = JSON.parse(readFileSync(join(outDir, file), 'utf8'));
	for (const [ns, dict] of Object.entries(part)) {
		if (ja[ns] !== undefined) throw new Error(`${file}: namespace "${ns}" is already defined by another part`);
		ja[ns] = dict;
	}
}

const problems = [];
const warnings = [];
for (const ns of sourceNs) {
	const en = source[ns].en;
	const translated = ja[ns];
	if (translated === undefined) {
		problems.push(`${ns}: namespace missing from the merged output`);
		continue;
	}
	const enKeys = Object.keys(en);
	const jaKeys = Object.keys(translated);
	for (const key of enKeys) {
		const value = translated[key];
		if (value === undefined) {
			problems.push(`${ns}.${key}: missing`);
			continue;
		}
		if (typeof value !== 'string' || value.trim() === '') {
			problems.push(`${ns}.${key}: empty or non-string translation`);
			continue;
		}
		const expected = [...en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
		const actual = [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
		if (expected.join(',') !== actual.join(',')) {
			problems.push(`${ns}.${key}: placeholder mismatch, expected [${expected.join(', ')}], got [${actual.join(', ')}]`);
		}
		if (value === en[key] && /[A-Za-z]{3}/.test(en[key])) {
			warnings.push(`${ns}.${key}: identical to English: ${JSON.stringify(en[key])}`);
		}
	}
	for (const key of jaKeys) if (!(key in en)) problems.push(`${ns}.${key}: not a key of the English source (stale/typo)`);
}
for (const ns of Object.keys(ja)) if (!sourceNs.includes(ns)) problems.push(`${ns}: namespace not present in the captured source`);

const keyCount = sourceNs.reduce((a, ns) => a + Object.keys(source[ns].en).length, 0);
process.stdout.write(`namespaces: ${sourceNs.length}\nkeys: ${keyCount}\nproblems: ${problems.length}\nwarnings: ${warnings.length}\n`);
if (warnings.length > 0) for (const w of warnings) process.stdout.write(`  ~ ${w}\n`);
if (problems.length > 0) {
	for (const p of problems) process.stdout.write(`  ! ${p}\n`);
	process.exitCode = 1;
	if (!checkOnly) throw new Error('translation validation failed; refusing to generate the plugin bundle');
}
if (checkOnly) process.exit(process.exitCode ?? 0);

/* ── write the merged pack the plugin actually loads ─────────────────────── */
mkdirSync(join(root, 'locales'), { recursive: true });
writeFileSync(join(root, 'locales', 'ja.json'), `${JSON.stringify({ language: { id: 'ja', label: '日本語', fallback: 'en' }, namespaces: ja }, null, 1)}\n`);

/* ── generate the browser half ───────────────────────────────────────────── */
const dictionaryLiteral = JSON.stringify(ja);

/**
 * The sans stack. Noto Sans JP leads, then the Japanese and Chinese families
 * macOS and Windows ship, then the tail DSH already uses. A machine without
 * Noto Sans JP installed still gets a real Japanese face instead of a
 * fallback that renders kanji through a Chinese font.
 */
const FONT_SANS = [
	'"Noto Sans JP"',
	'"Noto Sans CJK JP"',
	'-apple-system',
	'BlinkMacSystemFont',
	'"Segoe UI"',
	'"Hiragino Sans"',
	'"Hiragino Kaku Gothic ProN"',
	'"Yu Gothic UI"',
	'"Yu Gothic"',
	'Meiryo',
	'"PingFang SC"',
	'"Microsoft YaHei"',
	'"Helvetica Neue"',
	'Helvetica',
	'Arial',
	'sans-serif',
].join(', ');

/** The mono stack: Geist Mono leads, then DSH's code stack unchanged. */
const FONT_MONO = [
	'"Geist Mono"',
	'"SF Mono"',
	'"JetBrains Mono"',
	'"Fira Code"',
	'Consolas',
	'"Liberation Mono"',
	'Menlo',
	'Courier',
	'"PingFang SC"',
	'"Microsoft YaHei"',
	'monospace',
].join(', ');

/**
 * Every typography token in the client tree resolves its family through one of
 * these four variables, so one rule restyles the whole GUI. `--dsw-font-family`
 * and `--dsw-font` carry sans text; `--ds-font-family-code` and `--dsw-font-mono`
 * carry code, terminals and other monospace surfaces. The first two are defined
 * by `@deepseek-ai/dsh-client-ui-theme` on `:root`; the last two the client tree
 * only ever reads, so they currently fall through to their inline fallbacks.
 *
 * `html:root` outranks that `:root` block on specificity, so the override wins
 * no matter which stylesheet the shell appends first.
 */
const FONT_CSS = `html:root{--dsw-font-family:${FONT_SANS};--dsw-font:${FONT_SANS};--ds-font-family-code:${FONT_MONO};--dsw-font-mono:${FONT_MONO}}`;

const client = `/**
 * Browser half of the DSH Japanese language pack (generated file).
 *
 * The shell loads this as a classic script through
 * \`window.__ModuleLoader__.load({ id, factory })\`; executing it only registers
 * the factory, and the factory's body runs when the cordis client runtime
 * materializes the plugin.
 *
 * The plugin contributes a whole locale rather than overriding copy:
 * \`locale.addLanguage\` registers the selectable "日本語" entry, and one
 * \`locale.register(ns, 'ja', dict)\` per namespace supplies the translations.
 * Keys the pack does not carry fall back through the language's declared
 * \`en\` chain, so a gap degrades to English instead of showing a raw key.
 *
 * Generated by tools/build-plugin.mjs. Do not edit by hand. Run
 * \`node tools/build-plugin.mjs\` after changing translation/out/*.json.
 */
window.__ModuleLoader__.load({
	id: "dsh-locale-ja",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		/** The locale this pack owns; \`en\` is the global fallback terminal. */
		const LANGUAGE = ${JSON.stringify({ id: 'ja', label: '日本語', fallback: 'en' })};
		/** namespace -> { key: Japanese copy }, one entry per in-box UI namespace. */
		const DICTIONARIES = ${dictionaryLiteral};
		/** The Japanese typography override described in tools/build-plugin.mjs. */
		const FONT_CSS = ${JSON.stringify(FONT_CSS)};

		/** Required service: the locale registry that owns the catalog. */
		const inject = ["locale"];

		/**
		 * Register the language definition, every namespace dictionary, and the
		 * typography override as owned effects, so unloading the plugin leaves no
		 * locale and no stylesheet behind.
		 *
		 * The font rule is unconditional: a machine loading this pack wants Japanese
		 * UI typography whether or not the active locale has resolved to \`ja\` yet.
		 * @param ctx - client cordis context.
		 */
		function apply(ctx) {
			ctx.effect(() => ctx.locale.addLanguage(LANGUAGE), "dsh-locale-ja: language");
			for (const [ns, dict] of Object.entries(DICTIONARIES)) {
				ctx.effect(() => ctx.locale.register(ns, LANGUAGE.id, dict), \`dsh-locale-ja: \${ns} dictionary\`);
			}
			ctx.effect(() => {
				if (typeof document === "undefined") return;
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-locale-ja";
				tag.dataset.pluginCss = "dsh-locale-ja/typography";
				tag.textContent = FONT_CSS;
				document.head.appendChild(tag);
				return () => {
					tag.remove();
				};
			}, "dsh-locale-ja: Japanese typography");
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
`;
writeFileSync(join(root, 'lib', 'client.js'), client);
process.stdout.write(`wrote locales/ja.json and lib/client.js (${(Buffer.byteLength(client) / 1024).toFixed(1)} KiB)\n`);
