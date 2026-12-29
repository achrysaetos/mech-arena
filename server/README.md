# The public page and the server for online duels

One small program on [Cloudflare Workers](https://developers.cloudflare.com/workers/) does two things:

- **It hands out the game.** Whoever opens [mech-arena.calt26dev.workers.dev](https://mech-arena.calt26dev.workers.dev/) gets [docs/index.html](../docs/index.html).
- **It brings two people together.** Two people who open the same link meet in a room. The room passes on what each of them says to the other one, and that is all it does. It stores nothing and writes no log. [src/online](../src/online/README.md) explains the other end. Each room is a [Durable Object](https://developers.cloudflare.com/durable-objects/), so both players are sure to reach the same one.

[worker.js](worker.js) holds the rooms, and [wrangler.jsonc](../wrangler.jsonc) says what goes online.

## Put it online

You need a Cloudflare account and [Node.js](https://nodejs.org) 22 or newer. Run this in the folder that holds `wrangler.jsonc`:

```sh
npx wrangler@4 deploy
```

The first time, your browser opens so that you can sign in to Cloudflare. If the account has never had a Worker, the command also asks which name its addresses should have. At the end it prints the address of the game, such as `https://mech-arena.<your account>.workers.dev`. Put that address into `SITE` in [door.js](../src/online/door.js), build the page with `node tools/build.mjs --view`, and run the command again.

Run the same command after every change to the page or to `worker.js`. It replaces the old version. Duels that go on at that moment reconnect by themselves.

To take everything down, run `npx wrangler@4 delete`.

### Let new versions go online by themselves

Cloudflare can run that command whenever `main` changes. You connect the two once:

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open `mech-arena`, then **Settings** and **Build**, and press **Connect**.
2. Sign in to GitHub and give Cloudflare access to this repository only.
3. Choose this repository and the branch `main`. Leave the build command empty and the deploy command as it is.
4. Under **Branch control**, make sure that **Enable Preview Builds** is off. Otherwise Cloudflare also builds every other branch, and nobody would look at the result.

## What it costs

It fits the free plan.

- **The page** costs nothing, however often people load it. Cloudflare [doesn't count or limit](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) requests for plain files.
- **The rooms** share the [free plan's](https://developers.cloudflare.com/durable-objects/platform/pricing/) 100,000 requests a day. A duel of five minutes counts as about 900, because Cloudflare counts twenty messages as one. That is enough for about 110 such duels. People who only have the page open cost next to nothing.

Once a day's requests are used up, nobody can meet until midnight UTC. All Workers of an account share this limit, and a stranger who sends a hundred thousand requests can use it up too. The free plan refuses more requests instead of charging for them. On a paid plan they cost money.

## What the rooms let in

- **Pages:** only the one at the same address, the one at its old address on GitHub, those of a server on your own computer, and pages that were opened from a file. A program that isn't a browser can claim to be one of them.
- **People:** up to eight in a room. Only somebody with the link can find a room, because its name has sixteen random letters.
- **Messages:** up to 60 a second from each person, and up to 8,192 characters in each.

## Try it on your computer

```sh
npx wrangler@4 dev                                                # shows docs/index.html at http://localhost:8787
npm run page && node tools/online-link.mjs ws://localhost:8787    # two pages from your newest code fight through it
```

Duels that you start by hand on the page at `localhost` still go through the public server. Only the second command tests a change to `worker.js`.

`node tools/online-test.mjs server link` tests the same code without Cloudflare's software.
