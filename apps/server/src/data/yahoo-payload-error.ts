/**
 * A Yahoo payload that does not match the shape the adapter parses,
 * carried as a value inside an Err. It extends Error only so it fits
 * the adapters' shared Result<…, Error> surface and keeps a message;
 * nothing throws it.
 */
export class YahooPayloadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'YahooPayloadError'
  }
}
