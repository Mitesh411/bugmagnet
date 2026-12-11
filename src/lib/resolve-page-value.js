// Lightweight page-side resolver (literal, O(N) size, and fieldBoundary only)
// so injected content scripts stay under the 5 KB footprint budget.
export function resolveSizeValue(request) {
	const size = parseInt(request.size, 10);
	if (!request.template || typeof request.template !== 'string' || !(size > 0)) {
		return false;
	}
	return request.template.repeat(Math.ceil(size / request.template.length)).slice(0, size);
}

export function resolveFieldBoundaryValue(request, field) {
	const f = field || {},
		boundary = request.boundary,
		step = Number.isFinite(f.step) && f.step > 0 ? f.step : 1;
	if (boundary === 'maxLength') {
		const len = Number.isFinite(f.maxLength) && f.maxLength > 0 ? f.maxLength : 255;
		return 'a'.repeat(Math.min(len, 65536));
	}
	if (boundary === 'maxLengthPlusOne') {
		const len = Number.isFinite(f.maxLength) && f.maxLength > 0 ? f.maxLength + 1 : 256;
		return 'a'.repeat(Math.min(len, 65537));
	}
	if (boundary === 'minLengthMinusOne') {
		const len = Number.isFinite(f.minLength) && f.minLength > 1 ? f.minLength - 1 : 0;
		return 'a'.repeat(len);
	}
	if (boundary === 'minMinusStep') {
		const base = Number.isFinite(f.min) ? f.min : 0;
		return String(Number((base - step).toFixed(6)));
	}
	if (boundary === 'maxPlusStep') {
		const base = Number.isFinite(f.max) ? f.max : 999999999;
		return String(Number((base + step).toFixed(6)));
	}
	return false;
}

export function resolvePageValue(request, field) {
	if (!request) {
		return false;
	}
	if (request._type === 'literal') {
		return request.value;
	}
	if (request._type === 'size') {
		return resolveSizeValue(request);
	}
	if (request._type === 'fieldBoundary') {
		return resolveFieldBoundaryValue(request, field);
	}
	return false;
}
