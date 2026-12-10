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
	it('copies the requested value to the clipboard', () => {
		pasteRequestHandler(browserInterface, 5, {_type: 'literal', value: 'abc'});
		expect(browserInterface.copyToClipboard).toHaveBeenCalledWith('abc');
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
