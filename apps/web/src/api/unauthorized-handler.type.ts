/**
 * Resolves a fresh access token after a 401, or undefined when the
 * session cannot be renewed. Registered by the auth store: the client
 * itself must not import the store, or the two would depend on each
 * other in a circle.
 */
export type UnauthorizedHandler = () => Promise<string | undefined>
