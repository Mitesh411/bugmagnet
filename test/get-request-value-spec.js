import { getRequestValue } from '../src/lib/get-request-value.js';

describe('getRequestValue', () => {
	it('returns a literal value for _type=literal', () => {
		expect(getRequestValue({_type: 'literal', value: 'abc'})).toEqual('abc');
	});
	it('returns a replicated value up to size for _type=size', () => {
		expect(getRequestValue({ '_type': 'size', 'size': '5', 'template': 'A' })).toEqual('AAAAA');
		expect(getRequestValue({ '_type': 'size', 'size': '20', 'template': '1234567' })).toEqual('12345671234567123456');
	});
	it('returns false instead of looping forever for _type=size with an empty or missing template', () => {
		expect(getRequestValue({ '_type': 'size', 'size': '5', 'template': '' })).toBe(false);
		expect(getRequestValue({ '_type': 'size', 'size': '5' })).toBe(false);
	});
	it('returns false for _type=size with an invalid size', () => {
		expect(getRequestValue({ '_type': 'size', 'size': 'abc', 'template': 'A' })).toBe(false);
		expect(getRequestValue({ '_type': 'size', 'size': '0', 'template': 'A' })).toBe(false);
	});
	describe('dynamic generators (P1.3)', () => {
		const fixedNow = () => new Date('2026-12-11T10:00:00.000Z'),
			fixedRand = () => 0.5;
		it('generates valid UUID v4 and ULID strings', () => {
			expect(getRequestValue({ _type: 'uuid' }, { random: fixedRand })).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
			expect(getRequestValue({ _type: 'ulid' }, { now: fixedNow, random: fixedRand })).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
		});
		it('generates timestamps and relative dates', () => {
			expect(getRequestValue({ _type: 'timestamp' }, { now: fixedNow })).toBe('2026-12-11T10:00:00.000Z');
			expect(getRequestValue({ _type: 'timestamp', format: 'unix' }, { now: fixedNow })).toBe('1796983200');
			expect(getRequestValue({ _type: 'relativeDate', offset: '+1d' }, { now: fixedNow })).toBe('2026-12-12');
			expect(getRequestValue({ _type: 'relativeDate', offset: '-1y' }, { now: fixedNow })).toBe('2025-12-11');
			expect(getRequestValue({ _type: 'relativeDate', offset: 'invalid' }, { now: fixedNow })).toBe(false);
		});
		it('generates unique timestamped emails', () => {
			expect(getRequestValue({ _type: 'uniqueEmail', prefix: 'qa', domain: 'test.io' }, { now: fixedNow, random: fixedRand }))
				.toBe('qa+20261211100000-5500@test.io');
		});
		it('generates Luhn-valid and Luhn-invalid card numbers', () => {
			const isLuhnValid = (num) => {
				let sum = 0, dbl = false;
				for (let i = num.length - 1; i >= 0; i--) {
					let d = parseInt(num[i], 10);
					if (dbl) {
						d *= 2;
						if (d > 9) {
							d -= 9;
						}
					}
					sum += d;
					dbl = !dbl;
				}
				return sum % 10 === 0;
			};
			const validCard = getRequestValue({ _type: 'luhn', prefix: '411111', length: 16, valid: true }, { random: fixedRand });
			const invalidCard = getRequestValue({ _type: 'luhn', prefix: '411111', length: 16, valid: false }, { random: fixedRand });
			expect(validCard.length).toBe(16);
			expect(isLuhnValid(validCard)).toBe(true);
			expect(isLuhnValid(invalidCard)).toBe(false);
		});
		it('generates bounded regex-matching strings', () => {
			const matched = getRequestValue({ _type: 'regex', pattern: '^[A-Z]{3}-\\d{4}$' }, { random: fixedRand });
			expect(matched).toMatch(/^[A-Z]{3}-\d{4}$/);
		});
		it('generates field-aware boundaries from element constraints', () => {
			const ctx = { field: { maxLength: 10, minLength: 4, min: 5, max: 100, step: 0.5 } };
			expect(getRequestValue({ _type: 'fieldBoundary', boundary: 'maxLength' }, ctx)).toBe('a'.repeat(10));
			expect(getRequestValue({ _type: 'fieldBoundary', boundary: 'maxLengthPlusOne' }, ctx)).toBe('a'.repeat(11));
			expect(getRequestValue({ _type: 'fieldBoundary', boundary: 'minLengthMinusOne' }, ctx)).toBe('aaa');
			expect(getRequestValue({ _type: 'fieldBoundary', boundary: 'minMinusStep' }, ctx)).toBe('4.5');
			expect(getRequestValue({ _type: 'fieldBoundary', boundary: 'maxPlusStep' }, ctx)).toBe('100.5');
		});
	});
});
