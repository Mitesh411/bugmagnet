const type_flag = '_type',
	CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
	MAX_REGEX_LENGTH = 256,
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
	expandCharClass = function (body) {
		let chars = '';
		for (let i = 0; i < body.length; i++) {
			if (body[i] === '\\' && i + 1 < body.length) {
				const next = body[++i];
				if (next === 'd') {
					chars += '0123456789';
				} else if (next === 'w') {
					chars += 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';
				} else {
					chars += next;
				}
			} else if (i + 2 < body.length && body[i + 1] === '-') {
				const start = body.charCodeAt(i),
					end = body.charCodeAt(i + 2);
				for (let code = start; code <= end; code++) {
					chars += String.fromCharCode(code);
				}
				i += 2;
			} else {
				chars += body[i];
			}
		}
		return chars || 'a';
	},
	generateFromRegex = function (pattern, rand) {
		if (!pattern || typeof pattern !== 'string') {
			return false;
		}
		const source = pattern.replace(/^\^/, '').replace(/\$$/, '');
		let out = '',
			i = 0;
		while (i < source.length && out.length < MAX_REGEX_LENGTH) {
			let pool,
				minCount = 1,
				maxCount = 1;
			if (source[i] === '[') {
				const end = source.indexOf(']', i + 1);
				if (end === -1) {
					pool = '[';
					i++;
				} else {
					pool = expandCharClass(source.slice(i + 1, end));
					i = end + 1;
				}
			} else if (source[i] === '\\' && i + 1 < source.length) {
				const esc = source[++i];
				if (esc === 'd') {
					pool = '0123456789';
				} else if (esc === 'w') {
					pool = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';
				} else if (esc === 's') {
					pool = ' ';
				} else {
					pool = esc;
				}
				i++;
			} else if (source[i] === '.') {
				pool = 'abcdefghijklmnopqrstuvwxyz0123456789';
				i++;
			} else if (source[i] === '(' || source[i] === ')') {
				i++;
				continue;
			} else {
				pool = source[i++];
			}
			if (source[i] === '{') {
				const close = source.indexOf('}', i + 1);
				if (close !== -1) {
					const parts = source.slice(i + 1, close).split(',').map(s => s.trim()),
						parsedMin = parseInt(parts[0], 10);
					if (Number.isFinite(parsedMin) && parsedMin >= 0) {
						minCount = parsedMin;
						if (parts.length === 1) {
							maxCount = parsedMin;
						} else if (parts[1] === '') {
							maxCount = Math.min(parsedMin + 4, 16);
						} else {
							const parsedMax = parseInt(parts[1], 10);
							maxCount = Number.isFinite(parsedMax) && parsedMax >= minCount ? Math.min(parsedMax, 32) : minCount;
						}
					}
					i = close + 1;
				}
			} else if (source[i] === '+') {
				minCount = 1;
				maxCount = 4;
				i++;
			} else if (source[i] === '*') {
				minCount = 0;
				maxCount = 3;
				i++;
			} else if (source[i] === '?') {
				minCount = 0;
				maxCount = 1;
				i++;
			}
			const count = minCount + (maxCount > minCount ? randomInt(rand, maxCount - minCount + 1) : 0);
			for (let c = 0; c < count && out.length < MAX_REGEX_LENGTH; c++) {
				out += pool[randomInt(rand, pool.length)];
			}
		}
		return out;
	},
	generators = {
		literal: function (request) {
			return request.value;
		},
		size: function (request) {
			const size = parseInt(request.size, 10);
			if (!request.template || typeof (request.template) !== 'string' || !(size > 0)) {
				return false;
			}
			let value = request.template;
			while (value.length < size) {
				value += request.template;
			}
			return value.substring(0, size);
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
			const field = (ctx && ctx.field) || {},
				boundary = request.boundary,
				step = Number.isFinite(field.step) && field.step > 0 ? field.step : 1;
			if (boundary === 'maxLength') {
				const len = Number.isFinite(field.maxLength) && field.maxLength > 0 ? field.maxLength : 255;
				return 'a'.repeat(Math.min(len, 65536));
			}
			if (boundary === 'maxLengthPlusOne') {
				const len = Number.isFinite(field.maxLength) && field.maxLength > 0 ? field.maxLength + 1 : 256;
				return 'a'.repeat(Math.min(len, 65537));
			}
			if (boundary === 'minLengthMinusOne') {
				const len = Number.isFinite(field.minLength) && field.minLength > 1 ? field.minLength - 1 : 0;
				return 'a'.repeat(len);
			}
			if (boundary === 'minMinusStep') {
				const base = Number.isFinite(field.min) ? field.min : 0;
				return String(Number((base - step).toFixed(6)));
			}
			if (boundary === 'maxPlusStep') {
				const base = Number.isFinite(field.max) ? field.max : 999999999;
				return String(Number((base + step).toFixed(6)));
			}
			return false;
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
