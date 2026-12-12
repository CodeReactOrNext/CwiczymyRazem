# Przebudowa landingu — paczka dla Astry

Wszystko w tym folderze. Kopiujesz go w całości, pracujesz krokami z tego pliku.

```
landing-redesign/
├─ README.md            ← ten plik: kroki, prompty, co dołączyć
├─ brief.md             ← cały kontekst (wklejasz w każdym kroku)
├─ references/          ← 2 zestawienia referencji z Refero (opisane w brief.md §7)
└─ current/             ← obecny landing (riff.quest, 2026-12-12)
   ├─ overview-desktop.jpg   cała strona desktop w 2 kolumnach (do oglądu układu)
   ├─ overview-mobile.jpg    cała strona mobile w 4 kolumnach
   ├─ desktop/               1440 px: pierwszy ekran, 10 wycinków, pełna strona
   └─ mobile/                390 px (@2x): pierwszy ekran, 19 wycinków
```

Każdy obraz to dla modelu ~1–1,5 tys. tokenów. Dołączaj tylko to, co wypisane przy kroku.

Prompty są po angielsku celowo — mniej tokenów, a kod i teksty i tak powstają po angielsku.

---

## Krok 1 — trzy kierunki (bez kodu)

**Dołącz:** `brief.md` (wklej), `current/overview-desktop.jpg`,
`current/desktop/desktop-00-first-screen.png`, `references/refs-1.jpg`, `references/refs-2.jpg`.

```
You are the art director for a from-scratch redesign of a landing page.
The brief below is the entire context; the images show the current page and the references.
Do not write code. Do not ask for files.

Give 3 directions that are genuinely different from each other (not variations of one idea).
For each, max 200 words:
- Thesis: one sentence — what a guitarist feels in the first 5 seconds.
- Hero: which object or moment from the guitarist's world it opens with + an ASCII wireframe.
- Signature element: the ONE place where boldness is spent. Everything else stays calm.
- Section order: list, each with one sentence on why it exists.
- Which reference(s) from §7 it leans on, and for what trait.
- Self-critique: the single most generic thing in this direction.

No intro, no summary.

<brief>
[paste brief.md]
</brief>
```

→ Wybierasz jeden kierunek i dopisujesz swoje poprawki (2–5 zdań).

---

## Krok 2 — system, spec i hero (nowa rozmowa)

**Dołącz:** `brief.md` (wklej), wybrany kierunek z poprawkami, `references/` tylko jeśli
kierunek opiera się na konkretnej referencji.

```
Chosen direction: [paste it + my corrections].

1. SYSTEM: color roles within the brief's palette, type roles and scale (desktop/mobile),
   section spacing rhythm, the ONE orchestrated motion moment (using the motion tokens).
2. SECTION SPEC: for every section — ASCII wireframe, layout as Tailwind classes,
   final English copy, what it shows (an existing component from §4 or a new one),
   mobile behaviour. Terse bullet points; a cheaper model will implement from this alone.
3. CRITIQUE: list the 3 most generic spots in your plan and fix them in the plan.
   Check every section against §3 and §5 of the brief.
4. CODE: only `HeroSection.tsx` (React 19, TS strict, Tailwind, `cn()`, house rules).
   Full file, no explanatory comments.

No intro, no summary.

<brief>
[paste brief.md]
</brief>
```

→ Spec zapisujesz jako `spec.md` w tym folderze, hero wklejasz do
`src/feature/landing/components/HeroSection.tsx`.

---

## Krok 3 — wdrożenie (tańszy model, nie Astra)

```
Wdróż sekcje landingu wg docs/landing-redesign/spec.md. Hero już jest.
Zachowaj kontrakt z §6 brief.md (propsy, LandingSEO, dynamic(), HeroAuthButtons).
Na koniec lint + testy landingu.
```

---

## Krok 4 — jedna runda przeglądu (nowa rozmowa, Astra)

**Dołącz:** nowe zrzuty (desktop: pierwszy ekran + overview; mobile: pierwszy ekran +
2–3 wycinki, które budzą wątpliwości), `spec.md`.

```
Attached: screenshots of the implemented landing (desktop + mobile) and the spec.
My notes (all of them, at once): [list]

Reply with a list of concrete changes: file → what to change.
Name at least one element to remove. Do not rewrite whole files.
```

---

## Zasady oszczędzania

- Każdy krok w nowej rozmowie: brief + wynik poprzedniego kroku, nic więcej.
- Uwagi zbieraj i wysyłaj w jednej wiadomości.
- Mały detal nie wychodzi po 2–3 próbach → popraw ręcznie albo tańszym modelem.
- Lint, testy, propsy, SEO, i18n — nigdy na Astrze.
- Wątek dłuższy niż ~15 wiadomości → nowa rozmowa z briefem i aktualnym stanem.
