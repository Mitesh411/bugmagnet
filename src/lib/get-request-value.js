import { resolveFieldBoundaryValue, resolveSizeValue } from './resolve-page-value.js';
import { generateFromRegex } from './regex-generator.js';

const type_flag = '_type',
	CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
	pad2 = n => String(n).padStart(2, '0'),
	getRandom = ctx => (ctx && typeof ctx.random === 'function' ? ctx.random : Math.random),
	getNow = ctx => (ctx && typeof ctx.now === 'function' ? ctx.now() : new Date()),
	randomInt = (rand, max) => Math.floor(rand() * max),
	luhnCheckDigit = function (digits) {
		let sum = 0,
			shouldDouble = true;
		for (let i = digits.length - 1; i >= 0; i--) {
			let d = parseInt(digits[i], 10);
			if (shouldDouble) {
				d *= 2;
				if (d > 9) {
					d -= 9;
				}
			}
			sum += d;
			shouldDouble = !shouldDouble;
		}
		return (10 - (sum % 10)) % 10;
	},
	generators = {
		literal: function (request) {
			return request.value;
		},
		size: function (request) {
			return resolveSizeValue(request);
		},
		uuid: function (request, ctx) {
			if (!ctx?.random && typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
				return crypto.randomUUID();
			}
			const rand = getRandom(ctx);
			return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
				const r = randomInt(rand, 16),
					v = c === 'x' ? r : ((r & 0x3) | 0x8);
				return v.toString(16);
			});
		},
		ulid: function (request, ctx) {
			const rand = getRandom(ctx);
			let time = getNow(ctx).getTime(),
				timeChars = '',
				randChars = '';
			for (let i = 0; i < 10; i++) {
				timeChars = CROCKFORD[time % 32] + timeChars;
				time = Math.floor(time / 32);
			}
			for (let i = 0; i < 16; i++) {
				randChars += CROCKFORD[randomInt(rand, 32)];
			}
			return timeChars + randChars;
		},
		timestamp: function (request, ctx) {
			const now = getNow(ctx);
			if (request.format === 'unix') {
				return String(Math.floor(now.getTime() / 1000));
			}
			if (request.format === 'ms') {
				return String(now.getTime());
			}
			return now.toISOString();
		},
		relativeDate: function (request, ctx) {
			const match = typeof request.offset === 'string' && /^([+-]?\d+)\s*([dhmy])$/i.exec(request.offset.trim());
			if (match) {
				const delta = parseInt(match[1], 10),
					unit = match[2].toLowerCase(),
					date = new Date(getNow(ctx).getTime());
				if (unit === 'd') {
					date.setUTCDate(date.getUTCDate() + delta);
				} else if (unit === 'h') {
					date.setUTCHours(date.getUTCHours() + delta);
				} else if (unit === 'm') {
					date.setUTCMonth(date.getUTCMonth() + delta);
				} else if (unit === 'y') {
					date.setUTCFullYear(date.getUTCFullYear() + delta);
				}
				if (request.format === 'iso') {
					return date.toISOString();
				}
				return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
			}
			return false;
		},
		uniqueEmail: function (request, ctx) {
			const now = getNow(ctx),
				rand = getRandom(ctx),
				prefix = (typeof request.prefix === 'string' && request.prefix) ? request.prefix : 'qa',
				domain = (typeof request.domain === 'string' && request.domain) ? request.domain : 'example.com',
				stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}`,
				suffix = String(1000 + randomInt(rand, 9000));
			return `${prefix}+${stamp}-${suffix}@${domain}`;
		},
		luhn: function (request, ctx) {
			const rand = getRandom(ctx),
				prefix = (typeof request.prefix === 'string' && /^\d+$/.test(request.prefix)) ? request.prefix : '411111',
				length = parseInt(request.length, 10) || 16;
			if (length < prefix.length + 1 || length > 19) {
				return false;
			}
			let body = prefix;
			while (body.length < length - 1) {
				body += String(randomInt(rand, 10));
			}
			{
				const validDigit = luhnCheckDigit(body),
					digit = request.valid === false ? (validDigit + 1) % 10 : validDigit;
				return body + String(digit);
			}
		},
		regex: function (request, ctx) {
			return generateFromRegex(request.pattern, getRandom(ctx));
		},
		fieldBoundary: function (request, ctx) {
			return resolveFieldBoundaryValue(request, ctx && ctx.field);
		}
	};

export function getRequestValue(request, context) {
	if (!request) {
		return false;
	}
	const generator = generators[request[type_flag]];
	if (!generator) {
		return false;
	}
	return generator(request, context);
}
