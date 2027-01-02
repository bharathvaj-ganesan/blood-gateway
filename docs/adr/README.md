# Architecture decision records

Each file here records one decision: what the problem was, what was chosen, what else was possible, and when to think again.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-decisions.md) | Record decisions in short files | Accepted |
| [0002](0002-write-it-in-blood.md) | Write the gateway in Blood | Accepted |
| [0003](0003-one-process-one-sqlite-file.md) | One process and one SQLite file, with requests served from memory | Accepted |
| [0004](0004-a-fixed-pool-of-threads.md) | A fixed pool of threads, one connection each | Superseded by 0013 |
| [0005](0005-gateway-keys-are-stored-as-hashes.md) | Store only a hash of each gateway key | Accepted |
| [0006](0006-retry-only-before-the-answer-starts.md) | Retry only before the answer starts | Accepted |
| [0007](0007-hold-budget-for-running-requests.md) | Hold tokens and budget while a request runs | Accepted |
| [0008](0008-provider-keys-stay-in-the-environment.md) | Provider keys stay in the environment | Superseded by 0014 |
| [0009](0009-where-prices-come-from.md) | Price from the provider, then the configuration, then models.dev | Accepted |
| [0010](0010-never-store-prompts-or-answers.md) | Never store prompts or answers | Accepted |
| [0011](0011-admin-page-on-the-same-port.md) | The admin page shares the port and has one token | Accepted, login superseded by 0015 |
| [0012](0012-a-panel-written-on-the-server.md) | The admin panel is written on the server, in Blood | Accepted |
| [0013](0013-loops-wait-for-providers.md) | A few loops wait for providers, and workers do the rest | Accepted |
| [0014](0014-an-admin-may-add-provider-keys-in-the-panel.md) | An admin may add provider keys in the panel | Accepted |
| [0015](0015-people-sign-in-with-accounts.md) | People sign in with accounts, as members or admins | Accepted |
| [0016](0016-one-thread-watches-idle-connections.md) | One thread watches idle connections | Accepted |
| [0017](0017-only-an-admin-sees-why.md) | Only an admin sees why a provider failed | Accepted |
| [0018](0018-a-tag-makes-a-draft-release.md) | Release only a Docker image, and let a tag make a draft release | Accepted |
| [0020](0020-a-static-site-in-docs.md) | A static site in `docs/`, with demos of its own | Accepted |
| [0021](0021-panel-pictures-from-invented-use.md) | Pictures of the real panel, from invented use | Accepted |
| [0022](0022-make-the-film-with-hyperframes.md) | Make the launch film with HyperFrames | Accepted |
| [0023](0023-film-the-real-panel-with-a-script.md) | Film the real panel with a script | Accepted |
| [0024](0024-build-the-image-from-source-on-distroless.md) | Build the container image from source, on Distroless with a shell | Accepted |
| [0025](0025-bharathvaj-com-serves-the-site.md) | bharathvaj.com serves the site | Accepted |

0002 to 0011 were written on 2026-12-29 from the finished code. Their alternatives are the realistic other options, not notes from the time. There is no 0019: it was about an install script that was never released, and 0018 says why.

## Add one

1. Copy [template.md](template.md) and give it the next number.
2. Write one decision per file. If you can't name an alternative, it may not need a record.
3. Add it to the table above.

Don't rewrite an accepted record to say something else. Write a new one, and mark the old one `Superseded by NNNN`.

The idea for this setup came from [tiny-ai-gateway](https://github.com/AshikNesin/tiny-ai-gateway/tree/main/docs/adr).
