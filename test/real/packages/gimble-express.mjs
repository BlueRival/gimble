// Takes the place of @gimble/express in the example of the website, which signs in with a key and so needs no route.
export class ExpressTransport {
  #publicUrl;
  constructor({ publicUrl }) {
    this.#publicUrl = publicUrl;
  }
  async start() {}
  async stop() {}
  signInUrl(connector, id) {
    return `${this.#publicUrl}/${connector}/sign-in/${id}`;
  }
  returnUrl(connector) {
    return `${this.#publicUrl}/${connector}/return`;
  }
  onSignInStarted() {}
  onSignInReturned() {}
}
