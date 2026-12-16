// Uygulama hataları. Kullanıcıya gösterilebilir mesaj + teknik detay ayrımı.

export class AppError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'AppError';
    this.code = options.code || 'APP_ERROR';
    this.userMessage = options.userMessage || message;
    this.ephemeral = options.ephemeral !== undefined ? options.ephemeral : true;
    this.cause = options.cause;
  }
}

export class NotFoundError extends AppError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'NOT_FOUND' });
    this.name = 'NotFoundError';
  }
}

export class PermissionError extends AppError {
  constructor(message = 'Bu işlem için yetkiniz bulunmuyor.', options = {}) {
    super(message, { ...options, code: 'FORBIDDEN' });
    this.name = 'PermissionError';
  }
}

export class ValidationError extends AppError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'VALIDATION' });
    this.name = 'ValidationError';
  }
}

// Bir değeri doğrular, geçersizse ValidationError fırlatır.
export function assert(condition, message) {
  if (!condition) throw new ValidationError(message);
}
