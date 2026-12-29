# 0008. Provider keys stay in the environment

- Status: Superseded by [0014](0014-an-admin-may-add-provider-keys-in-the-panel.md)
- Date: 2026-12-29

## Problem

Provider keys spend real money. The settings are kept in the database, can be exported and can be edited on the admin page, so a provider key inside them would end up in all of those places.

## Decision

The settings only name an environment variable, such as `env:OPENAI_API_KEY`. Anything else in that place is refused with an error.

## Alternatives

- **Paste keys on the admin page and store them encrypted.** Much easier to use. But it needs a master key, which has to be kept safe and passed in from outside anyway.
- **Paste keys and store them as they are.** Every copy of the database would contain them.

## Consequences

- The database, its backups and `config export` never contain a provider key.
- Adding a provider that needs a new key means setting a variable and restarting.
- A provider whose variable is missing is shown as a problem. The others keep working.

## Think again when

People who don't use a terminal need to add providers.
