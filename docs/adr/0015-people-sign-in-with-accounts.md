# 0015. People sign in with accounts, as members or admins

- Status: Accepted
- Date: 2026-12-30

## Problem

[0011](0011-admin-page-on-the-same-port.md) gave the admin page one token, and everyone with it could do everything. The gateway is shared with a family, though. People want to see what their own keys spend, and should not reach provider keys or other people's requests for that.

## Decision

Each person has an account with a user name, a password and one of two roles:

- **Admin**: sees and changes everything, including accounts.
- **Member**: sees their own keys, and the usage and requests of those. They can change their own password, and nothing else.

What a member may open is a short list in `member_may`. Everything that is not on it is refused, so a page added later is for admins until someone decides otherwise.

An admin makes the keys and says whose they are. A member can't make any, because each key has its own budget, and more keys would mean more money.

The panel does not use `GATEWAY_ADMIN_TOKEN` any more. That is optional now, and only opens the JSON API and the metrics to scripts.

The first person signs up in the panel and is an admin. After that, sign-up is closed, and an admin adds the others. `GATEWAY_SIGNUPS=on` opens it: people can then make their own account, always as members, and at most 30 an hour. A new member has no key, so they can't spend anything until an admin gives them one.

Until the first account exists, the panel answers only to the machine it runs on, and to nobody who comes through a proxy. On a server without a browser, `blood_gateway users create NAME --role admin` makes it.

Passwords are stored as Argon2id hashes. After ten wrong tries a name has to wait a minute, and four passwords at most are checked at the same time.

## Alternatives

- **A second token for members.** Little work, but nobody could tell people apart, and taking away one person's access would change it for all.
- **Sign in with Google or GitHub.** No passwords to keep, but it needs a public address and an app registered there. That is too much for a gateway at home.
- **Ask for the token when making the first account.** It would keep out other programs on the same machine. But it is one more secret to make and find, for a step done once.
- **A switch for sign-up on the Settings page.** Easier to find, but it opens the gateway to strangers. Who runs the server should decide that.
- **Finer permissions.** Two roles cover what is needed now.

## Consequences

- Removing someone revokes their keys. A new role or password counts from the next page on.
- There is always at least one admin. One who is locked out can run `blood_gateway users password NAME` on the machine.
- Anyone can make a known name wait by guessing wrong. Browsers that are signed in already are not affected.
- Any program on the machine could make the first account before its owner does. The owner would notice, because the form is gone.
- A proxy on the same machine that hides where requests come from could let a stranger do so. Make the account before putting one in front.
- With sign-up open, someone can find out which names are taken.
- The panel always asks people to sign in. Without a token, the first account also closes the JSON API, which would be a way around that.
- Passwords travel as they are typed. Over a network, put TLS in front.

## Think again when

Someone needs to manage a part of the gateway only, or members should make keys within a budget they share.
