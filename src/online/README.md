# Two people, one duel

Two people on two computers can fight a duel against each other. This folder brings them together and keeps their two fights the same. It needs no server of its own.

## Where it works

The page can meet others only as a [Claude artifact](https://support.claude.com/en/articles/9547008-share-artifacts) that declares two capabilities: `room`, which shows everybody a few fields of everybody else, and `user` with the scope `profile`, which gives the names. `claude.use()` hands them to the page. A page that is opened from a file has neither. It then hides everything about other people.

Both people need a Claude account and access to the artifact. The room holds everybody who has the page open.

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
| The own connection is gone for 20 seconds | No result |
| The two pages have different versions | Neither can ask the other for a fight. Both have to load the page again |

A win counts in the record like any other, and it can win a gun.

## Files

| File | Purpose |
| --- | --- |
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
```
