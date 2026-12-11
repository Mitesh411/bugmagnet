// Zero-dependency page-side schema extractor and pack builder.
// Extracts ONLY structural metadata — never reads element.value (zero PII capture).
function parseNum(el, attr) {
	if (!el || !el.hasAttribute || !el.hasAttribute(attr)) {
		return null;
	}
	const n = Number(el.getAttribute(attr));
	return Number.isFinite(n) ? n : null;
}

function getDescribedByText(element) {
	const ids = (element.getAttribute('aria-describedby') || '').trim(),
		root = element.getRootNode && element.getRootNode();
	if (!ids || !root || typeof root.getElementById !== 'function') {
		return '';
	}
	return ids.split(/\s+/).map((id) => {
		const node = root.getElementById(id);
		return node ? node.textContent.trim() : '';
	}).filter(Boolean).join(' ');
}

export function extractFieldSchema(element) {
	if (!element || !element.tagName) {
		return null;
	}
	const label = (element.labels && element.labels.length)
		? element.labels[0].textContent.trim()
		: (element.getAttribute('aria-label') || element.getAttribute('placeholder') || '');
	return {
		tag: element.tagName.toLowerCase(),
		type: (element.getAttribute('type') || '').toLowerCase(),
		name: element.getAttribute('name') || '',
		id: element.id || '',
		label: label,
		placeholder: element.getAttribute('placeholder') || '',
		describedByText: getDescribedByText(element),
		pattern: element.getAttribute('pattern') || '',
		min: parseNum(element, 'min'),
		max: parseNum(element, 'max'),
		step: parseNum(element, 'step'),
		minLength: parseNum(element, 'minlength'),
		maxLength: parseNum(element, 'maxlength'),
		required: element.hasAttribute('required'),
		autocomplete: element.getAttribute('autocomplete') || ''
	};
}

export function edgeCasesToCustomPack(schema, cases) {
	const grouped = {};
	(cases || []).forEach((item) => {
		const cat = item.category || 'Edge Cases';
		if (!grouped[cat]) {
			grouped[cat] = {};
		}
		grouped[cat][item.label] = item.value;
	});
	return grouped;
}
