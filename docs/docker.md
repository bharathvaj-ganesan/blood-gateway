# Run it with Docker, Compose or Coolify

The image is `ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1`. It is for Linux on x86-64 and 64-bit ARM, such as a Raspberry Pi 4 with a 64-bit system. It runs as user 65532, without root. Everything it stores is in the volume at `/data`.

- [Compose](#compose)
- [Docker without Compose](#docker-without-compose)
- [Coolify](#coolify)
- [Back up and restore](#back-up-and-restore)
- [Update](#update)
- [Build the image yourself](#build-the-image-yourself)
- [Environment variables](#environment-variables)
- [TLS in front](#tls-in-front)
- [Ollama and other providers on the host](#ollama-and-other-providers-on-the-host)

## Compose

1. Get the files:

   ```sh
   git clone https://github.com/bharathvaj-ganesan/blood-gateway.git
   cd blood-gateway
   ```

2. Make a secret, once. It encrypts the provider keys you add in the panel. Without one, Compose refuses to start.

   ```sh
   (umask 077; set -C; sed "s|^GATEWAY_SECRET_KEY=$|&$(openssl rand -base64 32)|" .env.example > .env)
   ```

   Keep a copy of `.env` somewhere safe. If the secret is lost, those provider keys have to be added again.

3. Start it:

   ```sh
   docker compose up -d
   ```

4. Make the first account. It is an admin, and the command prints its password once:

   ```sh
   docker compose exec gateway blood-gateway users create YOUR-NAME --role admin
   ```

5. Open `http://127.0.0.1:8080/backstage/`, sign in, and choose a password of your own on the Account page.

Only the machine itself reaches the port. If it is a server, `ssh -L 8080:127.0.0.1:8080 YOUR-SERVER` brings the panel to your own computer. To use the gateway from elsewhere for good, put [TLS in front](#tls-in-front). For another port, set `BLOOD_GATEWAY_PORT` in `.env`.

### Why the first account needs a command

Whoever makes the first account is the admin. So until there is one, the panel answers only to the machine it runs on. In a container, every request comes from outside, even your own, and the panel says that the gateway isn't set up yet. Only someone who may run commands in the container can make the account. The password is random, and is not on the command line or in the container's log.

If you forget it, `docker compose exec gateway blood-gateway users password YOUR-NAME` gives you a new one.

## Docker without Compose

```sh
(umask 077; set -C
 echo "GATEWAY_SECRET_KEY=$(openssl rand -base64 32)" > blood-gateway.env)

docker run -d --name blood-gateway --restart unless-stopped --stop-timeout 35 \
  --env-file blood-gateway.env -p 127.0.0.1:8080:8080 -v blood-gateway:/data \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1

docker exec blood-gateway blood-gateway users create YOUR-NAME --role admin
```

The last command prints the password once. Sign in at `http://127.0.0.1:8080/backstage/`.

Keep a copy of `blood-gateway.env` somewhere safe, and don't leave out `--env-file`. The gateway would start without a secret, but could not store provider keys.

Don't leave out `-v` either, or the data goes into a volume without a name that is easily lost. A folder instead of a volume has to belong to user 65532: `sudo chown 65532:65532 FOLDER`.

## Coolify

1. Copy [this file](https://raw.githubusercontent.com/bharathvaj-ganesan/blood-gateway/main/deploy/coolify/blood-gateway.yaml).
2. In your project in Coolify, choose **+ New**, then **Docker Compose Empty**. Paste the file and save.
3. Set the domain of the `gateway` service to `https://` with your name and the port `8080`, such as `https://ai.example.com:8080`.
4. Choose **Deploy**, and wait until it is healthy.
5. Open **Terminal**, choose the `gateway` container and make the first admin. This prints the password once:

   ```sh
   blood-gateway users create YOUR-NAME --role admin
   ```

6. Open `https://ai.example.com/backstage/`, without the port, and sign in.

Don't skip the domain. The one that Coolify makes up starts with `http://`, and passwords would travel in the clear. The port only tells Coolify where the container listens.

The file is [`deploy/coolify/blood-gateway.yaml`](../deploy/coolify/blood-gateway.yaml). It isn't in Coolify's own list of services, and Coolify has no link that opens a file from another repository, so you paste it.

Coolify makes the secret, `SERVICE_REALBASE64_32_SECRETKEY`, on the first save. It stays the same when you deploy again or change the template. A new service gets a new secret, so copy the old one from **Environment Variables** if you move the data.

Leave out `ports:`. Coolify's proxy reaches the container without it, and an open port would go around TLS.

We tested the template with the parser and proxy settings of Coolify 4.7.13, but not yet on a Coolify server.

## Back up and restore

The volume holds accounts, gateway keys, settings, spend and the request log. The provider keys in it are encrypted, so you need the secret as well, from `.env` or `blood-gateway.env`. Keep the two apart: together, they give away your provider keys.

Stop the gateway first. A copy of a database in use can be damaged.

```sh
docker compose stop
(umask 077; docker compose run --rm -T --no-deps --entrypoint tar gateway -czf - -C /data . > backup.tar.gz)
docker compose start
```

To restore, which **replaces everything in the volume**:

```sh
docker compose stop
docker compose run --rm -T --no-deps --entrypoint sh gateway -c 'rm -f /data/* && tar -xzf - -C /data' < backup.tar.gz
docker compose up -d
```

Without Compose, the same goes like this:

```sh
docker stop blood-gateway
(umask 077; docker run --rm --volumes-from blood-gateway --entrypoint tar ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1 -czf - -C /data . > backup.tar.gz)
docker start blood-gateway
```

```sh
docker stop blood-gateway
docker run --rm -i --volumes-from blood-gateway --entrypoint sh ghcr.io/bharathvaj-ganesan/blood-gateway:0.1.1 -c 'rm -f /data/* && tar -xzf - -C /data' < backup.tar.gz
docker start blood-gateway
```

In Coolify, open **Backups** of the service, add a **Storage backup** for the volume, and choose **Stop containers during archive**. Coolify doesn't restore such an archive for you. Copy the secret too.

`docker compose down` keeps the volume. `docker compose down --volumes` deletes it for good.

## Update

Make a backup first, then:

```sh
git pull
docker compose pull
docker compose up -d
```

That takes the newest version. To stay on one, set `BLOOD_GATEWAY_VERSION=0.1.1` in `.env`.

Without Compose, remove the container and start a new one. The volume and the secret stay:

```sh
docker stop blood-gateway && docker rm blood-gateway
```

Then run the `docker run` command [from above](#docker-without-compose) again, with the new version at its end. A change in `blood-gateway.env` needs a new container, too.

In Coolify, change the version after `blood-gateway:` in the Compose file and deploy.

When the gateway stops, running requests get 20 seconds to finish. Two gateways must never share a volume.

## Build the image yourself

You don't need this to run the gateway. It is for trying a change, or for a version that isn't released. Building takes about 3 GB of disk space and a few minutes.

```sh
docker compose up -d --build
```

Without Compose, `docker build -t blood-gateway https://github.com/bharathvaj-ganesan/blood-gateway.git` makes an image called `blood-gateway`. Write that name at the end of `docker run`.

## Environment variables

Put them in `.env`, or in `blood-gateway.env` without Compose, or on the page **Environment Variables** in Coolify. After a change, `docker compose up -d` starts a new container with it.

| Variable | What it does |
|---|---|
| `GATEWAY_SECRET_KEY` | Required here. Encrypts the provider keys added in the panel. At least 32 characters |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | Provider keys, if you don't add them in the panel |
| `GATEWAY_SIGNUPS` | `on` lets people make their own account, as members, once there is an admin |
| `GATEWAY_ADMIN_TOKEN` | Opens the JSON API and the metrics to scripts |
| `GATEWAY_PRICES` | `off` stops fetching list prices from models.dev |
| `GATEWAY_CONNECTIONS`, `GATEWAY_WORKERS` | Limits for a busy gateway |

The image sets `GATEWAY_ADDR` and `GATEWAY_DB` to fit the port and the volume. Leave them as they are. `docker compose exec gateway blood-gateway help` lists all of them.

## TLS in front

Passwords and keys travel as they are typed, so anything beyond your own machine needs TLS. Coolify's proxy does that by itself. With [Caddy](https://caddyserver.com) on the same machine, this is the whole `Caddyfile`:

```
ai.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Another proxy has to do three things:

- **Pass on the `Host` header as it came.** The panel compares it with the address of the page that sent a form, and refuses the form when they differ. For nginx, that is `proxy_set_header Host $http_host;`.
- **Set `X-Forwarded-Proto: https`**, replacing what the client sent. The login cookie is then marked `Secure`, and the Connect page shows `https://` addresses. For nginx, that is `proxy_set_header X-Forwarded-Proto $scheme;`.
- **Let streams through as they come**, and allow long waits. The gateway tells nginx not to buffer a stream, but nginx gives up after 60 seconds of silence: `proxy_read_timeout 600s;`. For requests with images, raise its limit of 1 MB: `client_max_body_size 25m;`.

The gateway doesn't store or use the addresses of clients, so there are no trusted proxies to set. If you want limits by address, set them in the proxy.

## Ollama and other providers on the host

Inside a container, `127.0.0.1` is the container itself. The host is called `host.docker.internal`. In the panel, add a provider with this address and allow private addresses for it:

```
http://host.docker.internal:11434/v1
```

With Docker Desktop on a Mac or Windows, that is all. On Linux, Ollama listens only to its own machine at first, and has to listen on Docker's bridge too. Set `OLLAMA_HOST=172.17.0.1` for the Ollama service if that is the address `ip addr show docker0` shows. `0.0.0.0` works as well, but then keep port 11434 closed in your firewall, because Ollama asks for no password.

`compose.yaml` has the name `host.docker.internal` already. With `docker run`, add `--add-host host.docker.internal:host-gateway`. In Coolify, add this to the `gateway` service:

```yaml
    extra_hosts:
      - host.docker.internal:host-gateway
```

If Ollama runs in a container too, put both in one network and use its service name: `http://ollama:11434/v1`.
