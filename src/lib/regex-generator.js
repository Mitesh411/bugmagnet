// Generates a string that matches a regular expression, for test data.
// Supports literals, ., character classes (ranges, negation, escapes), \d \w \s and their
// negations, groups (capturing, non-capturing, named), alternation and quantifiers.
// Backreferences repeat what their group produced. Anchors, word boundaries and
// lookarounds produce no characters. Patterns over MAX_REGEX_LENGTH or that the
// browser cannot compile are refused; output is capped at MAX_OUTPUT_LENGTH.
const MAX_REGEX_LENGTH = 256,
	MAX_OUTPUT_LENGTH = 256,
	DIGITS = '0123456789',
	WORD = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_',
	SPACE = ' ',
	PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join(''),
	DOT = 'abcdefghijklmnopqrstuvwxyz0123456789',
	OPEN_REPEAT_EXTRA = 4,
	MAX_REPEAT = 32,
	MAX_ATTEMPTS = 25,
	without = (pool, remove) => Array.from(pool).filter(c => !remove.includes(c)).join('');

function escapeClass(letter) {
	const map = { d: DIGITS, w: WORD, s: SPACE, D: without(PRINTABLE, DIGITS), W: without(PRINTABLE, WORD), S: without(PRINTABLE, ' ') },
		simple = { n: '\n', t: '\t', r: '\r', f: '\f', v: '\v', 0: '\0' };
	if (Object.prototype.hasOwnProperty.call(map, letter)) {
		return map[letter];
	}
	if (Object.prototype.hasOwnProperty.call(simple, letter)) {
		return simple[letter];
	}
	return letter;
}

function parse(source) {
	let pos = 0,
		groupCount = 0;
	const groupNames = {},
		peek = () => source[pos],
		parseQuantifier = function () {
			let min,
				max;
			const ch = peek();
			if (ch === '*') {
				min = 0;
				max = 3;
				pos++;
			} else if (ch === '+') {
				min = 1;
				max = OPEN_REPEAT_EXTRA;
				pos++;
			} else if (ch === '?') {
				min = 0;
				max = 1;
				pos++;
			} else if (ch === '{') {
				const close = source.indexOf('}', pos),
					match = close === -1 ? null : /^(\d+)(,(\d*))?$/.exec(source.slice(pos + 1, close));
				if (!match) {
					return null;
				}
				min = parseInt(match[1], 10);
				if (match[2] === undefined) {
					max = min;
				} else if (match[3] === '') {
					max = min + OPEN_REPEAT_EXTRA;
				} else {
					max = Math.max(min, parseInt(match[3], 10));
				}
				pos = close + 1;
			} else {
				return null;
			}
			if (peek() === '?') {
				pos++; // lazy quantifier: same set of strings
			}
			return { min: Math.min(min, MAX_REPEAT), max: Math.min(max, MAX_REPEAT) };
		},
		parseClass = function () {
			// pos is just past '['
			let negate = false,
				chars = '',
				first = true;
			if (peek() === '^') {
				negate = true;
				pos++;
			}
			while (pos < source.length && (peek() !== ']' || first)) {
				first = false;
				let start;
				if (peek() === '\\' && pos + 1 < source.length) {
					const expanded = escapeClass(source[pos + 1]);
					pos += 2;
					if (expanded.length > 1) {
						chars += expanded;
						continue;
					}
					start = expanded;
				} else {
					start = source[pos++];
				}
				if (peek() === '-' && pos + 1 < source.length && source[pos + 1] !== ']') {
					pos++;
					let end;
					if (peek() === '\\' && pos + 1 < source.length) {
						end = escapeClass(source[pos + 1]);
						pos += 2;
					} else {
						end = source[pos++];
					}
					const from = start.charCodeAt(0),
						to = end.charCodeAt(0);
					for (let code = from; code <= to && code - from < 512; code++) {
						chars += String.fromCharCode(code);
					}
				} else {
					chars += start;
				}
			}
			pos++; // ']'
			return negate ? without(PRINTABLE, chars) : chars;
		},
		parseAtom = function () {
			const ch = source[pos++];
			if (ch === '(') {
				let skip = false,
					capture = true;
				if (peek() === '?') {
					capture = false;
					const kind = source.slice(pos, pos + 3);
					if (kind.startsWith('?:')) {
						pos += 2;
					} else if (kind.startsWith('?=') || kind.startsWith('?!')) {
						pos += 2;
						skip = true;
					} else if (kind === '?<=' || kind === '?<!') {
						pos += 3;
						skip = true;
					} else if (kind.startsWith('?<')) {
						const close = source.indexOf('>', pos);
						capture = true;
						if (close !== -1) {
							groupNames[source.slice(pos + 2, close)] = groupCount + 1;
						}
						pos = close === -1 ? pos + 2 : close + 1;
					}
				}
				{
					const index = capture ? ++groupCount : 0,
						inner = parseAlternation();
					if (peek() === ')') {
						pos++;
					}
					if (skip) {
						return { type: 'empty' };
					}
					return index ? { type: 'group', index, node: inner } : inner;
				}
			}
			if (ch === '[') {
				return { type: 'set', chars: parseClass() };
			}
			if (ch === '.') {
				return { type: 'set', chars: DOT };
			}
			if (ch === '^' || ch === '$') {
				return { type: 'empty' };
			}
			if (ch === '\\' && pos < source.length) {
				const esc = source[pos++];
				if (esc === 'b' || esc === 'B') {
					return { type: 'empty' };
				}
				if (/[1-9]/.test(esc)) {
					let digits = esc;
					while (/[0-9]/.test(peek() || '')) {
						digits += source[pos++];
					}
					return { type: 'backref', index: parseInt(digits, 10) };
				}
				if (esc === 'k' && peek() === '<') {
					const close = source.indexOf('>', pos);
					if (close !== -1) {
						const name = source.slice(pos + 1, close);
						pos = close + 1;
						return { type: 'backref', name };
					}
				}
				return { type: 'set', chars: escapeClass(esc) };
			}
			return { type: 'set', chars: ch };
		},
		parseSequence = function () {
			const items = [];
			while (pos < source.length && peek() !== '|' && peek() !== ')') {
				const atom = parseAtom(),
					quantifier = parseQuantifier();
				items.push(quantifier ? { type: 'repeat', node: atom, min: quantifier.min, max: quantifier.max } : atom);
			}
			return { type: 'seq', items };
		},
		parseAlternation = function () {
			const options = [parseSequence()];
			while (peek() === '|') {
				pos++;
				options.push(parseSequence());
			}
			return options.length === 1 ? options[0] : { type: 'alt', options };
		},
		tree = parseAlternation();
	return { tree, groupNames };
}

// captures holds the text each capturing group produced in this run, for backreferences.
function generate(node, rand, out, captures, groupNames) {
	if (out.length >= MAX_OUTPUT_LENGTH) {
		return out;
	}
	if (node.type === 'group') {
		const result = generate(node.node, rand, out, captures, groupNames);
		captures[node.index] = result.slice(out.length);
		return result;
	}
	if (node.type === 'backref') {
		const index = node.name !== undefined ? groupNames[node.name] : node.index;
		return out + (captures[index] || '');
	}
	if (node.type === 'set') {
		const chars = node.chars || 'a';
		return out + chars[Math.floor(rand() * chars.length)];
	}
	if (node.type === 'seq') {
		return node.items.reduce((acc, item) => generate(item, rand, acc, captures, groupNames), out);
	}
	if (node.type === 'alt') {
		return generate(node.options[Math.floor(rand() * node.options.length)], rand, out, captures, groupNames);
	}
	if (node.type === 'repeat') {
		const count = node.min + Math.floor(rand() * (node.max - node.min + 1));
		let result = out;
		for (let i = 0; i < count && result.length < MAX_OUTPUT_LENGTH; i++) {
			result = generate(node.node, rand, result, captures, groupNames);
		}
		return result;
	}
	return out;
}

export function generateFromRegex(pattern, rand) {
	if (!pattern || typeof pattern !== 'string' || pattern.length > MAX_REGEX_LENGTH) {
		return false;
	}
	let checker,
		candidate = '';
	try {
		checker = new RegExp(pattern, 'u');
	} catch (e) {
		try {
			checker = new RegExp(pattern);
		} catch (e2) {
			return false;
		}
	}
	const random = typeof rand === 'function' ? rand : Math.random,
		parsed = parse(pattern);
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		candidate = generate(parsed.tree, random, '', [], parsed.groupNames).slice(0, MAX_OUTPUT_LENGTH);
		if (checker.test(candidate)) {
			return candidate;
		}
	}
	return candidate;
}

export { MAX_REGEX_LENGTH };
