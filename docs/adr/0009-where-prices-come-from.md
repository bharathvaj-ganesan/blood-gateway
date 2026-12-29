# 0009. Price from the provider, then the configuration, then models.dev

- Status: Accepted
- Date: 2026-12-29

## Problem

Budgets and the usage page need a cost for every request. Some providers report it, most don't, and list prices change.

## Decision

Use the first of these that exists:

1. The cost that the provider reports in its answer.
2. The price in the configuration.
3. The list price from [models.dev](https://models.dev), fetched at the start and once a day, and kept in the database.

A model with none of these counts as $0. The log records which source was used. `GATEWAY_PRICES=off` stops the fetching.

## Alternatives

- **Put a price list in the program.** Works without a network, but is out of date until the next release.
- **Refuse models without a price.** Budgets would always hold, but local models and brand new ones wouldn't work until someone set a price.

## Consequences

- Most models have a price without any setup.
- **A budget doesn't limit a model without a price.** To be strict, limit the key to certain models or set prices yourself.
- By default the gateway contacts models.dev. It sends nothing about usage.

## Think again when

A model without a price causes a real bill.
