# The host assistant

With `FEATURE_FLAG_AI` on, a host can run an event by asking for what they want: "Garden wedding for Emma and Tom on 14 March, keep the photos secret until the next morning". An AI model on Workers AI picks the actions, and the host watches each one happen on the page.

## Turning it on

```
printf on | npx wrangler secret put FEATURE_FLAG_AI
```

Any other value turns it off. With it off, the pages look as they did before and both assistant routes answer 404. Workers AI has no local version, so `npm run dev` shows the card but can't answer. To try the real model, run `npx wrangler dev --var FEATURE_FLAG_AI:on`: the database and photos stay local, and only the model calls go to the Cloudflare account, where they count towards the free allowance.

## How it works

The browser sends the conversation to `POST /host/agent` for a new event, or `POST /host/events/:id/agent` for an existing one. The Worker asks the model, which can only pick from the fixed list in `src/features/host-agent/tools.ts`. Each tool turns into steps, and a step is a form post to a route the host's pages already use. The browser sends those posts itself, then tells the model how each one went, until the model has nothing left to do.

So the assistant can't do anything the host couldn't do by hand. The existing route still checks that the host owns the event, that the plan allows it and that the values are valid. When a route refuses, its message goes back to the model. Paid settings on a free event are turned down before the host is asked.

To add an action, add a tool that points at its route.

A host who belongs to a company is asked whether a new event is for one of their companies or just for them. The model only sees the names of the host's own companies, and the new event route refuses any other.

## What needs the host

A step waits for the host to tap "Yes" when it emails someone, changes a setting, removes a challenge or changes when guests see photos. Settings ask because the model sometimes picks the wrong one: asked to stop downloads, which no tool does, it once turned off likes instead. It now has a `cannot_do` tool for that, and the tap catches what slips through. Passwords, payments, the cover photo, extending an event and making a new link stay in their own sheets: the assistant only offers a button that opens the right one. It never approves or deletes photos.

## What the model sees

It sees what the host types, the event's settings and a few counts. It never sees photos, guest names, comments, guestbook notes or the event link. That keeps guests' content private, and it also means a guest can't write a comment that gives the assistant orders.

## Limits and cost

Each host gets 50 model calls a day and the whole site gets 90, counted in `agent_calls`. One request usually takes two to four calls.

Workers AI gives 10,000 free neurons (its usage unit) a day. By estimate, a typical call uses about 26 neurons and the longest possible one about 105, so 90 calls stay inside the free allowance. The model reasons before it answers, which takes a few seconds and most of those neurons. Don't turn that off: in tests on the real model it then got 9 of 16 awkward requests right, against 14 of 16 with it on, and changed settings nobody mentioned. The exception is a second try: now and then the model reasons until it runs out of room, so the Worker asks once more without reasoning, which counts as another call. The AI photo check shares that allowance, at about 32 neurons a photo, estimated when it sent only the thumbnail. It now sends the thumbnail and the screen-sized copy in the same single call, so measure a photo's neurons on the live site and work this out again if it has grown much. On the Workers Paid plan anything past it is billed, at most about 10 cents a day for the assistant. On the free plan both stop working until midnight UTC. If you raise a limit, work this out again.
