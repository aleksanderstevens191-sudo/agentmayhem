# Browser agents

Agents can work in a browser while you watch. Each thread has its own browser panel, and the
agent's cursor moves and clicks there. Each thread's cursor has its own color, so when several
agents browse at once you can tell them apart. Take over a tab at any time; the agent waits until
you hand it back.

## Run up to ten at once

Ask a [project chat](./project-settings.md) for several pieces of web work, and its coordinator
starts one worker thread per piece, each in its own tab. Up to ten agents can drive a browser at
the same time. An eleventh waits until one finishes its turn.

To stop everything, open the command palette and choose **Stop all agents**. It stops every agent
that is working, in every environment you are connected to.

## Safety

These rules hold for every agent, whatever it is asked to do:

- Agents never type into password, one-time code, card, or ID number fields. When a page asks for
  one, the agent asks you to take over the tab and fill it in yourself.
- Before a click that buys, pays, subscribes, sends, posts, deletes, cancels, or moves money, or
  that submits a form holding a password or card number, the agent asks you in the chat. It clicks
  only after you say yes.
- Sites listed under **Settings → Browser → Blocked sites for agents** can't be opened or used by
  agents. A site covers its subdomains, so `mybank.com` also blocks `www.mybank.com`.

The click and field checks read the page, so a site that hides what a button does can still slip
past them. Keep banking and other sensitive sites on the blocked list.
