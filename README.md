![One gateway for every AI model. The name blood-gateway glows in front of a gate and stands in a red pool, next to a white pixel drop that holds a key.](docs/banner.png)

# BloodGateway

[![Written in Blood](https://awesome-blood.com/badges/written-in-blood.svg)](https://awesome-blood.com/)

A 6.7 MB AI gateway for OpenAI, Anthropic, Gemini, OpenRouter and any OpenAI-compatible API. Your apps get their own keys, limits and budgets, and the provider keys stay in one place. Written in [Blood](https://github.com/anomalyco/blood).

[![Watch the film](docs/media/film.jpg)](https://bharathvaj-ganesan.github.io/blood-gateway/media/film.mp4)

[Watch the film](https://bharathvaj-ganesan.github.io/blood-gateway/media/film.mp4) or visit [the website](https://bharathvaj-ganesan.github.io/blood-gateway/), where you can try the budgets, keys and fallbacks in small demos.

[![Deploy to Coolify](docs/media/deploy-coolify.svg)](docs/docker.md#coolify)

## Why I built this

I wanted a personal AI gateway that works with the AI tools I already use, and that I can share with my family. Each person or tool gets its own key, so I can see who uses what and what it costs. I can also set a monthly budget, choose which models a key may use, or revoke it.

## Run it

You need [Docker](https://docs.docker.com/engine/install/) on Linux, on x64 or 64-bit ARM such as a Raspberry Pi 4. Paste this into a terminal. It makes a secret, starts the gateway and makes your admin account:

```sh
(umask 077; set -C
 echo "GATEWAY_SECRET_KEY=$(openssl rand -base64 32)" > blood-gateway.env)

docker run -d --name blood-gateway --restart unless-stopped --stop-timeout 35 \
  --env-file blood-gateway.env -p 127.0.0.1:8080:8080 -v blood-gateway:/data \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1

docker exec blood-gateway blood-gateway users create admin --role admin
```

The last command prints the password of `admin`, once. Open `http://127.0.0.1:8080/backstage/`, sign in, and choose a password of your own on the Account page.

Keep a copy of `blood-gateway.env` somewhere safe. The secret in it encrypts the provider keys you add, and without it they have to be added again.

Only the machine itself reaches the port. If it is a server, `ssh -L 8080:127.0.0.1:8080 YOUR-SERVER` brings the panel to your own computer. To use the gateway from elsewhere for good, put [TLS in front](docs/docker.md#tls-in-front).

If your server runs Coolify, [deploy it there](docs/docker.md#coolify): paste one file and deploy.

[Run it with Docker, Compose or Coolify](docs/docker.md) has the rest: a Compose file, [backups](docs/docker.md#back-up-and-restore), [updates](docs/docker.md#update), and [Ollama on the same machine](docs/docker.md#ollama-and-other-providers-on-the-host).

### Set it up

In the panel:

1. **Providers**: press "Add a key" next to OpenAI, Anthropic, Gemini or OpenRouter, or add another provider.
2. **Keys**: create a gateway key, `bgw_...`. It is shown once.
3. **Users**: add accounts for other people, if you share the gateway.

Then point your tools at it, with the `bgw_...` key:

| Tool | Base URL |
|---|---|
| OpenAI libraries | `http://127.0.0.1:8080/v1` |
| Anthropic libraries, Claude Code | `http://127.0.0.1:8080` |

Models are named `provider/model`, such as `openai/gpt-4o-mini`. The admin panel is at `http://127.0.0.1:8080/backstage/`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/panel-overview-dark.webp">
  <img src="docs/media/panel-overview-light.webp" alt="The panel's overview: requests, errors, tokens and cost of the last 30 days, a bar for each day, and a table by model.">
</picture>

The panel shows usage and every request, and changes keys, providers, models, routes and settings. Its Connect page has the steps for Claude Code, Codex, OpenCode, pi, Cline and others. The people and numbers in these pictures are invented.

| Keys | One request |
|---|---|
| ![The Keys page: who each key belongs to, its models and limits, and what it spent of its budget](docs/media/panel-keys-light.webp) | ![A request that OpenAI refused with status 429 and Groq answered](docs/media/panel-request-light.webp) |

### Who may do what

| Role | In the panel |
|---|---|
| Admin | Sees and changes everything |
| Member | Sees their own keys, and what those used and spent. Changes nothing but their password |

An admin creates each key and chooses whose it is. Removing a person revokes their keys. If you forget the only admin's password, `docker exec blood-gateway blood-gateway users password NAME` gives you a new one.

An admin adds other people on the Users page. To let them sign up themselves, put `GATEWAY_SIGNUPS=on` into `blood-gateway.env` and [start a new container](docs/docker.md#update). They become members, and have no key until an admin gives them one.

Scripts can use the JSON API with `GATEWAY_ADMIN_TOKEN`; the panel doesn't need it.

## What it does

1. Takes requests in OpenAI's or Anthropic's format and sends them to any provider.
2. Limits each key by requests, tokens, monthly budget, models and expiry date.
3. Retries a failed request on another key or model, before the answer starts.
4. Logs who used which model, the tokens, the cost and the time. Prompts and answers are never stored.

## Configuration

All of it is in the panel, and a change is in use at once:

| Page | What it sets |
|---|---|
| Providers | Addresses, API keys, time limits |
| Models | Names of your own, prices |
| Routes | Several models behind one name, retries and fallbacks |
| Keys | Who may use what, limits and budgets |
| Users | Who may sign in, and their role |
| Settings | Limits for new keys, how long the log is kept |

To copy a setup to another machine, or keep it in Git, export it to a file and import it there. The file never contains keys.

```sh
docker exec blood-gateway blood-gateway config export > config.json
docker run --rm -v blood-gateway:/data -v "$PWD/config.json:/config.json:ro" \
  ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1 config import /config.json
```

`docker exec blood-gateway blood-gateway help` lists every command and environment variable.

## Build it from source

This works on Linux, and on a Mac with Apple silicon and macOS 15 or later. You need [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) and clang 18 or later, or Apple's clang 17 or later.

```sh
git clone https://github.com/bharathvaj-ganesan/blood-gateway.git
cd blood-gateway
blood pkg fetch
blood build
```

Make a secret, once, and start it:

```sh
mkdir -p ~/.config/blood-gateway
(umask 077; set -C; echo "GATEWAY_SECRET_KEY=$(openssl rand -base64 32)" > ~/.config/blood-gateway/env)

(set -a; . ~/.config/blood-gateway/env; ./blood_gateway serve)
```

Open `http://127.0.0.1:8080/backstage/` on the same machine and sign up. The first account is an admin, and sign-up closes after it. The database, `blood-gateway.db`, is made in the folder where you start the program. In this README's other commands, write `./blood_gateway` for `docker exec blood-gateway blood-gateway`.

To build the image instead, see [docs/docker.md](docs/docker.md#build-the-image-yourself).

## Good to know

- Prices come from the provider, your configuration or [models.dev](https://models.dev), in that order. A model without a price counts as $0, so budgets don't limit it.
- Provider keys come from environment variables, or from an admin who adds them in the panel. Those are encrypted with `GATEWAY_SECRET_KEY`. Without it they have to be added again.
- A key pasted into the configuration is refused.
- Private addresses and plain `http://` need `"allow_private": true` on that provider.

## How it works

![Apps connect to an acceptor, which puts connections in a waiting line for a pool of worker threads. A worker checks the key, finds the route, checks limits and picks a deployment. Then one of four loop threads waits for the provider and streams the answer back. All of it uses only state in memory. When a call ends it is priced and queued, and a keeper task writes it to SQLite in batches.](docs/architecture.png)

Red is the path of a request. It works from memory and never waits for SQLite.

The reasons behind the design are in the [decision records](docs/adr/README.md).

## Performance

Compared with [tiny-ai-gateway](https://github.com/AshikNesin/tiny-ai-gateway), a similar gateway written in Go that inspired this one.

![Bar charts comparing the two gateways. Of 100, 200, 400 and 1,000 streams opened at once, both finish all of them. Memory after starting: 39 MB for tiny-ai-gateway, 12 MB for blood-gateway. Memory with 100 streams open: 49 MB and 21 MB. CPU time per streamed request: 1.3 ms and 0.9 ms. Delay added to a streamed request: 0.1 ms and 0.3 ms.](docs/performance.png)

- blood-gateway uses less memory and CPU, and adds slightly more delay. With 1,000 streams open it peaked at 57 MB, and tiny-ai-gateway at 122 MB.
- Open streams don't hold threads. `GATEWAY_CONNECTIONS` limits how many connections may be open: 4,000 by default, or fewer if the system allows too few open files. `ulimit -n 10000` raises that.
- Measured on one M4 Pro Mac on 30 December 2026, with new databases for the memory figures. The provider was a fake one on the same machine, without TLS. blood-gateway opens a new connection for each request, so a real provider adds a delay that isn't shown here.

## The website and its pictures

The site is plain files in `docs/`, without a build step. `node tools/screenshots/make.mjs` builds the gateway, fills a temporary database with invented use, and remakes the panel's pictures, `docs/panel.png`, the social card and the settings in the site's tool picker. Run it after a change to the panel. It needs Node 22.13 or later, Blood and Chrome, and leaves your own gateway alone.

## License

[MIT](LICENSE)
