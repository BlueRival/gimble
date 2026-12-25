## What your app can do in HubSpot {#what-it-does}

Your app can read and write companies, contacts, leads, notes, tasks, calls, meetings and logged emails. That includes custom fields and links between records.

The `@gimble/hubspot` connector is the only part of gimble that needs to know the HubSpot API.

The connector reads HubSpot owners as users. You can search for companies, contacts and leads.

You can also list records that have changed since a given time and get a list of deleted records.

## HubSpot connector release and testing {#where-it-stands}

The HubSpot connector is on npm as `@gimble/hubspot`. Version 0.0.x is an early preview, and its interface will change. We test the connector against a HubSpot test account.

## HubSpot connector documentation {#read-more}

[The connector's README](https://github.com/BlueRival/gimble-hubspot-connector#readme) lists every object and field, the scopes your app needs and the request limits. It also explains how to run the live test.
