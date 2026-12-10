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
});
