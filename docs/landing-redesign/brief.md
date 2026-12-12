# Landing redesign brief — riff.quest

This brief is the whole context. Do not ask for repo files unless a step says so.

## 1. The job

Redesign the home landing page (`/`) from scratch: layout, section order, hero, rhythm.
The owner's verdict on the current page: **not striking enough, and it reads as AI slop.**
Both problems must be solved together: more impact, less template.

The page has one job: a guitarist who has never heard of riff.quest understands in 5 seconds
what it does for them, and clicks "start" (free sign-up).

## 2. The product (facts, do not bend them)

riff.quest is a **free guitar practice tracker that plays like a game**: you log what you
practised, and it turns that time into points, a streak, a level and a place on the rankings.
Origin question: *"Am I actually getting better?"*

The loop everything stands on:
1. **Play.** Even 10 minutes counts.
2. **Log it.** With a timer, a manual entry, or by playing an exercise/routine/song in the app.
3. **Come back tomorrow.** The streak multiplies what you log (day 1 ×1.0 … day 5+ ×1.5).
   A missed day resets the streak but never takes points, level or gear away.

What's inside (pick, don't list everything): 200+ exercises with tabs, 50+ routines, Auto Plan,
a guided Learning Path, personal roadmaps; song board with community-rated difficulty;
daily quests, monthly seasons, 1v1 duels, boss fights; Arsenal (collect virtual guitars, pedals,
cases with Fame); Tone Studio (amp sim, pedals); optional desktop app with low-latency audio.

Must-not-break facts:
- **Free forever, no paywalls, no "Pro plan".** Funded by players on Buy Me a Coffee.
- **Only real numbers.** Read them from `HERO_STATS` in `feature/landing/data/heroStats.ts`
  (today: 4,710+ guitarists, 11,800+ hours, 23,900+ sessions). Never hardcode or invent.
- **Points ≠ Fame.** Points = record of work (level, rankings). Fame = currency spent in
  Arsenal, cannot be bought with money.
- **A tracker with a game layer, not a rhythm game.** Mic/audio detection is optional;
  points come from time, not accuracy. Nothing has to be plugged in.
- **Built by one guitarist.** No team, no company voice, no investors.
- Public name: **riff.quest** or **Riff Quest**. UI is English.

Audience: self-taught and hobby guitarists, beginner to advanced, who practise
inconsistently and can't see their progress. They know guitar culture well.

## 3. Why the current page reads as slop (avoid all of these)

Current hero: centered two-line headline with the second line in cyan, a cyan radial
"spotlight" from the top, a 3D-tilted dashboard screenshot with two floating cards bobbing
over it, and a row of big "+" numbers. Below: a standard SaaS stack — features → catalog grid →
stats → songs → plans → testimonials → mid CTA → FAQ → blog → footer. Almost every H2 is
the same two-tone trick ("Your practice, *your rules.*" with a muted second half). Three
sections in a row are the same 50/50 split (screenshot on one side, numbered feature list
on the other). Testimonials sit on a lone cream band. Screenshots of the live page:
`current/overview-desktop.jpg` (whole page), `current/desktop/*`, `current/mobile/*`.

Named defaults to avoid (both ours and the industry's):
- one word/phrase of a headline in an accent color or muted tone
- tilted-dashboard-with-floating-cards hero; big-number-with-glow hero
- top-center radial glow as the main atmosphere
- grids of identical cards (same radius, same padding, icon + title + text)
- testimonial carousel/grid, "loved by" headings, logo walls
- arrows appended to links, middle-dot meta strings, eyebrow labels above every heading
- monospace data labels, all-caps anything
- near-black + one bright accent as the *only* idea. Our palette IS near-black + cyan,
  so the character must come from **composition and guitar-world material**, not color.

**Spend boldness in one place**: one signature element on the page, everything else calm.

## 4. Raw material from the guitarist's world

Use the subject's own vernacular instead of generic tech decoration: guitar tab staff and
fret numbers, fretboard and inlays, the pick (our logo shape), pedalboard and cables,
amp knobs, metronome, a practice timer, a streak flame, an activity heatmap, a level ring,
collectible gear with rarity.

Real, working pieces that already exist and can be reused on the page
(prefer them over new mock-ups):
- `TabPreviewGlyph`, `LandingExerciseCard` — real tab snippets from real exercises
- `InteractiveExercisesSection` — "Hear every note", tab playback demo
- demos from feature landings in `feature/landing/components/*`: `SessionToProgress`,
  `PointsCalculator` (progress), `HeroFight` (bosses), `DuelFaceOff` (duels),
  `CaseReveal`, `PedalChainDemo`, `GearMarquee` (Arsenal), `RoadmapWalkthrough`,
  `ClimbAndKeep` (goals), `LatencyRace` (desktop)
- images in `public/images/*`: `hero-dashboard.webp`, `how-it-works/step-*.webp`,
  `boss-fights/`, `arsenal-landing/`, `guitar-builder/`, case and pedal renders

## 5. House rules (fixed — they override any generic design advice)

- **Dark only.** Page bg `zinc-950`. No light/dark variation, no white sections
  (one inverted "paper" band is the only exception worth proposing, and must be argued).
- **Palette with meaning:** neutrals `zinc`; `cyan` = brand/CTA/level; `amber` = Fame/rewards;
  `orange` = streak; `emerald` = success; `purple` = rare. Color only where it means something.
  Palette classes, never hex (themes swap the variables).
- **No borders, no dividers, no shadows.** Hierarchy = background layers
  (`bg-zinc-900/40` vs `bg-zinc-800/40`) and spacing. Glows/gradients for atmosphere are allowed.
- **Radius:** `rounded-lg` (8px) big, `rounded` (4px) small, `rounded-full` circles. Nothing else.
- **Never `uppercase`.** Sentence case everywhere.
- **Hover:** color/bg/opacity only, never `scale`. Every button has visible hover + `focus-visible`.
- **Motion:** framer-motion + tokens `fast 150ms / base 220ms / slow 400ms`, expo-out curve;
  entrances ≤ 8px movement; one orchestrated moment beats many small ones; respect
  reduced motion.
- **Mobile:** every block sits in a card, and only one level of card (no card in a card).
- **Breathing room:** generous padding and gaps; separation by space, not lines.
- **Fonts:** body Inter; landing headings currently Plus Jakarta (`font-landingHeading`);
  big numbers Teko. A new display face for the landing is open, if justified — one family,
  via `next/font`.
- **Mascot Kostek** (white flat pick, cut-out eyes, cyan only accent) is **not allowed on the
  landing** under current rules. You may propose it, but flag it as an owner decision; never
  add parts, colors or costumes.
- Icons: `lucide-react`; `react-icons` only for brand logos and guitar-specific glyphs.

## 6. Technical contract (keep it working)

- Stack: Next.js 16 Pages Router, React 19, TS strict, Tailwind, `cn()` from `assets/lib/utils`.
  Imports via aliases (`feature/...`, `components/...`), no `../../..`.
- `LandingPage` receives `blogs`, `spotlightExercises`, `catalogSize`, `featuredGuides`,
  `guideLiveData` from `getStaticProps`. Sections may be dropped/merged, but data that
  stays must come from these props.
- Keep `<LandingSEO faqQuestions>` (FAQPage schema) and a visible FAQ — it brings search traffic.
- Keep `<MarketingNav clearAtTop />`, `Footer`, `CookieBanner`.
- Below-the-fold sections load with `next/dynamic` (public bundle weight matters). Hero stays static.
- `HeroAuthButtons` (client-only) and its static fallback `HeroCtaButtons` must render the
  same box so the hero does not jump.
- Copy: maker's voice, plain, sentence case, "you". No "unlock your potential", "revolutionary",
  "seamless", "next-level". Turn exclusions into concrete negatives ("nothing to install").

## 7. References (images: `references/refs-1.jpg`, `references/refs-2.jpg`)

Order in the images — refs-1: Plastic Audio, Splice / Tapbots, Deezer / Telepathic, Offsuit;
refs-2: Analogue, Kippo / Suno, Discord.

Take the listed trait, rebuilt with our content. Do not clone any site.

| Ref | What to take | What to leave |
|---|---|---|
| **Plastic Audio** (plastic.audio) — lead reference | "Small studio run by an artist, each app does one job" voice; centered title-card hero with **no** object, then the first **working** product state on its own stage right after the fold; graphite bays showing one task + result; one inverted band for a single proof number; two-line closing imperative; tiny footer | lime, glass pill nav, pill buttons, 24px radii, shadows |
| **Telepathic Instruments** | one physical object as a monument in the hero, lit against black; long-form story like an equipment launch | serif mix, mono caps, human-face photo |
| **Analogue** (analogue.co) | objects before words: gear as collectible artifacts, few words per screen | light half of the page |
| **Offsuit** | one tangible object lit against black + very large conversational type (also Plus Jakarta Sans) | candy pastels |
| **Suno** | the tool itself is the hero (an input you could use right now) | warm gradient wash |
| **Tapbots** | a character as the star of a crafted, personal indie product | 3D render style (Kostek is flat) |
| **Discord** | software as a *place to spend time*, community as world | chunky all-caps, purple world |
| **Splice** | playable previews, "hands-on, not abstract" | footage of real people (owner does not appear in media) |

Common thread worth keeping: **show a working object, then its output**; quiet canvas,
loud content inside framed demonstrations; one memorable visual move.

## 8. What is open for you to decide

Section order and count (current is 11 — fewer is welcome), hero concept, the signature
element, layout rhythm, landing display font, motion moment, copy. What must exist somewhere:
the loop (play → log → come back), proof with real numbers, free-forever statement, FAQ, sign-up CTA.
