// Places the Smart Edge Cases picker inside the viewport, also in iframes
// smaller than the panel (BUG-10): it shrinks to fit and never starts off-screen.
export const PICKER_WIDTH = 320,
	PICKER_MAX_HEIGHT = 340,
	PICKER_MARGIN = 8;

export function pickerGeometry(rect, viewportWidth, viewportHeight) {
	const vw = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : PICKER_WIDTH,
		vh = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : PICKER_MAX_HEIGHT,
		r = rect || {},
		anchorTop = (Number.isFinite(r.bottom) ? r.bottom : 0) + 6,
		anchorLeft = Number.isFinite(r.left) ? r.left : 0,
		width = Math.max(0, Math.min(PICKER_WIDTH, vw - (2 * PICKER_MARGIN))),
		maxHeight = Math.max(0, Math.min(PICKER_MAX_HEIGHT, vh - (2 * PICKER_MARGIN))),
		left = Math.max(PICKER_MARGIN, Math.min(anchorLeft, vw - width - PICKER_MARGIN)),
		top = Math.max(PICKER_MARGIN, Math.min(anchorTop, vh - maxHeight - PICKER_MARGIN));
	return { top, left, width, maxHeight };
}
