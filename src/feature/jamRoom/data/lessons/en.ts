import type { JamLessons } from "./lessonTypes";

/** The lessons in English. Loaded only when a lesson is opened. */
export const JAM_LESSONS: JamLessons = {
  1: {
    idea: [
      "A backing track is not a cloud of sound. It is a loop of bars that comes round again and again, and one trip through it is called a chorus. A 12-bar blues is 12 bars long, many rock and pop tracks loop 4 or 8, jazz standards often run 32. Before any scale, know how long your loop is and on which bar each chord arrives.",
      "Players who know the form sound like part of the band: they lean into a change before it happens and never get lost after a busy lick. Players who don't are always a beat behind the chords. Knowing where you are is the ground every other step on this path stands on.",
    ],
    caption: "A 12-bar blues in A, in three lines of four bars. The cyan chords are the changes: feel each one coming before it arrives.",
    howTo: [
      "Play the track and only listen. Count every bar out loud, 1-2-3-4, and say the bar's number instead of 1.",
      "Write the form down: one box per bar, its chord inside. Check it against the track once.",
      "Play it again and strum one chord on beat 1 of every bar, changing with the band. Stop looking at your notes halfway through.",
      "Close your eyes and call out each change one beat before it comes.",
    ],
    listenFor: "The changes stop surprising you. Near the end of the form you feel the last bars pulling you back to the top.",
    traps: [
      "Counting beats but not bars. Say the bar number on every beat 1, or you will be lost by bar 7.",
      "Learning the form only from what you wrote down. You have to know it by ear: nothing in the Jam Room tells you which chord is on.",
    ],
  },
  2: {
    idea: [
      "The root is the note a chord is named after: A in A7, D in D7. A bass player plays it on beat 1 of almost every bar, and that is what makes the rest of the band sound like they are playing the same song.",
      "Playing only roots sounds too simple to bother with, but it does two jobs. It drives the form into your hands, and it shows you where every chord lives on the neck. Every later step, from arpeggios to guide tones, starts from knowing the root.",
    ],
    caption: "In A, the three roots of a blues sit side by side: A on the 5th fret of the low E, D and E on the 5th and 7th fret of the A string.",
    howTo: [
      "Find the root of every chord in your track on the two lowest strings, as close together as you can.",
      "Play the root on beat 1 of every bar, as a long note, through the whole form.",
      "Then play it on all four beats, like a bass line that stays put.",
      "When that is easy, add one note on beat 4 that leads into the next root: one fret above or below it.",
    ],
    listenFor: "Your note and the band's bass merge into one. A rub on beat 1 means you changed too early or too late.",
    traps: [
      "Jumping across the neck for each root. Keep them in one area, the way you will solo later.",
      "Reading the chords. The point is to know the next root before its bar arrives.",
    ],
  },
  3: {
    idea: [
      "Most players let their fingers choose what comes next: they play shapes they know and the ear just hears what happens. Edwin Gordon gave the opposite skill a name, audiation: hearing music in your head that is not sounding, the way you hear words before you say them.",
      "If you can sing a phrase, you heard it before you played it. The guitar then becomes a way to say what you already hear instead of a box of shapes to try. Singing also slows you down to what you really mean, because nobody sings a fast run by accident.",
    ],
    caption: "Hear the phrase first, sing it, find it on the neck, then sing and play it together.",
    howTo: [
      "Over the track, sing two or three notes in a rhythm you like. Keep your hands off the strings.",
      "Find those notes on the guitar: start from the first and search for the rest by ear, not by shape.",
      "Sing and play it at once. Fix every note that differs from your voice.",
      "Make it a loop: sing a phrase, play it back, sing a new one. Let the phrases grow to four or five notes.",
    ],
    listenFor: "Voice and guitar in unison. When they match, the phrase also starts to sound more like speech than like a scale.",
    traps: [
      "Singing what your fingers already know. Sing first, play second.",
      "Phrases that are too long. Two notes you really hear teach more than ten you guess.",
    ],
    fig: { hear: "Hear it in your head", sing: "Sing it", find: "Find it on the neck", together: "Sing and play together" },
  },
  4: {
    idea: [
      "Clark Terry put the way jazz has always been learned into three words: imitate, assimilate, innovate. First you copy a player exactly, then you play what you copied until it is yours, and only then do you change it.",
      "Doing it by ear, not from a tab, is the point. You hear how a good player phrases, where they breathe and which notes they land on, and you train the path from ear to hand that all improvising runs on. Eight bars are enough to learn a lot and short enough to finish.",
    ],
    caption: "Imitate, assimilate, innovate: copy it exactly, make it yours, then change it.",
    howTo: [
      "Pick a solo over a track like yours: the same style and a similar tempo. Choose 8 bars you love.",
      "Listen to them many times, until you can sing them: every note and every pause.",
      "Find them on the guitar one short phrase at a time. Slow the recording down if you need to.",
      "Play along with the recording until you match it, feel included. Then play the 8 bars over your own track.",
    ],
    listenFor: "Your notes vanish into the recording. Over your own track they still sound like music, not like an exercise.",
    traps: [
      "Skipping the singing. If you can't sing it, you will copy the notes and miss the phrasing.",
      "Choosing something too fast. A slow, melodic solo teaches more than a showpiece.",
    ],
    fig: {
      imitate: "Imitate: play along with the record",
      assimilate: "Assimilate: play it alone, in time",
      innovate: "Innovate: change it over your track",
    },
  },
  5: {
    idea: [
      "A scale is a set of notes that sound at home over a track. Over a blues or rock track in A, the classic choice is the A minor pentatonic: five notes, A, C, D, E and G, and almost nothing can sound wrong.",
      "Staying inside it is the first freedom: you stop worrying about wrong notes and start hearing what the notes you play actually do. The later steps add chord tones and changes, but they all start from feeling at home in one shape.",
    ],
    caption: "A minor pentatonic at the 5th fret. R is the root, A; the other numbers say how far each note is from it.",
    howTo: [
      "Find the key of your track. Often it is the chord the track starts and ends on.",
      "Learn the minor pentatonic box from that root, up and down, in time with the track.",
      "Improvise with only those notes: short phrases with gaps between them.",
      "Play a whole form without one note outside the box. Then start a phrase from each root, in each octave.",
    ],
    listenFor: "Nothing clashes. Some notes sound settled, like the root, and some lean somewhere, and you begin to hear the difference.",
    traps: [
      "Running the scale up and down. Play phrases, not exercises.",
      "The wrong root. If everything sounds slightly off, check the key again.",
    ],
  },
  6: {
    idea: [
      "An arpeggio is a chord played one note at a time. A7 is made of A, C#, E and G: the root, 3rd, 5th and ♭7. Those four notes are the chord, and over A7 they can't sound wrong.",
      "A scale fits the whole track; an arpeggio belongs to one chord. Switch arpeggios at the moment the chord changes and the listener hears the harmony in your line even with the band turned down. That is the sound of someone who knows the changes, not just the key.",
    ],
    caption: "A7 around the 5th fret. The cyan dots are the notes of the chord: R, 3, 5 and ♭7.",
    howTo: [
      "Learn the arpeggio of every chord in your track in one area of the neck, so you move as little as possible.",
      "Play quarter notes, one per beat, chord notes only. Switch to the next arpeggio on beat 1 of the change.",
      "Do the same in eighths, two per beat, without stopping at the change.",
      "Start each bar from a different chord note: the root, then the 3rd, then the 5th.",
    ],
    listenFor: "The changes in your line, even with the band down. Each switch should sound like the band moved, not like a mistake.",
    traps: [
      "Always starting from the root. Starting on the 3rd or the ♭7 sounds far more musical.",
      "Switching late. Be on the new chord on beat 1, not on beat 2.",
    ],
  },
  7: {
    idea: [
      "The 3rd and the 7th are the two notes that say what kind of chord it is. The 3rd tells major from minor, the 7th tells a 7 chord from a major 7. Many chords share a root or a 5th; the 3rd and 7th are what change. That is why they are called guide tones.",
      "When chords move by a fourth, as they do most of the time in blues and jazz, each guide tone is a half step or no step from a guide tone of the next chord. Joined up, they make two quiet lines that carry the whole harmony. Hal Galper and Bert Ligon both build improvising on these lines: play them bare first, decorate them later.",
    ],
    caption: "From A7 to D7, C# slides down to C and G slides down to F#. Two half steps, and that is the whole change.",
    howTo: [
      "Find the 3rd and ♭7 of every chord in your track, in one area of the neck.",
      "Play them as long notes, one per bar, always moving to the nearest guide tone of the next chord.",
      "Do it again starting from the other guide tone, so you have both lines.",
      "Then play one guide tone on beat 1 of each chord and fill the rest of the bar freely.",
    ],
    listenFor: "A slow, singing line that sounds like the harmony moving, even with no band at all. Half steps everywhere.",
    traps: [
      "Jumping to the same guide tone in every chord. Go to the nearest one: that is the whole point.",
      "Getting busy too soon. Two notes per chord first, decoration later.",
    ],
    fig: { half: "½ step" },
  },
  8: {
    idea: [
      "When the chord changes, a beginner jumps to the root of the new chord, wherever it is. Smooth players do the opposite: they look for the note of the new chord that is closest to where their hand already is.",
      "Usually it is one or two frets away. Sometimes it is the very same note, because chords share notes. This is called voice leading, and it is why a good line sounds like one thought instead of a string of separate pieces.",
    ],
    caption: "From A7 to D7: G moves one fret down to F#, C# one fret up to D, and A stays where it is.",
    howTo: [
      "Near the end of a bar, sit on any note of the current chord.",
      "When the change comes, play the nearest note of the new chord: the same note, one fret or two away.",
      "Do it on every change of the form, at a slow tempo.",
      "Then play freely in between, but keep the rule on every change.",
    ],
    listenFor: "Changes that sound smooth and joined. The line moves, but by small steps at the moments that matter.",
    traps: [
      "Moving more than two frets. If you jump, look again: there is always a closer chord tone.",
      "Forgetting shared notes. Holding the same note across a change is a fair and lovely move.",
    ],
    fig: { same: "same note", fret1: "1 fret" },
  },
  9: {
    idea: [
      "A phrase can go anywhere in the middle. What the listener remembers is where it ends. End on a chord tone on a strong beat and the phrase sounds finished; end on any note and it sounds like you ran out of ideas.",
      "Hal Galper calls these target notes: first you choose where you are going, then how you get there. It is the easiest way to make even simple lines sound intended.",
    ],
    caption: "The line wanders through E, D, C and B, then lands on C#, the 3rd of A7, on beat 3.",
    howTo: [
      "Pick a target in the next chord: its root, 3rd or 5th.",
      "Play a short phrase that ends on that note on beat 1 or beat 3.",
      "Stop there and let it ring. Leave the next beat empty.",
      "Through the whole form, end every phrase on a note of the chord that is playing.",
    ],
    listenFor: "Each phrase ends with a sense of rest. An ending that sounds like a question landed off the chord or off the beat.",
    traps: [
      "The right note at the wrong time. The target has to fall on a strong beat.",
      "Always ending on the root. The 3rd sounds more like the chord and less like an exercise.",
    ],
  },
  10: {
    idea: [
      "In jazz lines of running eighths, the notes on the beat carry the harmony and the notes between beats only connect them. Barry Harris turned this into a method: arrange the line so the chord tones land on the beats.",
      "A plain scale doesn't do it on its own. Run a seven-note scale down from the root and after a couple of beats the chord tones slip off the beat. Barry Harris's answer is one extra chromatic note, the bebop scale, which keeps the chord on the beat for the whole run.",
    ],
    caption: "The A7 bebop scale from the top: A, G, E and C# fall on the beats; G#, F#, D and B fall between them.",
    howTo: [
      "Learn the descending bebop scale of each chord: its Mixolydian scale with one extra note between the root and the ♭7. For A7: A G# G F# E D C# B.",
      "Start on the root on beat 1 and run straight down in eighths. Check that a chord tone lands on every beat.",
      "Start from the 3rd, 5th or ♭7 on beat 1 and run down the same way.",
      "When the chord changes, carry on in the new chord's bebop scale, chord tones still on the beat.",
    ],
    listenFor: "Long eighth-note lines that sound like the chord, not like a scale. The harmony is clear even without the band.",
    traps: [
      "Starting off the beat by accident. Count, and start on a chord tone on a beat.",
      "Thinking the extra note is wrong. It only passes between two beats.",
    ],
  },
  11: {
    idea: [
      "In a blues every chord is a 7 chord: A7, D7, E7. Each has its own 3rd: C# in A7, F# in D7, G# in E7. The 3rd is the note that makes a change audible, because the chord before it doesn't have it.",
      "Most blues players stay in one minor pentatonic for all 12 bars. It works, but it ignores the changes. Hitting the 3rd of each new chord as it arrives makes your solo move with the band, and you hear it in every great blues player.",
    ],
    caption: "The same 12 bars with the 3rd of each new chord, to play as it arrives: C# on A7, F# on D7, G# on E7.",
    howTo: [
      "Find the 3rd of every chord in your track near where you usually solo.",
      "Play only those 3rds, one long note on each change, through the whole form.",
      "Improvise as you normally would, but land on the 3rd every time the chord changes.",
      "Finally, reach each 3rd from one fret below.",
    ],
    listenFor: "Every change suddenly sounds deliberate. The note you land on rings with the chord instead of rubbing against it.",
    traps: [
      "Playing the minor 3rd, C over A7, on the change. It is a great blue note, but not the note that marks the change.",
      "Arriving a beat late. The 3rd comes in with the new chord.",
    ],
  },
  12: {
    idea: [
      "When a blues moves from the I chord to the IV chord, in A from A7 to D7, the ♭7 of A7 (G) sits just a half step above the 3rd of D7 (F#). Slide down one fret and you have played the change.",
      "It is the smallest move with the biggest effect: one fret, and the whole harmony shifts. On the way back, from D7 to A7, the ♭7 of D7 (C) rises a half step to the 3rd of A7 (C#). Learn these two moves and the most important change in the blues becomes one you hear before it happens.",
    ],
    caption: "G, the ♭7 of A7, falls one fret to F#, the 3rd of D7. In every key it is one half step.",
    howTo: [
      "Find the ♭7 of the I chord and the 3rd of the IV chord, one fret apart on the same string.",
      "Hold the ♭7 at the end of bar 4 and slide down to the 3rd on beat 1 of bar 5.",
      "Do it every time the I chord goes to the IV, in every chorus.",
      "Then build phrases that end on the ♭7 just before the change, so the slide becomes the end of the phrase.",
    ],
    listenFor: "The change feels like your note caused it. The band follows you, not the other way round.",
    traps: [
      "Landing on the 3rd too early. Hold the ♭7 to the last moment.",
      "Losing the form. This only works if you know exactly when the IV chord arrives.",
    ],
    fig: { half: "½ step" },
  },
  13: {
    idea: [
      "Every chord has a scale that fits it. Over a 7 chord it is usually the Mixolydian scale: a major scale with a ♭7. A7 takes A Mixolydian, D7 takes D Mixolydian, E7 takes E Mixolydian.",
      "That sounds like three scales to learn, but it isn't. A Mixolydian and D Mixolydian differ by a single note: C# in one, C in the other. Change that one note at the right moment and your running line follows the harmony. Jamey Aebersold built a whole method on this: unbroken eighths where only the changing notes move.",
    ],
    caption: "Written from the same A, the two scales differ by one note: C# over A7 becomes C over D7. That note is the change.",
    howTo: [
      "For each chord in your track, find which notes differ from the previous chord's scale.",
      "Play the first chord's scale in eighths, without stopping, in one area of the neck.",
      "When the chord changes, keep going but swap the notes that change, right on the beat.",
      "Play a whole form without one break in the eighths.",
    ],
    listenFor: "One unbroken line that changes colour with the band. A clash means you swapped the note late.",
    traps: [
      "Stopping at each change to think. Slow the track down instead and keep the eighths going.",
      "Learning every scale as a separate shape. Look only at the notes that change.",
    ],
    fig: { a_mixo: "A7 → A Mixolydian", d_mixo: "D7 → D Mixolydian" },
  },
  14: {
    idea: [
      "A chromatic note sits outside the scale, one fret away from a note that belongs. On its own it sounds wrong; leading into a chord tone it sounds like jazz, because the ear hears the tension resolve.",
      "There are two classic moves. The approach: play the note one fret below the target, then the target. The enclosure: surround the target with a note above and a note below before landing on it. Bert Ligon and Barry Harris both teach these as the first chromatic tools.",
    ],
    caption: "Reaching C#, the 3rd of A7: from one fret below, or enclosed from above and below. Amber notes lead in, cyan is the target.",
    howTo: [
      "Pick a target: the 3rd of a chord in your track.",
      "Play the note one fret below it off the beat, then the target on the next beat.",
      "Now enclose it: one scale note above, one fret below, then the target.",
      "Use one approach or enclosure per chord, the target always on a beat.",
    ],
    listenFor: "A small tension that clears at once. If it just sounds wrong, the target probably fell off the beat.",
    traps: [
      "The outside note on the beat. The chromatic note goes between beats, the target on the beat.",
      "Chromatic notes everywhere. One well-placed approach a bar is plenty.",
    ],
    fig: { below: "From below", enclose: "Enclosure" },
  },
  15: {
    idea: [
      "The ii–V–I is the most common progression in jazz: in C it is Dm7, G7, Cmaj7. Hundreds of standards are built from it, often passing through several keys in one tune.",
      "Its guide tones move in a simple pattern. The ♭7 of Dm7 (C) falls a half step to the 3rd of G7 (B), which stays as the 7th of Cmaj7. The ♭3 of Dm7 (F) stays as the ♭7 of G7, then falls to the 3rd of Cmaj7 (E). Learn that skeleton once and it works in every key; Bert Ligon calls these shapes outlines.",
    ],
    caption: "In C: C falls to B and stays; F stays, then falls to E. Two lines, two half steps, the whole ii–V–I.",
    howTo: [
      "Find a ii–V–I in your track, or make a track that is just a ii–V–I in one key.",
      "Play both guide-tone lines as long notes through the progression.",
      "Add notes around them, but keep a guide tone on beat 1 of every chord.",
      "Move the same skeleton to two other keys.",
    ],
    listenFor: "The pull of G7 into Cmaj7, coming from your line alone.",
    traps: [
      "Treating it as three separate chords. It is one move: tension on the V, release on the I.",
      "Learning it in one key only. Its whole value is that it travels.",
    ],
    fig: { half: "½ step", same: "stays" },
  },
  16: {
    idea: [
      "1-2-3-5 is a four-note cell from the root of each chord: the root, 2nd, 3rd and 5th. Over A7 it is A B C# E, over D7 D E F# A. Jerry Coker filled whole books with drills like this one.",
      "Patterns are not meant to be played in a solo as they are. They train your hands to find the chord from any root at once, and give you a ready shape to bend into real phrases. 1-2-3-5 is the best one to start with, because three of its four notes are chord tones.",
    ],
    caption: "The same four-note cell from the root of each chord: 1, 2, 3, 5. Cyan notes belong to the chord.",
    howTo: [
      "Play 1-2-3-5 from the root of every chord in eighths: two cells in a bar if the chord lasts the whole bar.",
      "Keep all the cells in one area of the neck.",
      "Play it downwards too: 5-3-2-1.",
      "Mix them: up on one chord, down on the next, without stopping.",
    ],
    listenFor: "The cell switching cleanly with every chord. You start to hear the cells as small melodies.",
    traps: [
      "Playing it as fast as you can. Clean and in time beats fast.",
      "Changing position for every chord. Find the nearest root.",
    ],
  },
  17: {
    idea: [
      "A pentatonic scale has five notes, and that is its strength: none of them can really clash. Jerry Bergonzi teaches a different pentatonic for each chord, so those five easy notes follow the harmony.",
      "The simplest version: over each 7 chord, play the major pentatonic from its root. A major pentatonic over A7, D major over D7, E major over E7. Each one holds its chord's 3rd, so switching scale on the change marks the change.",
    ],
    caption: "A major pentatonic for each chord. The cyan note is the chord's 3rd, the one that marks the change.",
    howTo: [
      "Find the major pentatonic of every chord in your track, in one area of the neck.",
      "Play each one up and down while its chord is on, switching on beat 1 of the change.",
      "Make short phrases in each pentatonic instead of runs.",
      "Land on the cyan note, the 3rd, when the chord changes.",
    ],
    listenFor: "Familiar, easy pentatonic phrases that suddenly follow every chord.",
    traps: [
      "Keeping one pentatonic for the whole track. The point is to switch.",
      "Losing the form while you think about scales. Know the form first.",
    ],
    fig: { a_pent: "A7 → A major pentatonic", d_pent: "D7 → D major pentatonic", e_pent: "E7 → E major pentatonic" },
  },
  18: {
    idea: [
      "In a blues, the minor and the major pentatonic from the same root both work, but they say different things. The minor one (A C D E G) sounds raw and bluesy, the major one (A B C# E F#) sweet and settled. The difference lives mostly in one note: C or C#.",
      "Use them as a conversation: ask with the minor pentatonic, answer with the major. Blues and country players have done it forever. It is the quickest way to make a solo sound like someone talking.",
    ],
    caption: "The question uses C, the minor 3rd. The answer uses C#, the major 3rd. That one fret is the whole contrast.",
    howTo: [
      "Play a short phrase from the minor pentatonic, then stop.",
      "Answer with a short phrase from the major pentatonic on the same root.",
      "Keep the pairs going: question, answer, question, answer.",
      "Then bend from C towards C# inside one phrase.",
    ],
    listenFor: "A clear change of mood between question and answer, like two voices.",
    traps: [
      "Mixing both scales in one phrase too soon. Keep them apart until you hear the difference.",
      "Answering in exactly the same rhythm. Change something, so it sounds like a reply.",
    ],
    fig: { question: "Question: A minor pentatonic", answer: "Answer: A major pentatonic" },
  },
  19: {
    idea: [
      "A beat can be split in different ways: one note per beat (quarters), two (eighths) or three (triplets). Each has its own energy: quarters are calm, eighths walk, triplets roll.",
      "Most players get stuck in one subdivision, so every solo moves at the same speed. Switching between the three on purpose is the easiest way to build energy without playing faster. The idea stays the same; only the rhythm changes.",
    ],
    caption: "One bar, three ways: four quarters, eight eighths, twelve triplets. The same beat, a different feel.",
    howTo: [
      "Take a short idea of three or four notes.",
      "Play it in quarters for a whole chorus.",
      "Then in eighths, then in triplets, without the track getting faster.",
      "Finally switch between them every four bars, on purpose.",
    ],
    listenFor: "Each switch changes the energy while the beat stays solid. If the track seems to speed up, your subdivision is drifting.",
    traps: [
      "Rushing the triplets. Count them out loud: 1-trip-let, 2-trip-let.",
      "Changing the notes too. Keep the idea, change only the rhythm.",
    ],
    fig: { quarters: "Quarters", eighths: "Eighths", triplets: "Triplets" },
  },
  20: {
    idea: [
      "Most players start every phrase on beat 1. It is safe, and after a few bars it is predictable: the listener knows exactly when you will come in.",
      "Starting on beat 2, beat 3 or between beats changes how the same notes feel. Phrases that start off the beat sound more like speech and less like an exercise. It is one of the quickest ways to sound less mechanical.",
    ],
    caption: "The same four notes entering on beat 2, on beat 3, or on the 'and' of 1. The cyan dot is where the phrase starts.",
    howTo: [
      "Take one short phrase you know.",
      "For a whole chorus, start it on beat 2 every time.",
      "Then on beat 3, then on the 'and' of beat 1.",
      "Finally decide before each phrase where it will start, and keep the starts varied.",
    ],
    listenFor: "The same notes sounding new. If your phrases start to feel late or rushed, count out loud.",
    traps: [
      "Starting late by accident. Beat 2 is a decision, not a hesitation.",
      "Counting only in your head. Tap your foot, so you always know where 1 is.",
    ],
    fig: { from_2: "From beat 2", from_3: "From beat 3", from_and: "From the 'and' of 1" },
  },
  21: {
    idea: [
      "Density is how many notes you play in a stretch of time. Hal Crook teaches it as a dial: you can play almost nothing, a lot, or anything in between, and the skill is turning it on purpose.",
      "A solo that is busy all the time wears the listener out; one that is sparse all the time can sound shy. Going from few notes to many and back gives the solo a shape, like a story with a calm start, a high point and an ending.",
    ],
    caption: "Eight bars that grow from one note a bar to eight, then fall back. Each dot is a note.",
    howTo: [
      "Start a chorus with one or two notes a bar.",
      "Add a few notes every bar or two, up to steady eighths.",
      "At the top, stay busy for a couple of bars.",
      "Then thin it out again, back to one note a bar by the end of the chorus.",
    ],
    listenFor: "The solo rising and falling like a wave. You should be able to point at the peak.",
    traps: [
      "Jumping from sparse to busy. Make the climb gradual.",
      "Playing faster instead of busier. The tempo stays put; only the number of notes changes.",
    ],
  },
  22: {
    idea: [
      "Most improvised phrases end when the player runs out of ideas. Hal Crook suggests the opposite: decide how long a phrase will be before you start it, for example exactly two bars.",
      "Knowing the length makes you plan the ending, and the ending is where phrases usually fall apart. It also lines your phrases up with the form, so they start and stop at the music's natural seams.",
    ],
    caption: "Phrases of a set length: two bars on, two bars off; then four on, four off.",
    howTo: [
      "Choose a length: two bars.",
      "Play for two bars, rest for two bars, through the whole form.",
      "Switch to one-bar phrases, then to four-bar phrases.",
      "Mix lengths inside one chorus, but always decide before you start.",
    ],
    listenFor: "Phrases that end exactly where you planned, with a clear finish.",
    traps: [
      "Letting a phrase run over. Stop on time, even if the idea isn't finished.",
      "Losing count of the bars. Count them out loud during the rests.",
    ],
    fig: { bars_2: "2 bars", bars_4: "4 bars", rest: "Rest" },
  },
  23: {
    idea: [
      "Silence is part of the solo. Rests let the listener take in what you played, let the band answer, and give your next phrase more weight. Victor Wooten compares music to a conversation, and nobody talks without pausing.",
      "The rule here is strict on purpose: two bars of playing, one bar of rest. At first it feels far too empty, and that is the lesson. Most players fill every gap out of nerves.",
    ],
    caption: "Two bars of playing, one bar of rest, all the way through. The dark bars are the silence.",
    howTo: [
      "Play a phrase for two bars, then don't play for a whole bar.",
      "During the rest, listen to the band and plan the next phrase.",
      "Keep the pattern through the whole form, several times round.",
      "Then let the rests vary: half a bar, a bar, two bars.",
    ],
    listenFor: "The band breathing between your phrases, and phrases that sound like answers to what came before.",
    traps: [
      "Filling the rest with a little lick. A rest is a rest.",
      "Using the rest to recover. Use it to listen.",
    ],
    fig: { play: "Play", rest: "Rest" },
  },
  24: {
    idea: [
      "With fewer notes, each one matters more. Kenny Werner writes about playing from ease instead of effort, and limiting your notes is one road there: you stop chasing notes and start shaping each one.",
      "A whole chorus on one note sounds like a joke, but it shows that rhythm, timing, volume and tone carry a solo far more than the choice of notes. Going up to three notes then feels like a lot of freedom.",
    ],
    caption: "One note can still say a lot: E in different places in the bar. Three notes are already a melody.",
    howTo: [
      "Pick one note that sounds good over the whole track, such as the root or the 5th.",
      "Play a whole chorus on that note alone, changing its rhythm, length, volume and attack.",
      "Then pick three notes close together and play a chorus with only those.",
      "Notice which rhythms you liked, and keep them when you go back to the whole scale.",
    ],
    listenFor: "That one note can be exciting. If it gets boring, change the rhythm, not the note.",
    traps: [
      "Playing the note in one rhythm. The whole lesson is rhythm.",
      "A note that clashes with one of the chords. Test it over the whole form first.",
    ],
    fig: { one_note: "One note", three_notes: "Three notes" },
  },
  25: {
    idea: [
      "A motif is a short idea, often just a rhythm with two or three notes. Great soloists don't pour out a stream of new ideas; they take one and develop it: repeat it, move it, stretch it.",
      "Hal Crook teaches this as one of the main tools of improvising. Carrying a motif across the changes, keeping its rhythm and fitting its notes to each chord, holds a solo together and makes the listener follow you.",
    ],
    caption: "One rhythm over three chords: short, short, long. The notes change to fit each chord; the cyan one is always a chord tone.",
    howTo: [
      "Make a short rhythmic idea of two to four notes.",
      "Play it over the first chord, then the same rhythm over the next chord, with notes that fit it.",
      "Keep it going through the whole form.",
      "Then vary it: the same rhythm with other notes, or longer, or moved within the bar.",
    ],
    listenFor: "A solo that sounds like it is about something. The listener can predict the rhythm and is surprised by the notes.",
    traps: [
      "Changing the rhythm along with the notes. The rhythm is what holds it together.",
      "Dropping it too soon. Stay with the motif for the whole chorus.",
    ],
  },
  26: {
    idea: [
      "Notes are only one part of music. Victor Wooten names others: dynamics (loud and soft), articulation (smooth or short), tone, rhythm, space. Each of them can be the main idea of a solo.",
      "Building a whole chorus around one element teaches you to use it on purpose. It also shows how much of your sound you have been leaving on autopilot.",
    ],
    caption: "A chorus each: one about volume, one about articulation, one about tone.",
    howTo: [
      "Chorus one, dynamics: start very quietly and get louder bit by bit, or swing between soft and loud.",
      "Chorus two, articulation: alternate smooth, connected phrases with short, choppy ones.",
      "Chorus three, tone: change pickups, where you pick, or how hard you attack.",
      "Keep the notes simple, so the element stands out.",
    ],
    listenFor: "That the element alone makes the chorus interesting, even with simple notes.",
    traps: [
      "Changing everything at once. One element per chorus.",
      "Overdoing it too little. The contrast has to be obvious.",
    ],
    fig: {
      dynamics: "Chorus 1: dynamics, quiet to loud",
      articulation: "Chorus 2: articulation, smooth or short",
      tone: "Chorus 3: tone, neck or bridge pickup",
    },
  },
  27: {
    idea: [
      "Tension is the enemy of improvising: tight hands play slower and less cleanly, a tight mind can't hear. Kenny Werner writes about exactly this: playing from a calm place where you accept every note, even a wrong one.",
      "Nobody but you can check this step. The goal is a whole solo in which you stay loose, keep breathing and let mistakes go by without stopping.",
    ],
    caption: "Breathe out, loosen your grip, keep going through mistakes, for a whole chorus.",
    howTo: [
      "Before you start, breathe out slowly and let your shoulders drop.",
      "Use the lightest grip and the softest pick attack that still sounds.",
      "Improvise, and when you hit a wrong note, carry on as if you meant it.",
      "Every few bars, check your jaw, shoulders and hands, and let go of whatever is tight.",
    ],
    listenFor: "A more even sound and, strangely, fewer mistakes, because you are no longer fighting yourself.",
    traps: [
      "Stopping after a mistake. The rule is to keep going.",
      "Mistaking relaxed for lazy. You are still listening hard.",
    ],
    fig: {
      breathe: "Breathe out before you start",
      loose: "Loose grip, light pick",
      keep_going: "Wrong note? Keep going",
      whole_chorus: "Stay loose for a whole chorus",
    },
  },
  28: {
    idea: [
      "Trading fours is a jazz tradition: soloists take turns, four bars each, often with the drummer. It is a conversation: you listen to what the other player said and answer it.",
      "With a backing track you take four bars, then leave four to the band. The rests make you keep count, and they teach you to start and finish a phrase inside a fixed space.",
    ],
    caption: "In a 12-bar blues: you take four, the band takes four, you take four. Next chorus the order flips.",
    howTo: [
      "Count the form in groups of four bars.",
      "Play a phrase in the first four bars, then rest for the next four.",
      "During your rest, listen and plan your next four.",
      "Next chorus, start with four bars of rest.",
    ],
    listenFor: "Your four bars sounding complete, with a start and an end, and you coming back in exactly on time.",
    traps: [
      "Spilling into the band's four. Finish on time.",
      "Coming in late after the band. Count your way back in.",
    ],
    fig: { you: "You", band: "Band" },
  },
  29: {
    idea: [
      "Most guitarists see the neck as boxes: scale shapes in one position. Mick Goodrick starts somewhere else: play on a single string. On one string the notes lie in a line, like on a piano, and you see distances as distances.",
      "It changes how you hear intervals: one fret is a half step, two frets a whole step, and you slide between positions instead of staying in one. It also pushes you into slides and wider melodic shapes.",
    ],
    caption: "A Mixolydian along the G string. On one string the scale is a line, not a box.",
    howTo: [
      "Pick a string; the G string is a good start.",
      "Find your track's scale along it, from the lowest fret to the highest.",
      "Improvise on that string alone for a whole chorus, with slides.",
      "Then do the same on another string.",
    ],
    listenFor: "Smooth melodic lines with slides, and phrases you don't usually play.",
    traps: [
      "Staying in one spot on the string. Use its whole length.",
      "Picking every note. Try slides and hammer-ons too.",
    ],
  },
  30: {
    idea: [
      "If your track is a song, knowing its melody is the first step to soloing over it. Many great players open a solo by playing the melody, then slowly changing it.",
      "Playing it from memory, with nothing written down, means you really know it. The melody also shows which notes the composer chose over each chord, a lesson in itself.",
    ],
    caption: "Sing it, find it, play it with the track, then play it with nothing in front of you.",
    howTo: [
      "Listen to the melody until you can sing it.",
      "Find it on the guitar, one phrase at a time.",
      "Play it over the track until it fits exactly.",
      "Play it with nothing written down, then try small changes: the rhythm, one note, an ornament.",
    ],
    listenFor: "The melody fitting the track perfectly, and you able to keep going with your eyes closed.",
    traps: [
      "Learning it only from a tab. Learn it by ear, the way you will need it.",
      "Skipping the rhythm. A melody is notes and rhythm.",
    ],
    fig: { sing_tune: "Sing the melody", find_tune: "Find it on the neck", with_track: "Play it with the track", no_chart: "Play it with no chart" },
  },
  31: {
    idea: [
      "Comping is playing chords behind a soloist. To comp your track yourself you need small chord shapes that move easily: the root, 3rd and 7th, called shell voicings.",
      "Shells hold everything that matters in a chord. They let you play any progression with very little movement, and they show where the guide tones sit under your fingers.",
    ],
    caption: "Shells for A7 and D7: the root, 3rd and ♭7. The 3rd and ♭7 are the guide tones.",
    howTo: [
      "Learn a shell for every chord in your track, with its root on the low E or the A string.",
      "Play each on beat 1 of its bar, short and clean.",
      "Add a rhythm: beats 2 and 4, or the Charleston (beat 1 and the 'and' of 2).",
      "Play the whole form without stopping.",
    ],
    listenFor: "The track sounding right with only your chords. If something sounds off, check the 3rd.",
    traps: [
      "Full barre chords. Shells move faster and sound cleaner.",
      "Strumming every beat. Space is what makes comping groove.",
    ],
  },
};
