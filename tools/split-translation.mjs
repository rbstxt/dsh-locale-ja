#!/usr/bin/env node
/**
 * Split the captured in-box `en` dictionaries into balanced per-part files so
 * each part can be translated independently, and later merged back.
 *
 * Input:  the JSON produced by `tools/capture-dictionaries.mjs`
 * Output: translation/in/part-NN.json  ({ "<ns>": { "<key>": "<en>" } })
 *         translation/parts.json       (the part → namespace plan, for the merge step)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const sourcePath = process.argv[2] ?? '/tmp/locales.json';

/** Balanced namespace groups; each part is one translator's whole job. */
const PLAN = [
	['common', 'settings.locale', 'settings', 'approval'],
	['chat', 'plan', 'goal', 'skill'],
	['conversation'],
	['trajectory'],
	['settings.models', 'settings.theme', 'model'],
	['workspace', 'settings.plugins'],
	['settings.agentPreset', 'settings.pluginInventory', 'settings.permission', 'permission.access'],
	['subagent', 'cordis', 'deliverables'],
	['open-in-app', 'schedule.catalog', 'job', 'feedback', 'question', 'workflowRun'],
	[
		'sidebar',
		'sidebarDocumentPreview',
		'sidebarFiles',
		'sidebarRight',
		'sidebarCodePreview',
		'sidebarImage',
		'sidebarPdf',
		'slash.menu',
		'command',
		'reference',
		'session-log-download',
		'directory-browser',
		'documentMarkdown',
		'documentHtml',
	],
];

const captured = JSON.parse(readFileSync(sourcePath, 'utf8'));
const namespaces = Object.keys(captured).filter((k) => !k.startsWith('__'));
const planned = new Set(PLAN.flat());
const unplanned = namespaces.filter((ns) => !planned.has(ns));
if (unplanned.length > 0) throw new Error(`namespaces missing from the plan: ${unplanned.join(', ')}`);
const unknown = [...planned].filter((ns) => !namespaces.includes(ns));
if (unknown.length > 0) throw new Error(`plan names namespaces that were not captured: ${unknown.join(', ')}`);

mkdirSync(join(root, 'translation', 'in'), { recursive: true });
mkdirSync(join(root, 'translation', 'out'), { recursive: true });

const parts = [];
PLAN.forEach((group, index) => {
	const id = `part-${String(index + 1).padStart(2, '0')}`;
	const slice = {};
	let count = 0;
	for (const ns of group) {
		slice[ns] = captured[ns].en;
		count += Object.keys(captured[ns].en).length;
	}
	writeFileSync(join(root, 'translation', 'in', `${id}.json`), `${JSON.stringify(slice, null, 1)}\n`);
	parts.push({ id, namespaces: group, keys: count });
});
writeFileSync(join(root, 'translation', 'parts.json'), `${JSON.stringify(parts, null, 1)}\n`);
for (const part of parts) process.stdout.write(`${part.id}\t${String(part.keys).padStart(4)} keys\t${part.namespaces.join(', ')}\n`);
process.stdout.write(`total: ${parts.reduce((a, p) => a + p.keys, 0)} keys in ${parts.length} parts\n`);
