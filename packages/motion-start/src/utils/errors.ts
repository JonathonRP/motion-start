/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { noop } from './noop.js';

export type DevMessage = (check: boolean, message: string, code?: string) => void;

let warning: DevMessage = noop;
let invariant: DevMessage = noop;

if (process.env.NODE_ENV !== 'production') {
	warning = (check, message, code) => {
		if (!check && typeof console !== 'undefined') {
			console.warn(code ? `${message} (${code})` : message);
		}
	};

	invariant = (check, message, code): asserts check is true => {
		if (!check) {
			throw new Error(code ? `${message} (${code})` : message);
		}
	};
}

export { invariant, warning };
