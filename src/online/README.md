# Two people, one duel

Two people on two computers can fight a duel against each other. This folder brings them together and keeps their two fights the same.

## Where it works

There are two ways to meet. Both give the rest of the game the same thing: a room that shows everybody a few fields of everybody else.

**By link, in a browser.** One person asks for a link and sends it. The link ends in `#room=` and sixteen random letters, and whoever opens it is in the same room. Rooms are on a small [server of the game](../../server/README.md), which passes on what the two pages say. Nobody needs an account. Until somebody asks for a link or opens one, the page connects to nobody.

- **It works on nearly every network**, because the page only talks to one server, over the same kind of connection as any other secure page.
- **The two players don't see each other's IP address.** Cloudflare, which runs the server, sees both, as with every page that you open.
- **The server could read what passes through it**: the names that the players type, and what their mechs do. It stores none of that.
- **A page that you open from a file** can use this way too. Its links lead to the public page, because a friend can't open your file.

**In a [Claude artifact](https://support.claude.com/en/articles/9547008-share-artifacts).** An artifact may not connect to anything else, but it can declare two capabilities: `room`, and `user` with the scope `profile`, which gives the names. `claude.use()` hands them to the page. Both people need a Claude account and access to the artifact. The room holds everybody who has the page open.

People from the two ways can't meet each other.

## How it works

Both computers run the whole fight from the same seed, and send each other only what their pilots do. This is called lockstep. A message takes about 300 bytes, thirty times a second, however much happens in the arena.

1. **Same numbers.** Browsers may differ in the last digits of `Math.sin()` and the like, and two fights would drift apart. [exact.js](../exact.js) puts its own versions in place before anything else runs.
2. **Same ticks.** What a hand does takes effect a few beats later on both computers. A beat is four ticks, a thirtieth of a second. A computer that lacks the next beat of the other stands still until it comes. The delay follows the line: it grows when beats come too late and shrinks when they come early.
3. **Lost messages do no harm.** Each message repeats all beats that the other side has not confirmed.
4. **Background.** A browser lets a hidden tab speak only once a second. The hands rest there, so such a page sends its beats two seconds ahead.
5. **Check.** Every 120 ticks both compare a hash of the fight. If it differs, the fight ends and does not count.

The rules must never read a clock, `Math.random()` or anything on the screen. Otherwise the two fights differ, and `tools/online-test.mjs` fails.

## What the two people see

| What happens | What follows |
| --- | --- |
| One asks the other for a fight | A line at the top of the other's screen. The fight starts when both want it, and either can take it back before that |
| One opens the menu or switches to another tab | The fight goes on |
| One leaves the fight or closes the page | The other one wins |
| One is silent for 20 seconds | The other one wins. The one who was away reads that when they come back |
| One goes on talking, but does not say what their mech does for 25 seconds | The other one wins |
| The own connection is gone for 20 seconds | No result on this side. The other one wins |
| The server is gone for 20 seconds | No result on either side |
| The two pages have different versions | Neither can ask the other for a fight. Both have to load the page again. A page from a downloaded file stays old, so its owner has to open the link instead |

A win counts in the record like any other, and it can win a gun.

## Files

| File | Purpose |
| --- | --- |
| [door.js](door.js) | Which of the two ways this page has, the link and the name |
| [relay.js](relay.js) | The room on the server of the game |
| [lobby.js](lobby.js) | Who is here, and how two people agree on a duel |
| [duel.js](duel.js) | One duel from the agreement to its end: who counts as gone, and what the player should know |
| [lockstep.js](lockstep.js) | One fight on two computers |
| [wire.js](wire.js) | What a pilot does in one beat, as 13 bytes |
| [pulse.js](pulse.js) | A clock that also runs while the page is in the background |

## Tests

```sh
node tools/online-test.mjs            # the rules, on lines that are slow, lose messages or break
node tools/online-test.mjs good cut   # only these cases
npm run page && node tools/online-ui.mjs    # two real pages, with a room that the test plays
node tools/online-link.mjs            # two real pages that meet over a link, with a server that the test plays
```
