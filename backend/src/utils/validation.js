export const ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export const isValidId = (id) => typeof id === 'string' && ID_REGEX.test(id);

export const isSafeString = (val) => typeof val === 'string' && !Array.isArray(val) && typeof val !== 'object';
