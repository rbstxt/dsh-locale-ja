#!/usr/bin/env node
/**
 * Self-test the generated browser half without a browser.
 *
 * `lib/client.js` is not an ES module. It is a classic script whose only job is
 * to call `window.__ModuleLoader__.load({ id, factory })`, exactly like every
 * in-box client bundle. This harness reproduces that contract in a VM with a
 * recording mock of the `locale` service, so a broken bundle (wrong id, missing
 * `inject`, a namespace registered twice, a key that drifted from
 * `locales/ja.json`) fails here instead of silently falling back to English in
 * the GUI.
 *
 * Usage: node tools/verify-client.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const pack = JSON.parse(readFileSync(join(root, 'locales', 'ja.json'), 'utf8'));

let registration;
const sandbox = { console };
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
sandbox.__ModuleLoader__ = {
	load(value) {
		registration = value;
	},
};
vm.createContext(sandbox);
new vm.Script(readFileSync(join(root, 'lib', 'client.js'), 'utf8'), { filename: 'lib/client.js' }).runInContext(sandbox, { timeout: 20_000 });

const failures = [];
const check = (condition, message) => {
	if (!condition) failures.push(message);
};

check(registration !== undefined, 'the bundle never called window.__ModuleLoader__.load');
check(registration?.id === 'dsh-locale-ja', `bundle id is ${JSON.stringify(registration?.id)}, expected "dsh-locale-ja"`);
check(typeof registration?.factory === 'function', 'registration carries no factory');

let exports;
try {
	exports = registration.factory(() => {
		throw new Error('the language pack must not require any module');
	});
} catch (error) {
	failures.push(`factory threw: ${error.message}`);
}

check(Array.isArray(exports?.inject), 'missing `inject` export');
check(exports?.inject?.includes('locale'), '`inject` must name the `locale` service');
check(typeof exports?.apply === 'function', 'missing `apply` export');

const languages = [];
const dicts = new Map();
const disposed = [];
const ctx = {
	effect(execute, label) {
		const dispose = execute();
		disposed.push({ label, dispose });
		return dispose;
	},
	locale: {
		addLanguage(language) {
			languages.push(language);
			return () => {};
		},
		register(ns, locale, dict) {
			if (dicts.has(ns)) failures.push(`namespace ${ns} registered twice; the locale registry throws on a duplicate (ns, locale)`);
			dicts.set(ns, { locale, dict });
			return () => {};
		},
	},
};

try {
	exports.apply(ctx);
} catch (error) {
	failures.push(`apply threw: ${error.message}`);
}

check(languages.length === 1, `expected exactly one addLanguage call, saw ${languages.length}`);
check(languages[0]?.id === pack.language.id, `registered language id is ${JSON.stringify(languages[0]?.id)}`);
check(languages[0]?.label === pack.language.label, `registered language label is ${JSON.stringify(languages[0]?.label)}`);
check(languages[0]?.fallback === 'en', `language fallback is ${JSON.stringify(languages[0]?.fallback)}`);

const expectedNs = Object.keys(pack.namespaces);
check(dicts.size === expectedNs.length, `registered ${dicts.size} namespaces, expected ${expectedNs.length}`);
for (const ns of expectedNs) {
	const entry = dicts.get(ns);
	if (entry === undefined) {
		failures.push(`namespace ${ns} was never registered`);
		continue;
	}
	if (entry.locale !== pack.language.id) failures.push(`${ns}: registered under locale ${JSON.stringify(entry.locale)}`);
	const expected = pack.namespaces[ns];
	const got = entry.dict;
	const missing = Object.keys(expected).filter((key) => typeof got[key] !== 'string' || got[key] === '');
	const extra = Object.keys(got).filter((key) => !(key in expected));
	if (missing.length > 0) failures.push(`${ns}: ${missing.length} keys missing or empty (${missing.slice(0, 5).join(', ')})`);
	if (extra.length > 0) failures.push(`${ns}: ${extra.length} unexpected keys (${extra.slice(0, 5).join(', ')})`);
	for (const key of Object.keys(expected)) if (got[key] !== expected[key]) failures.push(`${ns}.${key}: bundle value differs from locales/ja.json`);
}

const total = expectedNs.reduce((a, ns) => a + Object.keys(pack.namespaces[ns]).length, 0);
if (failures.length > 0) {
	for (const failure of failures) process.stdout.write(`  ! ${failure}\n`);
	process.stdout.write(`FAILED: ${failures.length} problem(s)\n`);
	process.exit(1);
}
process.stdout.write(`ok: ${languages[0].label} (${languages[0].id}), ${dicts.size} namespaces, ${total} keys, ${disposed.length} owned effects\n`);
