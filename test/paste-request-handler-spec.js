import { pasteRequestHandler } from '../src/lib/paste-request-handler.js';

describe('pasteRequestHandler', () => {
	let browserInterface, resolveCopy;
	beforeEach(() => {
		browserInterface = jasmine.createSpyObj('browserInterface', ['copyToClipboard', 'executeScript']);
		browserInterface.copyToClipboard.and.returnValue(new Promise((resolve) => {
			resolveCopy = resolve;
		}));
		browserInterface.executeScript.and.returnValue(Promise.resolve());
	});
	it('copies the requested value to the clipboard', async () => {
		pasteRequestHandler(browserInterface, 5, {_type: 'literal', value: 'abc'});
		await new Promise(resolve => setTimeout(resolve, 0));
		expect(browserInterface.copyToClipboard).toHaveBeenCalledWith('abc');
	});
	it('resolves with the pasted value so the session log records it', async () => {
		const result = pasteRequestHandler(browserInterface, 5, {_type: 'literal', value: 'abc'});
		await new Promise(resolve => setTimeout(resolve, 0));
		resolveCopy();
		expect(await result).toEqual({ field: null, value: 'abc' });
	});
	it('reads the focused field constraints for fieldBoundary values (P1.3)', async () => {
		browserInterface.readFieldConstraints = jasmine.createSpy('readFieldConstraints').and.returnValue(Promise.resolve({ maxLength: 4 }));
		const result = pasteRequestHandler(browserInterface, 5, {_type: 'fieldBoundary', boundary: 'maxLengthPlusOne'});
		await new Promise(resolve => setTimeout(resolve, 0));
		resolveCopy();
		expect((await result).value).toBe('aaaaa');
		expect(browserInterface.copyToClipboard).toHaveBeenCalledWith('aaaaa');
	});
	it('does not paste until the copy has completed', async () => {
		const result = pasteRequestHandler(browserInterface, 5, {_type: 'literal', value: 'abc'});
		await new Promise(resolve => setTimeout(resolve, 10));
		expect(browserInterface.executeScript).not.toHaveBeenCalled();
		resolveCopy();
		await result;
		expect(browserInterface.executeScript).toHaveBeenCalledWith(5, 'paste.js');
	});
});
