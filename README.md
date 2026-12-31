<p align="center"><img src="web/card.jpg" alt="Offhook: an automated call center for your business" width="100%"></p>

<h3 align="center">An automated call center for your business.</h3>

<p align="center"><b><a href="https://offhook-cangt.sprites.app/">Ring it</a></b> · <b><a href="https://offhook-cangt.sprites.app/setup">Set up a line</a></b> · <b><a href="https://offhook-cangt.sprites.app/docs">Docs</a></b> · <b><a href="https://offhook-cangt.sprites.app/llms.txt">For AI</a></b></p>

Offhook is an agent that answers a business's calls. It answers questions from what the owner told it, books the visit, and rings the team when a caller wants a person. **Someone on the team types one line in reply, and the caller hears it.** Then it hangs up.

## Try it in a minute

No account, no card.

1. Open [https://offhook-cangt.sprites.app](https://offhook-cangt.sprites.app/) and press **Try it out**. You're a customer ringing a plumber. Ask what a visit costs, then book one.
2. Say you want a person. You'll see what the team sees, and you can write the answer.
3. No microphone? Type instead. No browser? Run a whole call from a terminal:

```bash
curl https://offhook-cangt.sprites.app/api/try -H 'content-type: application/json' -d '{
  "line": "tidewell",
  "say": ["My bathroom is flooded. I want a person.", "Thank you. Bye."],
  "team": "I will be there by noon."}'
```

Then [set up your own line](https://offhook-cangt.sprites.app/setup) by talking or typing. You get four digits to try it from any phone, a link for your website, and an office that shows every call. Customers call your own number: a new US one, or the one you have, forwarded.

<img src="docs/you-are-the-team.jpg" alt="A call to a made-up plumber. The caller wants a person, and whoever is trying it writes the team's answer." width="100%">

## A real call

Written down by the product itself on 30 December 2026, from one request to `/api/try`. The caller is a script. Nothing is edited.

> **Offhook**: Tidewell Plumbing, this is the automated assistant. How can I help?
>
> **Caller**: Hi, my kitchen sink is leaking. How much is a visit?
>
> **Offhook**: The visit is eighty-nine dollars, and that comes off the bill if you go ahead with the repair.
>
> **Offhook**: What town are you in?
>
> **Caller**: Can someone come tomorrow morning? I am in Norfolk.
>
> *checked the calendar*
>
> **Offhook**: Yes, we have tomorrow, Wednesday, 8 in the morning, and tomorrow, Wednesday, 10 in the morning.
>
> **Caller**: The first one is fine. Mark Ellis, 14 Grove Street, Norfolk. 757 555 0142.
>
> **Offhook**: Just to confirm, Mark Ellis at 14 Grove Street in Norfolk, for a kitchen sink leak, tomorrow, Wednesday, 8 in the morning, is that right?
>
> **Caller**: Yes, that is all right.
>
> *booked the visit: tomorrow, Wednesday, 8 in the morning. Mark Ellis, 14 Grove Street, Norfolk. kitchen sink leaking*
>
> **Offhook**: It is booked for tomorrow, Wednesday, 8 in the morning.
>
> **Caller**: No, that is everything. Bye.
>
> **Offhook**: Goodbye.

It took 28 seconds and it hung up by itself. Run your own: `curl https://offhook-cangt.sprites.app/api/try`.

## Why it needs a Sprite

| | What it does here |
|---|---|
| **Sleep and wake** | A phone line is quiet most of the day. The Sprite sleeps within a minute of the last visitor, and a call wakes it in about a second (measured 30 December). |
| **An open call keeps it awake** | A call is one WebSocket through the Sprite, both ways, so it can't fall asleep in the middle of a sentence. |
| **A disk that stays** | Every line, booking and call is in one SQLite file on the Sprite. There's no database server. |
| **A schedule that wakes it** | A sleeping machine has no timers, so a Sprite automation wakes it twice an hour to send any end-of-day message that's due. `tools/deploy.sh` |
| **Connector: Slack** | When someone rings our own line and wants a person, the Sprite posts to our Slack. The Slack key isn't in the code or on the machine. `server/slack.mjs` |
| **Connector: Box** | What our own line knows is a text file in Box. Change a price there and the next caller hears it, with no deploy. Every call to our line leaves a one-page note in the same folder. The Box key isn't in the code or on the machine either. `server/box.mjs` |
| **Spend limit** | $3 a month, so a bad day can't turn into a bill. |

[https://offhook-cangt.sprites.app/api/status](https://offhook-cangt.sprites.app/api/status) shows what's switched on, how many times each connector has worked, and when it last did.

One key is on the machine: the voice service's. Fly.io's Deepgram connector doesn't carry live calls yet, so that key can't be behind it.

## What the code won't let it do

A prompt is a request. These are rules, and each one has a check in `tests/rules.mjs`.

- It can't book a day nobody mentioned, or before the caller has heard their details read back.
- It can't book the same time twice.
- If it says it will pass something on, the message is saved, even if the model forgets.
- If a caller agrees to a time and the booking never happens, it can't hang up quietly. The team is told to confirm it.
- When it reaches for a person over a plain question, it's sent back to look at what it was told first. Only if the answer isn't there does the team's phone ring.
- Someone selling something never makes anybody's phone ring.
- A phone number can be faked, so it proves nothing. On a telephone, what we know about the number is never said, and a booking only opens to someone who gives the full name and the exact day. Three wrong tries shut it for the day.
- After goodbye, it hangs up.

## How it's checked

- `npm test` runs 115 checks with a stand-in for the voice, so it needs no key and costs nothing. Ten of them are phone calls through a phone server on your computer (`brew install livekit`). **Every update runs all of them on the Sprite itself. If one fails, the copy that's running stays.** `tools/unpack.sh`
- `node tests/live.mjs https://offhook-cangt.sprites.app` goes through the real site with the real voice: a business sets up a line, a customer rings and asks a price, asks for a person, the team types an answer, the caller hears it, it hangs up, and everything is deleted.
- `node tests/live-box.mjs https://offhook-cangt.sprites.app "What is your office plant called?"` rings our own line on the real site. On 31 December it didn't know. We added "Our office plant is called Gerald." to the file in Box, rang again, and it said "Gerald." We took the line out, rang again, and it didn't know.
- `node --env-file=.env tests/live-voice.mjs https://offhook-cangt.sprites.app` speaks to the real site out loud and times the silence before each answer: 1.6 to 3.2 seconds, with two calls at once on a slow connection (30 December). The microphone is sent at 96 kbit/s, and a voice that falls behind catches up in the pauses.
- `npm run typed` is 17 written calls with the real voice. `npm run practice` is 8 spoken ones, one AI ringing another.

## What isn't there yet

- **Phone numbers outside the US,** and calling people first. It answers calls.
- **WhatsApp, text messages, and languages other than English.**
- **Taking cards.** The code is written and tested against a stand-in, but it isn't connected to a payment company.
- **Customers.** This was built from 27 December 2026 and no outside business uses it yet. The four companies on the front page are made up, and the page says so.
- **Real deliveries to every app.** Customers can connect Slack, Teams, Discord, Google Chat, Mattermost, Rocket.Chat, a phone alert or their own system. The messages follow each app's published format and were tested against a stand-in, not inside every app.

## Run it yourself

You need Node 22.5 or newer and a [Deepgram](https://console.deepgram.com) key. New accounts come with free credit.

```bash
npm install
cp .env.example .env     # put the key in it
npm run build
npm start                # http://127.0.0.1:5700
npm test                 # needs no key and costs nothing
```

To put it on a Sprite: `tools/online.sh` makes one with a spend limit and puts the key on it, and `tools/deploy.sh` sends the code.

## For agents

| | |
|---|---|
| Test the live product | `curl https://offhook-cangt.sprites.app/api/try` explains itself. One POST runs one whole call and returns every word, what it did and what was booked. No key. |
| Facts, limits, what's missing | `https://offhook-cangt.sprites.app/llms.txt` |
| Check the code | `npm test`: 115 checks, no key and no cost. The voice is a stand-in. |
| Check it with the real voice | `npm run typed` (17 written calls) and `npm run practice` (8 spoken calls, one AI ringing another). Both need the key and use a few minutes of credit. |
| The call itself | `server/call.mjs`: prompt, tools and rules |
| Reaching the team | `server/reach.mjs` (one entry per app), `server/team.mjs` (who hears what) |
| Businesses, bookings, minutes | `server/store.mjs`, `server/account.mjs` |
| An owner's own assistant | `POST /mcp`, eight tools: `server/mcp.mjs` |
| Pages | Edit `src/pages`, then `npm run build`. Never edit `web/*.html`. |

What always holds: a customer's line can't be read or rung through `/api/try`. Addresses people type in are checked at the moment of connecting, so they can't point inside our network. Judge codes, assistant keys and sign-in links are stored only as fingerprints.

## Licence

You can read this code, run it and learn from it, for anything that doesn't make money. You can't change it, share copies of it, or use it in a business. The full terms are in [LICENSE](LICENSE) (PolyForm Strict 1.0.0). The Hack-mas judges are welcome to run and test all of it. The parts other people made keep their own licences: [THIRD-PARTY.md](THIRD-PARTY.md).
