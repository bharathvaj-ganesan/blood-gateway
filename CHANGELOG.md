# Changelog

This file lists what changes in each version of blood-gateway. The version numbers match those on [GitHub Releases](https://github.com/bharathvaj-ganesan/blood-gateway/releases).

## 0.1.0 (2026-12-30)

The first version. blood-gateway is a small AI gateway for one person, a family or a small team: one program and one SQLite file. It runs on Macs with Apple silicon and macOS 15 or later, and on Linux with glibc 2.28 or later on x64 or arm64.

### Requests

- Takes requests in OpenAI's or Anthropic's format and sends them to OpenAI, Anthropic, Gemini, OpenRouter or any OpenAI-compatible API, translating between the formats. Streams, tools, embeddings and token counts work.
- Several models can stand behind one name. A request that fails is tried again on another key or model, but only before its answer starts.
- Open streams hold no threads, and neither do idle connections. An idle connection stays open for 150 seconds, or for 5 when three quarters of the allowed connections are in use. Up to 4,000 may be open by default.

### Keys, limits and cost

- Each app or person gets a key of their own, with limits for requests, tokens and requests at the same time, a monthly budget, allowed models and an expiry date.
- Only a hash of each gateway key is stored.
- The log keeps who used which model, the tokens, the cost and the time. Prompts and answers are never stored.
- Prices come from the provider, your configuration or [models.dev](https://models.dev).

### The panel

- `/backstage/` shows usage and requests, and changes keys, providers, models, routes, people and settings. A change is in use at once.
- People sign in with accounts. Admins change everything; members see only their own keys and use.
- An admin can add provider keys, which are encrypted with `GATEWAY_SECRET_KEY`. Keys in environment variables work too.
- The Connect page has the steps for Claude Code, Codex, OpenCode, pi, Cline and others. Members see only the models that their own keys may use.

### What others learn about your setup

- Only an admin sees why a provider failed. Clients and members are told what happened, without internal addresses or the parts of keys, organizations and projects that providers like to quote.
- Without a key, nobody can find out which providers you have.

### If you built it from source before 0.1.0

- A busy gateway closed idle connections without a word, and a client that was just sending its next request got `ECONNRESET`. That no longer happens.
- When a provider refuses the gateway's own key, a request to the provider's own API under `/{provider}/` gets a 502, no longer the provider's 401.
- `/backstage/api/` and `/backstage/metrics` answer 401 `not authorized` in some cases that were a 403 with a reason.
- The response headers `openai-organization`, `openai-project` and `anthropic-organization-id` are no longer passed on.

### Know before you use it

- It is written in [Blood](https://github.com/anomalyco/blood) 0.0.25, which is pre-alpha. Its cryptography and TLS haven't been audited, and it doesn't check whether a certificate was revoked.
- Providers have to accept TLS 1.3. The gateway itself serves plain HTTP, on `127.0.0.1` unless you change that.
- A model without a price counts as $0, so budgets don't limit it.
- Only one gateway may use a database. Rate limits start fresh after a restart; monthly spend doesn't.
- Apple hasn't checked the program for Macs, so macOS blocks a copy that a browser downloaded.
