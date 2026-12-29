'use strict';
// Only `publicMessage` ever reaches a client.
class AppError extends Error {
  constructor(status, code, publicMessage) {
    super(publicMessage);
    Object.assign(this, { status, code, publicMessage });
  }
}
module.exports = { AppError };
