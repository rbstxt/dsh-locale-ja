#!/usr/bin/env node
/**
 * Post-translation consistency pass over translation/out/*.json.
 *
 * The ten parts were translated independently, so identical English strings
 * landed on different Japanese renderings in a few places, and the half-width
 * space between Latin words and Japanese was applied unevenly.
 *
 * Usage:
 *   node tools/consistency-pass.mjs          # report the changes only
 *   node tools/consistency-pass.mjs --write  # rewrite translation/out/*.json
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const write = process.argv.includes('--write');

/* ── 1. same English -> same Japanese ────────────────────────────────────── */
const OVERRIDES = {
	'settings.plugins': { webSearchApiKey: 'API キー' },
	command: { 'status.applying': '適用中…' },
	model: { 'trigger.loading': 'モデルを読み込み中…' },
	sidebarDocumentPreview: { loading: '読み取り中…' },
	sidebarFiles: { loading: '読み取り中…' },
	reference: { 'time.now': 'たった今' },
	chat: {
		'message.turnProcess.toolCalls.one': 'ツール呼び出し {count} 件',
		'message.turnProcess.toolCalls.other': 'ツール呼び出し {count} 件',
		/* Time units are localized; token units (tok, tok/s, K, M) stay ASCII,
		 * mirroring the Chinese source's treatment of the same strings. */
		'duration.compactSeconds': '{seconds}秒',
		'duration.compactMinutes': '{minutes}分{seconds}秒',
		'duration.milliseconds': '{milliseconds}ミリ秒',
		'duration.seconds': '{seconds}秒',
		'duration.minutes': '{minutes}分{seconds}秒',
	},
	job: {
		'duration.seconds': '{seconds}秒',
		'duration.minutes': '{minutes}分{seconds}秒',
		'duration.hours': '{hours}時間{minutes}分',
	},
	subagent: {
		'duration.seconds': '{seconds}秒',
		'duration.minutes': '{minutes}分{seconds}秒',
		'duration.hours': '{hours}時間{minutes}分{seconds}秒',
		'duration.days': '{days}日',
		'duration.daysHours': '{days}日{hours}時間',
		'duration.months': '約{months}か月',
		'duration.monthsDays': '約{months}か月{days}日',
		'duration.years': '約{years}年',
		'duration.yearsMonths': '約{years}年{months}か月',
		'duration.exactDays': '{days}日{hours}時間{minutes}分{seconds}秒',
	},
	trajectory: {
		'unit.milliseconds': '{value} ミリ秒',
		'unit.seconds': '{value} 秒',
	},
	/* "Steer" is DSH's own verb for sending a message that redirects a run in
	 * progress; the Chinese dictionary renders it 插话发送 ("interject"), so the
	 * Japanese pack uses 割り込み送信 rather than the vague 操作. */
	conversation: {
		'input.send.steer': 'メッセージを割り込み送信',
		'settings.enter.steer': '割り込み送信',
		'queue.steer': 'キュー内メッセージを割り込み送信',
		'queue.steer.unavailable': '割り込み送信はエージェントの実行中のみ利用できます',
		'queue.steerFailed': '割り込み送信に失敗しました。再試行してください。',
		'placeholder.steerQueue': 'Cmd/Ctrl+Enter でキュー内の全メッセージを割り込み送信',
	},
	workspace: { 'search.placeholder': 'セッションを検索…' },
};

/* ── 2. spacing between Latin words and Japanese ─────────────────────────── */
/**
 * The pack follows the usual Japanese-typography convention of one half-width
 * space between a Latin word and Japanese text (`Web 検索`, `DeepSeek の検索`).
 *
 * Only that boundary is normalized here. Numerals and placeholders are left
 * exactly as translated: a number belongs tight against its counter (`{n}件`,
 * `{seconds}秒`, `1回`) but spaced before a particle (`0.1 は`, `{turn} へ`),
 * and no cheap rule separates those two cases. A mechanical pass over 1257
 * strings did more harm than good when it tried.
 */
const JP = '\\u3040-\\u30ff\\u4e00-\\u9fff';
const spaceLatinBefore = new RegExp(`([A-Za-z])(?=[${JP}])`, 'g');
const spaceLatinAfter = new RegExp(`(?<=[${JP}])([A-Za-z])`, 'g');

/**
 * Normalize the Latin/Japanese word boundary in one value.
 * @param key - the dictionary key (reserved for future key-scoped rules).
 * @param value - the Japanese string.
 * @returns the normalized string.
 */
function normalizeSpacing(key, value) {
	if (value.includes('://') || value.includes('@')) return value;
	return value.replace(spaceLatinBefore, '$1 ').replace(spaceLatinAfter, ' $1');
}

/* ── apply ───────────────────────────────────────────────────────────────── */
const files = readdirSync(join(root, 'translation', 'out')).filter((f) => f.endsWith('.json')).sort();
let overrides = 0;
let spacings = 0;
let total = 0;
const diffs = [];
for (const file of files) {
	const path = join(root, 'translation', 'out', file);
	const part = JSON.parse(readFileSync(path, 'utf8'));
	let changed = false;
	for (const [ns, dict] of Object.entries(part)) {
		for (const [key, value] of Object.entries(dict)) {
			total += 1;
			let next = value;
			const override = OVERRIDES[ns]?.[key];
			if (override !== undefined) {
				if (next !== override) overrides += 1;
				next = override;
			}
			const spaced = normalizeSpacing(key, next);
			if (spaced !== next) {
				spacings += 1;
				if (!write && diffs.length < 80) diffs.push(`${ns}.${key}\n    - ${next}\n    + ${spaced}`);
				next = spaced;
			}
			if (next !== value) {
				dict[key] = next;
				changed = true;
			}
		}
	}
	if (changed && write) writeFileSync(path, `${JSON.stringify(part, null, 1)}\n`);
}

process.stdout.write(`keys: ${total}\nterminology overrides applied: ${overrides}\nspacing normalizations: ${spacings}\n`);
if (!write) {
	for (const d of diffs) process.stdout.write(`  ~ ${d}\n`);
	process.stdout.write('(report only; pass --write to update translation/out/*.json)\n');
}
