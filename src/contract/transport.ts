/** The user of the application who signs in: a text that is not empty, or a number that is not 0. */
export type UserId = string | number;

/** A browser came to the address that `signInUrl` gave. */
export interface Started {
  /** The name of the connector. */
  readonly connector: string;
  readonly id: string;
  /** The user of this request. Undefined when nobody is signed in to the application. */
  readonly userId: UserId | undefined;
}

/** A CRM sent a browser back to the address that `returnUrl` gave. */
export interface Returned {
  /** The name of the connector. */
  readonly connector: string;
  /** The user of this request. Undefined when nobody is signed in to the application. */
  readonly userId: UserId | undefined;
  /** What the CRM put in the address: its query parameters, by name. */
  readonly values: Readonly<Record<string, string>>;
}

/**
 * What to answer the browser: send it to `url` with the values of `add` as further query parameters, or say that there
 * is nothing here (404) when `refused`.
 */
export type Next =
  { readonly url: string; readonly add: Readonly<Record<string, string>> } | { readonly refused: true };

/**
 * The only part that knows about addresses. A package for a web framework exports a class of this. It takes its own
 * options, adds its routes to the application, and knows nothing of storages and connectors.
 */
export interface Transport {
  /** Adds the routes for signing in. */
  start: () => Promise<void>;
  stop: () => Promise<void>;
  /** The address where the sign-in of one connection starts. */
  signInUrl: (connector: string, id: string) => string;
  /** The address that a CRM sends the browser back to. */
  returnUrl: (connector: string) => string;
  /** Sets the one function that is called when a browser comes to start a sign-in. A second one is an error. */
  onSignInStarted: (handler: (arrival: Started) => Promise<Next>) => void;
  /** Sets the one function that is called when a CRM sends a browser back. A second one is an error. */
  onSignInReturned: (handler: (arrival: Returned) => Promise<Next>) => void;
}

/** The options that every transport takes. Gimble's core never sees them. */
export interface TransportOptions<App, Request> {
  /** The application of the web framework, or a part of it that has its own middleware. */
  readonly app: App;
  /** The address the routes are under, as a browser sees it, such as "https://app.example.com/api/crm". */
  readonly publicUrl: string;
  /**
   * The path the routes are under in `app`, when a proxy changes the path. Null, the default, means the path of
   * `publicUrl`.
   */
  readonly subpath?: string | null | undefined;
  /** Who sends this request. Undefined when nobody is signed in. */
  readonly userId: (request: Request) => UserId | undefined | Promise<UserId | undefined>;
}
