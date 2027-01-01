# Changelog

This file lists what changes in each version of blood-gateway. The version numbers match those on [GitHub Releases](https://github.com/bharathvaj-ganesan/blood-gateway/releases).

## 0.1.1 (2027-01-01)

- Built with [Blood](https://github.com/anomalyco/blood) 0.0.30 instead of 0.0.25. The gateway works as before. Your database, accounts, keys and settings stay as they are, and 0.1.0 can still open the database afterwards.
- The program is about 10% smaller: 6.7 MB instead of 7.5 MB on arm64, and 8.0 MB instead of 8.8 MB on x64.
- Commands suggested in the log, in errors and in the help name the program as you started it: `blood-gateway` in the image, `./blood_gateway` when you built it yourself.
- To build it from source, you need Blood 0.0.30 and clang 18 or later, or Apple's clang 17 or later.

## 0.1.0 (2026-12-30)

The first version. blood-gateway is a small AI gateway for one person, a family or a small team: one program and one SQLite file. It comes as one Docker image for Linux, on x64 and arm64: `ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.0`.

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

### Errors, and what others learn about your setup

- Clients and members get general messages, such as "could not connect to the provider". Internal addresses, and the parts of keys, organizations and projects that providers like to quote, are left out. Admins see the whole message with the request.
- When a provider refuses the gateway's own key, the client gets a 502, so that it doesn't doubt its own key. This also holds for a provider's own API under `/{provider}/`.
- Without a key, nobody can find out which providers you have.

### Running it

- One image for both platforms, a Compose file and a template for Coolify. [How to use them](https://github.com/bharathvaj-ganesan/blood-gateway/blob/main/docs/docker.md).
- The gateway runs as a user without rights and keeps everything in one volume. A command in the container makes the first admin.
- You can also build it from source, on Linux or a Mac.

### Know before you use it

- It is written in [Blood](https://github.com/anomalyco/blood) 0.0.25, which is pre-alpha. Its cryptography and TLS haven't been audited, and it doesn't check whether a certificate was revoked.
- Providers have to accept TLS 1.3. The gateway itself serves plain HTTP, so put a proxy with TLS in front before you open it to a network.
- A model without a price counts as $0, so budgets don't limit it.
- Only one gateway may use a database. Rate limits start fresh after a restart; monthly spend doesn't.
