## How the testkit checks your connector {#what-it-does}

The testkit uses a mock of `fetch` to replay recorded responses from the CRM without sending a request. A mock clock lets you move time forward without waiting.

The connector contract says what gimble expects from your connector. The testkit reports each requirement your connector doesn't meet.

The live suite runs the same checks against a real test account with the CRM provider.

## How to import the testkit {#how-to-get-it}

The testkit comes with the `@gimble/server` package on npm. Import it from `@gimble/server/testkit`.

## Examples and connector requirements {#read-more}

[The guide to the testkit](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md) has an example for each
function. [The connector contract](https://github.com/BlueRival/gimble/blob/main/.agents/connector-contract.md) says
what a connector must do.
