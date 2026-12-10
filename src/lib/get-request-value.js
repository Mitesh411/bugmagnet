const type_flag = '_type',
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
		}
	};

export function getRequestValue(request) {
	if (!request) {
		return false;
	}
	const generator = generators[request[type_flag]];
	if (!generator) {
		return false;
	}
	return generator(request);
}
