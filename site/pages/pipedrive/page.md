## What your app can read and write in Pipedrive {#what-it-does}

When your app asks gimble for a contact, the `@gimble/pipedrive` connector asks Pipedrive for a person. Pipedrive calls companies organizations. Only the connector needs to know the Pipedrive API.

Your app can read and write companies, contacts, leads, deals, tasks, calls, meetings and notes, including their custom fields.

Your app can also convert a lead to a deal. It can read users, pipelines and their stages, and the currency and time zone of the signed-in user.

## Pipedrive connector release and testing {#where-it-stands}

You can install `@gimble/pipedrive` from npm. Version 0.0.x is an early preview, and the interface will change. We test the connector against a Pipedrive test account.

## Pipedrive connector reference {#read-more}

We document every object and field the connector supports, how to sign in and the limits on requests. We also list what we haven't checked against a real account yet.

[The connector's README](https://github.com/BlueRival/gimble-pipedrive-connector#readme)
