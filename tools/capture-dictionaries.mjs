#!/usr/bin/env node
/**
 * Capture every `ctx.locale.register(...)` dictionary from the installed
 * in-box DSH client bundles, without running a browser.
 *
 * Each bundle is a classic script that calls
 * `window.__ModuleLoader__.load({ id, factory })`. We capture the factory,
 * materialize it against a permissive `require`, then call its cordis `apply`
 * with a mocked client context whose `locale.register` records everything.
 *
 * Output: JSON on stdout (or --out <file>) shaped as
 *   { "<namespace>": { "<locale>": { "<key>": "<text>" } } }
 * plus a `__meta` entry listing the owning package per namespace.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const PKG_ROOT = '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai';

/**
 * A callable object that answers any property/method with itself and
 * enumerates every identifier seen in the bundle.
 *
 * Rolldown's `__toESM(mod, 1)` helper copies a module's *enumerable own keys*
 * onto a fresh object, so a proxy that hides its keys silently loses every
 * named export (`react.memo` becomes undefined). Enumerating the bundle's own
 * identifier tokens makes every property the code might read visible.
 * @param names - identifier tokens collected from the bundle source.
 * @returns the permissive proxy.
 */
function createAnything(names) {
	const target = function anything() {};
	const own = [...new Set([...Reflect.ownKeys(target), ...names])];
	const proxy = new Proxy(target, {
		get(_t, prop) {
			if (prop === 'then') return undefined;
			if (prop === Symbol.toPrimitive) return () => '';
			if (prop === Symbol.iterator) return function* yieldOne() { yield proxy; };
			if (prop === Symbol.asyncIterator) return function* yieldOne() { yield proxy; };
			if (prop === 'toString') return () => '';
			if (prop === 'valueOf') return () => 0;
			return proxy;
		},
		apply() {
			return proxy;
		},
		construct() {
			return proxy;
		},
		has() {
			return true;
		},
		ownKeys() {
			return own;
		},
		getOwnPropertyDescriptor(_t, prop) {
			const existing = Reflect.getOwnPropertyDescriptor(target, prop);
			if (existing !== undefined) return existing;
			return { configurable: true, enumerable: true, writable: true, value: proxy };
		},
	});
	return proxy;
}

/** A DOM-ish stub sufficient for the bundles' style-tag injection. */
function makeStyle() {
	return new Proxy(
		{},
		{
			get(_t, prop) {
				if (prop === 'getPropertyValue') return () => '';
				if (prop === 'setProperty') return () => {};
				if (prop === 'removeProperty') return () => '';
				return '';
			},
			set() {
				return true;
			},
		},
	);
}

function makeDocument() {
	const makeEl = () => ({
		dataset: {},
		style: makeStyle(),
		textContent: '',
		setAttribute() {},
		removeAttribute() {},
		appendChild() {},
		remove() {},
		classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
	});
	return {
		head: makeEl(),
		body: makeEl(),
		documentElement: makeEl(),
		createElement: makeEl,
		createTextNode: () => ({}),
		querySelector: () => null,
		querySelectorAll: () => [],
		getElementById: () => null,
		addEventListener() {},
		removeEventListener() {},
	};
}

/** Load one client bundle in an isolated VM context and return its factory. */
function loadFactory(bundlePath, code = readFileSync(bundlePath, 'utf8')) {
	let captured;
	const sandbox = {
		console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
		document: makeDocument(),
		navigator: { languages: ['ja'], language: 'ja', userAgent: 'node' },
		location: { href: 'http://localhost/', origin: 'http://localhost' },
		process: { env: {}, platform: 'darwin' },
		setTimeout,
		clearTimeout,
		setInterval,
		clearInterval,
		queueMicrotask,
		URL,
		URLSearchParams,
		AbortController,
		AbortSignal,
		TextEncoder,
		TextDecoder,
		structuredClone,
		fetch: () => Promise.reject(new Error('no network')),
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
		requestAnimationFrame: (fn) => setTimeout(fn, 0),
		cancelAnimationFrame: clearTimeout,
		addEventListener() {},
		removeEventListener() {},
		dispatchEvent() {},
		getComputedStyle: () => ({}),
		crypto: globalThis.crypto,
	};
	sandbox.window = sandbox;
	sandbox.self = sandbox;
	sandbox.globalThis = sandbox;
	sandbox.__ModuleLoader__ = {
		load(registration) {
			captured = registration;
		},
	};
	vm.createContext(sandbox);
	new vm.Script(code, { filename: bundlePath }).runInContext(sandbox, { timeout: 20_000 });
	if (captured === undefined) throw new Error('bundle never called window.__ModuleLoader__.load');
	return captured;
}

/** Build the mocked client context handed to a bundle's `apply`. */
function makeContext(record, anything) {
	const locale = {
		register(...args) {
			const [ns, a, b] = args;
			if (typeof ns !== 'string') return () => {};
			if (typeof a === 'string') {
				if (b !== undefined && b !== null && typeof b === 'object') record(ns, a, b);
			} else if (a !== null && typeof a === 'object') {
				for (const [loc, dict] of Object.entries(a)) {
					if (dict !== null && typeof dict === 'object') record(ns, loc, dict);
				}
			}
			return () => {};
		},
		bind: () => (key) => String(key),
		addLanguage: () => () => {},
		getSnapshot: () => ({ active: 'en', locales: [], revision: 0 }),
		getLocale: () => ({ active: 'en', locales: [], revision: 0 }),
		subscribe: () => () => {},
	};
	const slots = new Proxy(
		{
			inject: () => () => {},
			register: () => () => {},
			entries: () => [],
			entriesOfSlot: () => [],
			getVersion: () => 0,
			subscribe: () => () => {},
			installLocale: () => {},
			provideRoot: () => () => {},
		},
		{
			get(target, prop) {
				if (prop in target) return target[prop];
				if (prop === 'then') return undefined;
				return anything;
			},
		},
	);
	/** Services the bundle provided; the locale package provides its own runtime. */
	const provided = new Map();
	/* A durable settings scope whose absent stored value makes both the locale
	 * and theme runtimes skip scope adoption; without it their `adopt()` reads
	 * a permissive object and publishes a nonsense preference. */
	const scopeHost = {
		bind: () => scopeProxy,
		getSnapshot: () => ({ value: undefined, revision: 0 }),
		subscribe: () => () => {},
		describe: () => anything,
		read: async () => undefined,
		write: async () => {},
	};
	const scopeProxy = new Proxy(scopeHost, {
		get(target, prop) {
			if (prop in target) return target[prop];
			if (prop === 'then') return undefined;
			return anything;
		},
	});
	const ctx = {
		locale,
		slots,
		effect(fn) {
			try {
				const dispose = fn();
				return typeof dispose === 'function' ? dispose : () => {};
			} catch {
				return () => {};
			}
		},
		get: (name) => provided.get(name) ?? anything,
		on: () => () => {},
		once: () => () => {},
		emit: () => {},
		provide(name, value) {
			if (typeof name === 'string') provided.set(name, value);
			return () => {};
		},
		set: () => {},
		inject: () => {},
		internal: anything,
		remote: anything,
		settingsScope: scopeProxy,
		logger: { debug() {}, info() {}, warn() {}, error() {} },
		config: {},
	};
	return {
		ctx: new Proxy(ctx, {
			get(target, prop) {
				if (prop in target) return target[prop];
				if (prop === 'then') return undefined;
				return anything;
			},
			has() {
				return true;
			},
		}),
		provided,
	};
}

/**
 * Fold a LocaleRuntime instance's internal dictionary map into the record.
 * The locale package builds its own runtime instead of calling `ctx.locale`,
 * so a runtime provided during `apply` is the only way to see its base
 * `common` and `settings.locale` dictionaries.
 * @param runtime - value provided under the `locale` service name.
 * @param record - capture sink.
 */
function drainRuntime(runtime, record) {
	const dicts = runtime?.dicts;
	/* The runtime is constructed inside the VM realm, so its Map fails a
	 * cross-realm `instanceof`; duck-type the accessors instead. */
	if (typeof dicts?.get !== 'function' || typeof dicts?.keys !== 'function') return;
	for (const ns of dicts.keys()) {
		const locales = dicts.get(ns);
		if (typeof locales?.get !== 'function' || typeof locales?.keys !== 'function') continue;
		for (const loc of locales.keys()) {
			const dict = locales.get(loc);
			if (dict !== null && typeof dict === 'object') record(ns, loc, dict);
		}
	}
}

/** Run one package's client bundle and return `{ ns: { locale: keys } }`. */
function capturePackage(pkgName, bundlePath) {
	const out = {};
	const record = (ns, locale, dict) => {
		const clean = {};
		for (const [k, v] of Object.entries(dict)) {
			if (typeof v === 'string') clean[k] = v;
		}
		if (Object.keys(clean).length === 0) return;
		((out[ns] ??= {}))[locale] = { ...(out[ns]?.[locale] ?? {}), ...clean };
	};
	const source = readFileSync(bundlePath, 'utf8');
	const tokens = new Set(source.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? []);
	const anything = createAnything(tokens);
	const registration = loadFactory(bundlePath, source);
	let exports;
	try {
		exports = registration.factory(() => anything);
	} catch (error) {
		return { out, error: `factory threw: ${error.message}` };
	}
	const plugin = typeof exports?.apply === 'function' ? exports : exports?.default;
	if (typeof plugin?.apply !== 'function') return { out, error: 'no apply export' };
	const { ctx, provided } = makeContext(record, anything);
	try {
		plugin.apply(ctx);
	} catch (error) {
		drainRuntime(provided.get('locale'), record);
		return { out, error: `apply threw after registration: ${error.message}` };
	}
	drainRuntime(provided.get('locale'), record);
	return { out };
}

const packages = readdirSync(PKG_ROOT).filter((name) => name.startsWith('dsh-')).sort();
const result = {};
const meta = {};
const diagnostics = [];
for (const pkgName of packages) {
	const bundlePath = join(PKG_ROOT, pkgName, 'lib', 'client.js');
	try {
		if (!statSync(bundlePath).isFile()) continue;
	} catch {
		continue;
	}
	const { out, error } = capturePackage(pkgName, bundlePath);
	const nsList = Object.keys(out);
	if (error !== undefined) diagnostics.push({ package: pkgName, error, namespaces: nsList });
	for (const [ns, locales] of Object.entries(out)) {
		if (result[ns] !== undefined) {
			diagnostics.push({ package: pkgName, error: `namespace ${ns} already captured from ${meta[ns]}` });
		}
		result[ns] = { ...(result[ns] ?? {}), ...locales };
		meta[ns] ??= pkgName;
	}
}

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const payload = JSON.stringify({ __meta: meta, __diagnostics: diagnostics, ...result }, null, 1);
if (outIndex !== -1 && args[outIndex + 1] !== undefined) writeFileSync(args[outIndex + 1], payload);
else process.stdout.write(payload);

const totals = Object.entries(result).map(([ns, locales]) => {
	const n = Object.keys(locales.en ?? locales.zh ?? {}).length;
	return `${ns}\t${Object.keys(locales).sort().join(',')}\t${n}`;
});
process.stderr.write(`namespaces: ${Object.keys(result).length}\n`);
process.stderr.write(`keys(unique ns/key): ${Object.values(result).reduce((a, l) => a + Object.keys(l.en ?? l.zh ?? {}).length, 0)}\n`);
process.stderr.write(`diagnostics: ${diagnostics.length}\n`);
if (args.includes('--verbose')) {
	process.stderr.write(totals.sort().join('\n') + '\n');
	for (const d of diagnostics) process.stderr.write(`  ! ${d.package}: ${d.error}\n`);
}
