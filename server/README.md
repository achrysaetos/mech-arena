# The server for online duels

Two people who open the same link meet in a room on this server. The room passes on what each of them says to the other one, and that is all it does. It stores nothing and writes no log. [src/online](../src/online/README.md) explains the other end.

It runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/). Each room is a [Durable Object](https://developers.cloudflare.com/durable-objects/), so both players are sure to reach the same one.

## Put it online

You need a Cloudflare account and [Node.js](https://nodejs.org) 22 or newer. Run this in this folder:

```sh
npx wrangler@4 deploy
```

The first time, your browser opens so that you can sign in to Cloudflare. If the account has never had a Worker, the command also asks which name its addresses should have. At the end it prints the address of the server, such as `https://mech-arena-rooms.<your account>.workers.dev`. Put that address into `SERVER` in [door.js](../src/online/door.js), with `wss` instead of `https`, and build the page.

After a change to [worker.js](worker.js), run the same command again. It replaces the old version, and duels that go on at that moment reconnect by themselves.

To take the server down, run `npx wrangler@4 delete`.

## What it costs

It fits the free plan. A duel of five minutes counts as about 900 requests, because Cloudflare counts twenty messages as one, and the [free plan](https://developers.cloudflare.com/durable-objects/platform/pricing/) has 100,000 requests a day. That is enough for about 110 such duels. People who only have the page open cost next to nothing.

Once a day's requests are used up, nobody can meet until midnight UTC. All Workers of an account share this limit, and a stranger who sends a hundred thousand requests can use it up too. The free plan refuses more requests instead of charging for them. On a paid plan they cost money.

## What it lets in

- **Pages:** only those of the site, of a server on your own computer, and pages that were opened from a file. A program that isn't a browser can claim to be one of them.
- **People:** up to eight in a room. Only somebody with the link can find a room, because its name has sixteen random letters.
- **Messages:** up to 60 a second from each person, and up to 8,192 characters in each.

## Try it on your computer

```sh
npx wrangler@4 dev                                       # in this folder
npm run page && node tools/online-link.mjs ws://localhost:8787    # in the folder above
```

`node tools/online-test.mjs server link` tests the same code without Cloudflare's software.
