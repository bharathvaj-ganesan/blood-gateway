# blood-gateway

One small server in front of OpenAI, Anthropic, Gemini, OpenRouter and any OpenAI-compatible API.
Your apps get their own keys, limits and budgets, and the provider keys stay in one place.

It is a rewrite in [Blood](https://github.com/anomalyco/blood) of
[AshikNesin/tiny-ai-gateway](https://github.com/AshikNesin/tiny-ai-gateway), which is written in Go.
The behaviour follows the original, the code is new.

> **Blood is pre-alpha and its TLS library has not been audited.** Treat this as an experiment. Do
> not put it in front of keys or traffic that you cannot afford to lose.

## Run it

You need Blood 0.0.25 and clang.

```sh
blood pkg fetch
blood build
./blood_gateway keys create my-app          # prints bgw_..., once
OPENAI_API_KEY=sk-... ./blood_gateway serve
```

```sh
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer bgw_..." \
  -d '{"model": "openai/gpt-4o-mini", "messages": [{"role": "user", "content": "hi"}]}'
```

- OpenAI libraries: base URL `http://127.0.0.1:8080/v1`.
- Anthropic libraries and Claude Code: base URL `http://127.0.0.1:8080`.
- The operator's page is at `http://127.0.0.1:8080/backstage/`.

`blood_gateway help` lists every command and environment variable.

## What it does

| Path | |
| --- | --- |
| `POST /v1/chat/completions` | OpenAI's format in and out, with any provider behind it |
| `POST /v1/messages`, `/v1/messages/count_tokens` | Anthropic's format in and out, with any provider behind it |
| `POST /v1/embeddings` | OpenAI's format, for OpenAI-compatible providers and Gemini |
| `GET /v1/models` | The names a key may use |
| `/{provider}/...` | The provider's own API with only the key replaced |
| `/backstage/` | Page, API and Prometheus metrics for the operator |
| `GET /health` | |

A model is a route, a configured name, or `provider/model`.

- **Retries and fallbacks.** A failed attempt is retried on another key or model, then on the route's
  fallbacks. The client gets its `200` only when the provider's first useful event is there, so an
  error at the start of a stream is still retried. Nothing is retried after that.
- **Pauses.** Five failures in a row pause a deployment for 30 seconds, doubling to 5 minutes. A 429
  pauses the provider key for its `Retry-After`. A refused key waits 5 minutes.
- **Limits per key.** Requests and tokens per minute, requests at the same time, a monthly budget in
  dollars, a list of models, an expiry date. Running requests hold part of the budget, so many at once
  cannot overspend it by much.
- **Costs.** The provider's reported cost, else your configured price, else the list price from
  [models.dev](https://models.dev). That list is fetched once a day; `GATEWAY_PRICES=off` stops it.
  **A model without any price counts as $0, and budgets do not limit it.**
- **Request log** in SQLite: who, which model, tokens, cost, timing, and each failed attempt. Prompts
  and answers are never stored.

## Architecture

![Apps connect to an acceptor, which puts connections in a waiting line for a pool of worker threads. A worker checks the key, finds the route, checks limits, picks a deployment, then calls the provider and streams the answer back, using only state in memory. When a call ends it is priced and queued, and a keeper task writes it to SQLite in batches.](docs/architecture.png)

Red is the path of a request. It works from memory and never waits for SQLite.

## Configuration

It runs without any. The four built-in providers switch on when their environment variable is set.
For more, see [config.example.json](config.example.json):

```sh
./blood_gateway config check my.json
./blood_gateway config import my.json     # a running gateway picks it up within about a second
```

The configuration lives in the database, and the page can edit it too. Field names match the original's
YAML, so `yq -o=json` converts its file. Fields for
parts left out here, such as `body_retention_days`, are refused by name. Provider keys are always named as
`env:NAME`; a key pasted into the file is refused.

Private addresses and plain `http://` need `"allow_private": true` on that provider.

## Limits to know about

- **At most 240 requests at a time.** Each one has its own thread, 128 by default
  (`GATEWAY_WORKERS`). As many again wait in a queue, and the rest get a `503`.
- **A new connection per request to the provider.** That adds a TLS handshake each time. On one
  machine it also caps the rate at a few hundred requests per second to the same provider, when local
  ports run out.
- **A client that leaves before the provider starts answering** is noticed only when the answer
  starts. After that it takes about a second.
- **One stream event may be at most 1 MiB.**
- One process per database. It has no TLS of its own: put a reverse proxy in front of it, which also
  protects it from clients that open connections and send nothing.

## Differences from the original

Left out: Tailscale, the Antigravity worker, stored request bodies, provider keys sealed in the
database, live model lists from providers, and the React admin app.

Changed: budgets are held while a request runs; a request larger than its key's whole token allowance
waits its turn instead of never fitting; image data is not counted as tokens; request bodies are held
in memory before they are read, not after; a provider's 403 pauses one model, not the whole key;
failed attempts are logged; keys start with `bgw_`.

## Working on it

```sh
blood check && blood lint && blood test
blood build
node tests/e2e.mjs ./blood_gateway        # the real binary against a mock provider, Node 20+
node tests/fuzz.mjs ./blood_gateway 20    # damaged requests and answers for 20 seconds
```

An overflow or a bad index in Blood ends the whole process, so numbers from outside are limited where
they come in (`sane_count`), and the fuzzer checks that nothing gets through.

| File | |
| --- | --- |
| `server.blood`, `conn.blood` | routes, HTTP connections |
| `proxy.blood` | the attempt loop, streaming, passthrough |
| `chat.blood`, `upstream.blood` | reading requests, writing them for each provider |
| `decode.blood`, `encode.blood` | reading answers, writing them for each client format |
| `live.blood` | limits, budgets, pauses; no clock and no IO, so it is easy to test |
| `gateway.blood`, `tasks.blood` | shared state, workers, background tasks |
| `config.blood`, `keys.blood`, `store.blood`, `catalog.blood` | settings, client keys, SQLite, prices |
| `admin.blood`, `admin_page.blood`, `main.blood` | the operator's side, the command line |
