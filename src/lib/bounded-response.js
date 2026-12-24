function contentLengthOf(response) {
	return response.headers && typeof response.headers.get === 'function'
		? Number(response.headers.get('content-length'))
		: NaN;
}

function readStream(reader, maxBytes, tooLarge) {
	const decoder = new TextDecoder('utf-8'),
		parts = [],
		state = { received: 0 },
		pump = () => reader.read().then(({ done, value }) => {
			if (done) {
				parts.push(decoder.decode());
				return parts.join('');
			}
			state.received += value.byteLength;
			if (state.received > maxBytes) {
				return Promise.resolve(reader.cancel()).catch(() => {}).then(() => {
					throw tooLarge();
				});
			}
			parts.push(decoder.decode(value, { stream: true }));
			return pump();
		});
	return pump();
}

// Reads a fetch Response body as text, stopping as soon as it passes `maxBytes`.
// Servers that use chunked transfer encoding send no Content-Length, so checking
// `response.text()` afterwards would already have buffered the whole body.
export function readBoundedText(response, maxBytes, label) {
	const tooLarge = () => new Error(`${label || 'Response'} exceeds ${maxBytes} byte limit`),
		contentLength = contentLengthOf(response),
		reader = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null;
	if (Number.isFinite(contentLength) && contentLength > maxBytes) {
		if (reader) {
			Promise.resolve(reader.cancel()).catch(() => {});
		}
		return Promise.reject(tooLarge());
	}
	if (reader && typeof TextDecoder === 'function') {
		return readStream(reader, maxBytes, tooLarge);
	}
	return Promise.resolve(response.text()).then((text) => {
		if (text.length > maxBytes) {
			throw tooLarge();
		}
		return text;
	});
}
