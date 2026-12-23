# Creative Buddy

**Get your idea out of your head and into your notes, just by talking.**

Creative Buddy is a chat inside Obsidian that interviews you about your novel,
your game, your course, whatever you're building. It asks one question at a time,
files your answers as linked notes, and speaks up when an answer clashes with an
older one. It never fills the gaps for you.

The plugin is free. It runs on [Claude](https://claude.com/claude-code), so you'll
need a paid Claude plan, or prepaid credit, where a reply costs cents.

> You do the thinking. Creative Buddy does the rest.

![The chat beside a note. The interviewer has filed an answer into the HELM note and asks a follow-up about another note it hasn't touched.](docs/images/chat.png)

*You answer on the right, and the note beside it fills in.*

## What it's like

Say you're making a game about a spaceship that stopped dead in space.

> **Buddy:** Did the ship's AI shut the engines down itself, or did someone order
> it?
>
> **You:** Its own call. Any course it picked would start a war, so it stopped the
> ship and faked the reason.

That goes into the AI's note. Then Buddy notices that another note tells the story
differently, and asks you which version is true.

If it's a novel, it might ask what your villain is afraid of. If it's a cookbook,
who's standing in the kitchen.

The ideas stay yours: it writes down what you decide, and if you don't know yet, it
saves the question for later.

## Watch your idea take shape

![The mindmap: the project in the middle and five coloured branches for art direction, characters, gameplay, setting and story.](docs/images/mindmap.png)

*Every note lands on a live map. Click one to open it. Already have a folder full of
notes? Start there, and they all show up on the map.*

![The mindmap in radial mode: the project as a dot in the centre, each branch fanning out in its own colour.](docs/images/mindmap-radial.png)

*Same project, radial view.*

## Set it up once

You do this part one time. After that, every session starts with one click.

1. **Get Claude Code**, Anthropic's free program that lets Creative Buddy talk to
   Claude. [This beginner guide](https://code.claude.com/docs/en/terminal-guide)
   gives you one line to copy. Paste it into Terminal (PowerShell on Windows), a plain
   text window your computer already has, then log in with your usual Claude account.
2. **Get Creative Buddy.** In Obsidian, go to Settings → Community plugins → Browse,
   find Creative Buddy, install it and enable it.

Works with Obsidian 1.13 or newer on Windows, macOS and Linux, but not on phones or
tablets.

## Start talking

1. Make a folder for your project, or pick one you already have, and click into it.
2. Click the speech bubble in the left ribbon, then **Create a project from current
   folder**. Notes already in there stay, and show up on the map.
3. Tell it your idea, and answer the first question.

Stop whenever you like. Next time, the chat picks up where you left off.
If the chat can't find Claude Code, press **Run** next to *Health check* in Creative
Buddy's settings.

## Good to know

- **Cost.** With a paid Claude plan (Pro and up) there's no extra bill; it counts
  toward your plan's usual limits. Without one, log in with a prepaid
  [Claude Console](https://platform.claude.com) account and pay per reply. The two
  replies in the first picture come to 4 and 8 cents on the Sonnet 5 model; bigger
  models cost more. The free Claude plan won't work.
- **Your notes.** They're plain markdown files, and they stay if you uninstall. As
  you talk, it edits notes inside the project folder and tells you what it wrote.
  Anywhere else, it asks before it writes. Keep a backup, or start with a copy of
  the folder.
- **Privacy.** Your conversation, and the notes it reads, go to Anthropic, as in any
  Claude chat. It's told to stick to your project's folder unless you point it
  elsewhere, but nothing locks it out of the rest of the vault. Got private notes in
  there? Start the project in a fresh vault, and they stay where they are.
- **On your computer.** It finds and starts Claude Code, which lives outside your
  vault. [Here's exactly what it touches](docs/GUIDE.md#what-it-does-on-your-computer).

Everything else, from shortcuts to settings, is in the [guide](docs/GUIDE.md).
MIT licensed.
