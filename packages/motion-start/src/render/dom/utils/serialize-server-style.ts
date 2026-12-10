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

export function serializeServerStyle(style: Record<string, unknown>) {
	return Object.entries(style)
		.filter(([key, value]) => !/[;:{}\s]/.test(key) && value != null && !isMotionValue(value))
		.map(([key, value]) => {
			const serializedValue = String(value).replaceAll('\\', '\\00005c').replaceAll(';', '\\00003b');
			return `${getServerStyleName(key)}: ${serializedValue};`;
		})
		.join(' ');
}
