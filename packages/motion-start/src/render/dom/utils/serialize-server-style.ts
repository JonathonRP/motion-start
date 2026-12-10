import { isMotionValue } from '../../../value/utils/is-motion-value.js';
import { camelToDash } from './camel-to-dash.js';

export function isCustomStyleProperty(key: string) {
	return key.startsWith('--') || key.includes('-');
}

export function getServerStyleName(key: string) {
	if (key.startsWith('--')) return key;

	const name = camelToDash(key);
	return /^(webkit|moz|ms|o)-/.test(name) ? `-${name}` : name;
}

function escapeServerStyleValue(raw: string) {
	if (!raw.includes('\\') && !raw.includes(';')) return raw;

	let result = '';
	let i = 0;

	while (i < raw.length) {
		const ch = raw[i];
		if (ch === '\\') {
			let runEnd = i + 1;
			while (runEnd < raw.length && raw[runEnd] === '\\') {
				runEnd++;
			}
			const runLength = runEnd - i;
			if (runEnd === raw.length) {
				result += runLength % 2 === 1 ? `${raw.slice(i, runEnd - 1)}\\00005c` : raw.slice(i, runEnd);
			} else if (raw[runEnd] === ';') {
				result += runLength % 2 === 1 ? `${raw.slice(i, runEnd - 1)}\\00003b` : `${raw.slice(i, runEnd)}\\00003b`;
				runEnd++;
			} else {
				result += raw.slice(i, runEnd);
			}
			i = runEnd;
		} else if (ch === ';') {
			result += '\\00003b';
			i++;
		} else {
			let nextSpecial = i + 1;
			while (nextSpecial < raw.length && raw[nextSpecial] !== '\\' && raw[nextSpecial] !== ';') {
				nextSpecial++;
			}
			result += raw.slice(i, nextSpecial);
			i = nextSpecial;
		}
	}

	return result;
}

export function serializeServerStyle(style: Record<string, unknown>) {
	return Object.entries(style)
		.filter(([key, value]) => !/[;:{}\s]/.test(key) && value != null && !isMotionValue(value))
		.map(([key, value]) => `${getServerStyleName(key)}: ${escapeServerStyleValue(String(value))};`)
		.join(' ');
}
