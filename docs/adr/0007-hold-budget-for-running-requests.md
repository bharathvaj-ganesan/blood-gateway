# 0007. Hold tokens and budget while a request runs

- Status: Accepted
- Date: 2026-12-29

## Problem

The cost of a request is known only when it ends, but the gateway must decide at the start whether to allow it. If it looked only at money already spent, many requests at once could all pass and go far over the budget.

## Decision

Estimate the tokens and cost at the start and hold that much. When the request ends, give the held amount back and charge what was really used.

- Input is estimated from the size of the text, plus a fixed amount if there are images. Output is the request's own maximum, or 1,024 tokens without one.
- With several possible models, the most expensive one counts.
- A new request is refused when spent and held money together reach the budget.

## Alternatives

- **Check only what is already spent.** Simpler, but it overspends when requests run at the same time.
- **Count tokens exactly first.** Closer, but every provider counts differently, and the length of the answer is still unknown.
- **Allow one request at a time per key.** Exact, but coding tools send several at once.

## Consequences

- A budget can still be passed by a little: the last request allowed may cost more than what was left.
- Near the end of a budget, a request can be refused although the running ones would have left enough. It gets a `429` that says so, and may try again.
- A model without a price holds and costs nothing. See [0009](0009-where-prices-come-from.md).

## Think again when

A budget must never be passed, not even by one request.
