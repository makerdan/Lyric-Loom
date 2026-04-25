import { sql } from "drizzle-orm";
import { db } from "./index";
import { knowledgeDocs } from "./schema";
import { eq } from "drizzle-orm";

const SYSTEM_DOCS = [
  {
    title: "Suno Cheat Sheet (Meta-Tags Reference)",
    filename: "suno-cheat-sheet.txt",
    content: `Suno Cheat Sheet (from Reddit)

Song Structure Metatags:

[Intro]
Marks the beginning of the song.

[Verse]
Indicates a verse section.

[Pre-Chorus]
Prepares for the chorus.

[Chorus]
Highlights the main chorus.

[Post-Chorus]
Adds a section after the chorus.

[Bridge]
Introduces a contrasting section.

[Outro]
Marks the end of the song.

[Hook]
Emphasizes a catchy part.

[Break]
Introduces a break in the song.

[Fade Out]
Gradually decreases volume to end the song.

[Fade In]
Gradually introduces a section.



Instrumental Metatags:

[Instrumental]
Adds an instrumental section.

[Guitar Solo]
Features a guitar solo.

[Piano Solo]
Features a piano solo.

[Drum Solo]
Features a drum solo.

[Bass Solo]
Features a bass solo.

[Instrumental Break]
Insert an instrumental section.



Vocal Metatags:

[Male Vocal]
Specifies male vocals.

[Female Vocal]
Specifies female vocals.

[Male and Female Vocals]
Indicates a duet.

[Choir]
Adds choir vocals.

[Spoken Word]
Creates a section with spoken vocals.

[Harmonies]
Adds vocal harmonies.

[Vulnerable Vocals]
Generates raw, emotional vocal performances.

[Whisper]
Generates softer, whispered vocals.



Specific Elements Metatags:

[Catchy Hook]
Creates a memorable hook.

[Emotional Bridge]
Adds an emotionally intense bridge.

[Powerful Outro]
Ends the song with a strong outro.

[Soft Intro]
Starts the song softly.

[Melodic Interlude]
Adds a melodic break.

[Percussion Break]
Introduces a percussion-focused section.



Atmosphere and Mood Metatags:

[Eerie Whispers]
Adds faint, unsettling background vocals.

[Ghostly Echoes]
Creates reverb-heavy, ethereal sounds.

[Ominous Drone]
Introduces a low, continuous tone for tension.

[Spectral Melody]
Generates a haunting, otherworldly melody.

[Melancholic Atmosphere]
Creates a sad or reflective mood.

[Euphoric Build]
Builds towards a joyful climax.

[Tense Underscore]
Adds underlying tension to the music.

[Serene Ambience]
Creates a peaceful, calm atmosphere.

[Nostalgic Tones]
Evokes a sense of nostalgia.



Dynamic and Progression Metatags:

[Building Intensity]
Gradually increases musical intensity.

[Climactic]
Reaches a musical high point.

[Emotional Swell]
Creates a gradual build-up of emotional intensity.

[Layered Arrangement]
Creates complex, multi-instrumental arrangements.

[Orchestral Build]
Gradually introduces orchestral elements.

[Stripped Back]
Reduces instrumentation to bare essentials.

[Sudden Break]
Introduces an abrupt change.

[Crescendo]
Gradually increases volume/intensity.

[Decrescendo]
Gradually decreases volume/intensity.



Melisma Vocals:

[Melismatic Runs]
Singing a single syllable while moving through multiple musical notes.

[Melismatic]
Adds flair and virtuosity to vocals.



Other Meta Tags:

[Bilingual]
More than one language spoken or sung.

[Mashup]

[German and English Mashup]
A mix of German and English lyrics in the song; sometimes switching mid-line.

[Orchestral]
Versatile keyword that can be used to blend with other genres like pop, rock, or electronic music to add sophistication or dramatic flair.

Sound Effect Tags:
Sound effect tags DO NOT currently work in Suno.`,
  },
  {
    title: "Information Regarding Suno AI Music Generation",
    filename: "information-suno-ai-music-generation.txt",
    content: `Information Regarding Suno AI Music Generation



Simple Mode:

In Simple Mode, Suno will take the user's text input (descriptive prompt) and use it to create a song. The prompt will be interpreted by the AI language model to generate both lyrics and music together. Suno will return 2 songs, each one AI-generated using the user's style description (based on the user's descriptive input) and AI-generated lyrics (based on the user's same descriptive input).



Custom Mode:

Custom Mode splits the text prompts into 2 text input boxes, a "Lyrics Generator" and a "Style of Music" prompt. Each has a user-selectable option to use a random generator.

The Lyrics Generator will create AI-generated, formatted lyrics, which can be edited or expanded by the user. The user may choose to add their ideas for lyrics into the input text box and hit the button "Generate Lyrics". Or, the user can write their own lyrics or edit existing text before the actual song creation.

The Style of Music text input box isn't just for music genre keywords, it also includes mood, sub-genres, descriptions, instruments, and vocal keywords. This is usually structured as a comma-separated list of keywords (with no ending period).

When the user is finished editing, they can select the 'Create' button to generate their 2 songs.

Suno uses a Large Language Model to convert the Style of Music text into music. Any word might be linked with a time period, a culture, specific song patterns, emotions, etc.

Remember, don't be limited by pre-conceived ideas of conventional music genres. It's generative AI, not a database of samples. Explore!

Selecting a style helps shape the musical elements that accompany your lyrics. It is NOT a guarantee; rather each keyword should have an equal chance at influencing the musical outcome.



Write Using Suno's Lyrics Generator:

To get better results from the Lyrics Generator:
- Add a Point of View--even inanimate objects and abstract ideas can be the focus.
- Add a Conflict--songs can be a moment in time where the outcome is uncertain.
- Add Details--AI is very good at expanding on ideas, not as good at inventing original ideas.

Ideas for after the lyrics are generated:
- Edit by deleting--AI adds a lot of filler that rhymes but doesn't contribute. Cut or change any phrase that isn't about your song. There may be fewer words, but all words carry weight.
- Play with meter and phrasing--try giving the lines different word-lengths. Try making the verse and chorus follow different patterns.
- Add line-breaks and punctuation--used to insert short pauses and change the rhythm. Hyphenated words will run together.
- Use ad-libs--phrases in parentheses will be sung by backup singers, which can alter the flow of the song.
- There's nothing wrong with using AI to generate song lyrics, but a human touch can always improve them.

Songs made entirely of short repeated phrases (even single words) are all 'hook'. Suno will create ridiculously catchy melodies guaranteed to get stuck in your head!

Suno asks that only original lyrics are used, and will censor the names of recording artists and well-known song lyrics. If you want to emulate the musical style of certain recording artist(s), then you could separately have AI generate musical style keywords that embody their discography, or certain songs of theirs.

The chosen genre is important! You may need to describe the instrument within the Style Prompt if you want to manipulate it with keywords or tags.

For example:
- A [Bass Drop] is a common feature of EDM-genre, but it makes no sense in an acoustic guitar solo.
- A [Bluegrass Banjo Interlude] will be easier to conjure within a Country-genre song, but might not work at all within an Orchestral Symphony. Then again, it might work if a 'banjo' is added to the style prompt.

Using punctuation, capitalization, and spacing can also change the vocal output--though this is not 100% reliable.



Voice Keywords:

A singing voice is generated randomly for each song, but the voice can be influenced inside both the Style of Music input text box and the Lyrics Generator input text box.

For example:
- HipHop may default to an urban male voice.
- Country will often sing with a western accent.
- Jazz may feature a soulful female vocal.
- Pop vocals are often female.

The most reliable gender vocal keywords are:
[Male Vocals]
[Female Vocals]



Song Structure Keywords/Tags:

Song structure keywords/tags help to organize and delineate the different sections of a song. Here are some common structure tags that you can use:

[Intro] - Represents the beginning of the song, setting the tone and introducing the musical theme. Depending on the genre, this could generate whispered, spoken word, soft, or normal vocals.

[Verse], [Verse 1], [Verse 2] - The main body of the song. It tells the story or develops the theme.

[Pre-Chorus] - Builds anticipation as the song transitions to the chorus. Often doesn't rhyme or appear to fit the meter. Pre-chorus is a lead-in to a chorus.

[Bridge] - A section for stray lyrics outside the main pattern. A bridge can go anywhere.

[Chorus], [Final Chorus] - The central, repeating section, often the most memorable part of the song.

[Post-Chorus] - A section following the chorus that extends or echoes the chorus theme.

[Catchy Hook] - A hook is a repetitive phrase or instrumental. A catchy part of the song, designed to grab the listener's attention.

[Break], [Percussion Break] - A few bars where the lead instruments or singer go silent, and the accompanying instruments play.

[Melodic Interlude], [Instrumental Interlude], [Guitar Instrumental], [Hard Rock Riffs], [Fingerstyle Guitar Solo], [Bass Drop], [Build], [Melodic Bass], [Syncopated Bass] - An interlude or instrumental creates an instrumental (without vocals) section.

[Outro] - Helps to prime the song to end, and may create a loop to fade out and wrap up the song.

[Refrain] - A recurring line or phrase, often at the end of verses.

[Big Finish] - May change the melody or tempo to create a climax.

[Solo] - A section where a particular instrument takes the lead with an improvisation or pre-written riff.

[Breakdown] - A section where the music drops in intensity, often featuring minimal instrumentation.

[Ad-lib] - A spontaneous vocal or instrumental addition, often adding emotion or energy.

[Finale] - The grand ending of the song, often powerful and climactic.



Style and Genre Keywords List:

Style words, genres, sub-genres, and song types can be combined to create interesting style prompts, but the list will NEVER be complete. This list is missing many world genres and regional sounds and instruments, not to mention all the undiscovered style words used in everyday language.

Dance, Festive, Groovy, Mid-Tempo, Syncopated, Tipsy
Atmospheric, Cold, Dark, Doom, Dramatic, Sinister
Adjunct, Art, Capriccio, Mellifluous, Nu, Progressive, Unusual
Anthemic, Emotional, Happy, Jubilant, Melancholy, Sad
Aggressive, Banger, Power, Stadium, Stomp
Broadway, Cabaret, Lounge, Operatic, Storytelling, Torch-Lounge, Theatrical, Troubadour, Vegas
Ethereal, Majestic, Mysterious
Ambient, Cinematic, Heat, Minimal, Slow, Sparse
German Schlager, Glam, Glitter
Bedroom, Chillwave, Intimate, Sadcore
Carnival, Distorted, Glitchy, Haunted, Hollow, Musicbox, Random
Arabian, Bangra, Calypso, Chalga, Egyptian, Hindustani, Hogaku, Jewish Music, Klezmer, Matsuri, Middle East, Polka, Russian Navy Song, Suomipop, Tribal
Appalachian, Bluegrass, Country, Folk, Freak Folk, Western
Afro-Cuban, Dance Pop, Disco, Dubstep, Disco Funk, EDM, Electro, High-NRG, House, Trance, Downtempo, Synthwave, Trap
Ambient, Cyberpunk, Drum'n'bass, Electronic, Hypnagogic, Phonk, Synthpop, Techno
Bebop, Gospel, Jazz, Latin Jazz, RnB, Soul, Bossa Nova
Forró, Mambo, Salsa, Tango
Afrobeat, Dancehall, Dub, Reggae, Reggaeton
Black Metal, Deathcore, Death Metal, Heavy Metal, Metalcore, Nu Metal, Power Metal
Pop, Dance Pop, Pop Rock, Kpop, Jpop, Synthpop
Classic Rock, Blues Rock, Emo, Glam Rock, Hardcore Punk, Indie, Industrial Rock, Punk, Rock, Skate Rock
Funk, Electro, HipHop, Phonk, Rap, Trap
Elevator, Jingle, Muzak
Adan, Call to Prayer, Gregorian Chant
I Want Song, Hero Theme, Strut, March, Military, Villain Theme
Lullaby, Nursery Rhyme, Sing-along, Toddler
Adagio, Adjunct, Andante, Allegro, Capriccio

Instruments:
Acoustic Guitar, Bass, Doublebass, Electricbass, Electric Guitar, Fingerstyle Guitar, Percussion
Chaotic, Distorted, Glitch, Noise, Random, Stuttering
glissando trombone, legato cello, Orchestral, spiccato violins, staccato viola, Symphonic
1960s, Barbershop, Big Band, Classic, Doo Wop, Girl Group, Mambo, Salooncore, Swing, Traditional

Suffix: ...core, ...jam, ...out, ...wave
Americana, Barbershop, Christmas Carol, Traditional
A Cappella, Arabian Ornamental, Dispassionate, Emotional, Ethereal, Gregorian chant, Hindustani, Lounge Singer, Melismatic, Monotone, Narration, Resonant, Spoken Word, Sprechgesang, Sultry, Scream, Torchy, Vocaloid`,
  },
  {
    title: "MasterofSFL's SUNO Guide: Researched, Tested and Confirmed",
    filename: "masterofSFL-suno-guide.txt",
    content: `MasterofSFL's SUNO Guide: Researched, Tested and Confirmed

Lyrical Control: The "Coding" of SUNO Songs

The most crucial discovery in my extensive testing and tuning of SUNO (from v3.0 onwards) is that lyrical structure, including meters, feet, meterlines, rhymes, techniques, word choice, and spacing, is the primary method for controlling your song's output. It's akin to coding. While many users focus on creating "cool" lyrics, often without formal training in lyricism, this often leads to failed generations. This is because, without direct control over a human lyricist, the only way to guide SUNO (and its underlying GPT model) is by "hard coding" through the (Un)Stress patterns of words and their flow between lines. Mastering these stress patterns is key.

How you structure your lines, what their stress patterns are, their relation and position to each other, their sonic connections and rhyming schema, all of this will affect your song more than your style or meta-tagging. I don't say this lightly. Yes, you can get a song in the genre and style you want, but ultimately everything will bind to the lyrics (Unless you use Asynchronous Lyrics as a style, however that will take your singer out of the rhythm of the song). It's that binding to the lyrics that creates the most hiccups, errors, glitches and various "weird" outputs that many people complain about.

The way you get around this is by controlling it, not fighting it. Aggressive songs want strong, building, galloping and masculine sounds that create tension, while passive and lighter songs want airy, smooth, walking and feminine sounds that create flow and calm. If you try to throw in five SPONDEE in a row, with a hard masculine rhyme in your cute R&B ballad, you're going to get a Rap verse, or something spat out; Conversely, if you have five PRRYICHS in a row, with a soft feminine rhyme, for your Thrash Metal power anthem, you're going to get something more Emo, god forbid.

Controlling this tendency means most of your song generation actually starts with you. Are you just writing lyrics, for the sake of it cause you just want something over some sick beats? That's fine, but you should be making your instrumental first (I provide a unique method down below), then using it as a base to generate lyrics over. However, if you are making lyrics because you want to tell a story with your song, express an idea or just have the song emphasize the lyrics, then you'll need to learn about and utilize lyrical structure techniques to control the song precisely and not play the SUNO Roulette until you're out of credits.

Getting Started: Basic Tools.

Before I overload you with a series of technical jargon and bullet points, let me first direct you to pull up the following resource:
- Perplexity
- Gemini
- The Suno Sumo (An Old GPT I made for all of this, but it helps)
- Metronomer, Classic

There is a lot of information within this document, much of it I won't explain in explicit detail, because it's already 27 pages. This guide is meant to be read, but also uploaded to AIs for reference.

I don't expect you, or anyone not classically trained for that matter, to know what a Spondee Hexameter with an internal rhyme, that ends on a masculine slant. Perplexity will help you quickly get these resources, and with this guide download you can upload it to help further research. Gemini I find is the fastest of the LLMs and gives reasonable results with Flash 2.5, if used as I have instructed within this guide. The Suno Sumo is an intensely crafted GPT that helped me build most of my songs' lyrics, it's outdated to a good degree now, but it's built to help you start from the basics and get into the advanced ways of lyric creation, so it's very good for brainstorming and getting a song's concept up and running, while layering more advanced techniques. Finally, Metronomer will provide you simple BPM mp3s at the sime signatures you want, which will help properly pace your songs.

Beyond Basic Rhymes: Elevating Your Lyrical Game

Moving beyond simple AABB, ABAB, or ABAX rhyme schemes is essential. Incorporating diverse schemas like AABC, ABCA, ABCDBA, ABCABC, or ABCCBA (and many others) significantly enhances SUNO's generations. Furthermore, understanding and applying internal rhymes, masculine and feminine rhymes, assonance, and alliteration, and using different schemas for various sections, will yield superior results.

This approach not only prevents your songs from sounding generic but also signals to GPT (and thus SUNO) that there's unique lyrical depth. This guides its token prediction down more interesting and colorful paths, which, in conjunction with METATAGs, often leads to the exact musical direction you're aiming for.

Genre, Tempo, and the "By 2s" Method

While the consistent method of lyrical control remains, genre, genre focus, and subgenre blends play a massive role. I can offer two key areas of guidance here:

1. Standard Lyrical Elements: Songs are typically built on standard meterlines, rhyming schemas, and techniques that influence their feel and flow. These tried-and-true methods generally work well with some tweaking.

2. Genre Blending for Vocal Aggression: If your lyrics lean towards genres like Techno, Ballad, or R&B but you desire a more aggressive vocal delivery without sacrificing much of your original lines, incorporating subgenres like Thrash or Nu-Metal can be highly effective. By subtly modifying your lyrics to match the pacing of these aggressive genres, GPT (and SUNO) will pick up on these cues, shifting its prediction towards those desired vocal characteristics.

For English/Western music, a good rule of thumb across all genres is the "By 2s" method: most elements come in pairs, except for occasional one-off statements. This means aiming for:
- 6-8 line Verses
- 2-line Pre-Chorus
- 4-6 line Chorus
- 8-12 line Bridges

This structure creates the familiar "Question and Answer" flow common in Western music. If you choose to use odd-line sections, be aware that their structure and order will dramatically impact the song's outcome--it'll either be a "banger" or fall flat. Even minor changes in foot, meter, rhyme, or punctuation can cause SUNO to either flow perfectly or exhibit glitches.

Lyric Creation with GPTs: Brainstorming, Not Generating

Most of us aren't professional lyricists, making it challenging to translate raw thoughts and feelings into a complete song. While turning to GPTs might seem like the obvious solution, the way you use them is crucial. Relying on GPTs to generate full songs upfront presents two significant drawbacks:
1. Limited Creative Control: You have almost no creative input over the song's lyrics.
2. Generic Word Choice: LLMs tend to be generic due to how token prediction works.

Instead of directly asking for lyrics, develop your song's idea, mood, themes, concepts, and desired genres in your own words. Flesh out these elements thoroughly. Only then should you approach GPTs to brainstorm. I've found three methods consistently produce quality lyrics:

1. The Friendly Method
Present your GPT with your complete idea and intended song structure (including sections, meters, feet, and meterlines). Use a prompt similar to:
"Write me lyrics for this song, under this format. Do not write like a goddamn 6th grader just trying to pass his English poetry class. Write like a professional, college graduate, with an embedded dictionary and thesaurus, attempting to write something unique and quality."

2. The Brute Force Method
This method involves prompting the LLM directly, line-by-line, with specific instructions and constraints, essentially forcing it to use its full capabilities for each individual line.

Example Prompt: "I am writing a song, which has a harsh, gritty and raw feeling, filled with anxiety and desperation, told from a third-party perspective, about a man who is doing everything he can to survive the insane and deadly conditions of the Mojave Desert. I have decided that the Intro will be just an intro, that is slow, but picks up into an Allegro tempo. I want you to write the first single line Hook, that is an Anapestic Hexameter, that starts with a Consonant and has a masculine internal rhyme. Do not write like a goddamn 6th grader just trying to pass his English poetry class. Write like a professional, college graduate, with an embedded dictionary and thesaurus, attempting to write something unique and quality."

3. The Section Method (Preferred)
This method blends the previous two. You generate larger lyrical chunks (like the Friendly Method) but force the LLM to focus intensely on each specific section (like the Brute Force Method). This requires a prior understanding of your desired song structure, including Meters, Feet, Meterlines, and Rhymes.

The Power of Layered METATAGs

The strategic layering, order, placement, and detailed description of METATAGs are paramount to controlling SUNO's output.

Structure Tags are Essential:
[Start], [Intro], [Verse 1], [Verse 2], etc., [Pre-Section], [Pre-Chorus], [Chorus], [Instrumental], [Bridge], [Solo], [Outro]

Transitional Tags for Flow:
[Post-Section (Verse/Chorus/Bridge/Etc)], [Instrumental], [Interlude], [Type Break], [Drop]

Descriptive Context for Structure and Transitions:
Adding descriptors to structure and transitional tags provides crucial context:
- [Verse] versus [Verse: Spoken Word, Guitar Focus, Rhythmic]

Consistent Focus Tags:
- [Instrument: Type]
- [Vocals: Type]
- [Genre: Type]
- [Mood: Feeling]

Instructional Tags (Hit or Miss and Highly Specific):
- [Tempo: BPM] is largely ineffective.
- [Tempo: Fast] has an impact but lacks specific context.
- [Tempo: Vivace] works consistently and effectively, likely because GPT LLMs recognize established Italian tempo markings.

Pause and Silence:
- [Pause/Silence Xs] is somewhat effective for controlling stops or quiet periods.

Precision in Directing Transitions, Vocals, and Instrumentation:
- Musical References: Use actual chord progressions and music references for precise instruction: [Chord Progression: I-IV-V (C7, F7, G7)].
- Vocal Ranges and Italian Terms: For singers, use specific ranges and Italian vocal terms: [Vocals/Vocalist: Male, Baritone, ranges A7 - G7, raspy].
- Intentional Transitions: Combine [Verse/Chorus/Bridge], [Post-Verse/Chorus/Bridge] with [Break/Drop/Build] then [Interlude/Instrumental/Solo/Vocal Only].
- Crucially, when using these breaks, you must transition back to the main song. Use tags like [Break/Instrumental/Ect begins to end], [Break, Instrumental/Ect ends], [Band Syncs], [Return to Main Riff/Song/Loop/Ect].

METATAG Dependency on Style Prompt: Some METATAGs will not function unless their underlying concept is first established in the initial Style Prompt.

Layering METATAGs: Strategic Placement:
- Structure Tags as Navigators: [Structure tags] clearly tell GPT/SUNO where proper transitions and song updates should occur.
- Sandwiching Focus Tags: [Focus Tags] appear to be better recognized when "sandwiching" [Structures]. Place them around the structure: [Tempo], [Mood], [Instrument], [Structure], [Vocals].
- Instructional Tag Placement: [Instructional Tags] are most effective when placed at the very beginning or very end of a section.

Punctuation, Capitalization, Spacing, and Sentence Structure:
All forms of punctuation, capitalization, spacing, and sentence structure within the lyrical portions of a song significantly influence SUNO's interpretation and generation.

- Periods (.): Subtle pause; affects beat/emphasis.
- Commas (,): Subtle pause; affects beat/emphasis; helps clarify phrasing.
- Exclamation Points (!): Elongates words; adds vocal intensity.
- Question Marks (?): Subtle pause; adds curious/interrogative vocal tone.
- Hyphenated Words (d-a-s-h-e-s): Sung continuously as one flow.
- Parentheses (): Ad-libs, call-and-responses, background harmonies.
- En dash (-- Hold Alt and type 0150): Creates pauses and breaks, when wrapped around vocal text.
- Em Dash (--- Hold Alt and type 0151): Creates longer pauses and breaks when wrapped around vocal text.
- Extra Line: Creates additional pause and consideration, typically allows for instrumental fills.

The Basic Song Template:

[Start][Silence 5s][Tempo: Andante][Instrument: Drum, Slow beat][Build up]
[Intro][Instrument: Guitar, Chord Progression: E5 - C5 - G5 - D5][Instrumental]...[Pause 3s]...[Drop]...[Instrument: Guitar, Riff][Verse 1][Verse 2][Pre-Chorus][Chorus][Instrumental Break][Post-Chorus][Follow Up, Quickly into Verse][Verse 1][Bridge][Post-Bridge][Solo][Pre-Chorus][Chorus][Instrumental Interlude][Outro][End]

Musical Tempo Markings (Use these for most consistent SUNO recognition):

I. Very Slow:
- Grave: 20-40 BPM
- Largo: 40-60 BPM
- Larghetto: 60-66 BPM

II. Slow:
- Lento: 45-60 BPM
- Adagissimo: Very slow
- Adagio: 66-76 BPM

III. Walking Pace:
- Largamente: Broadly
- Andante: 76-108 BPM
- Andantino: Slightly faster than Andante

IV. Moderate:
- Andante moderato: Between Andante and Moderato
- Moderato: 108-120 BPM
- Allegretto: 112-120 BPM
- Tempo comodo: At a comfortable pace

V. Fast:
- Allegro moderato: 116-120 BPM
- Allegro: 120-168 BPM
- Allegro vivace: 132-140 BPM
- Vivace: 140-176 BPM
- Allegro assai: Very fast
- Molto allegro: Very fast
- Vivacissimo: Very lively and fast

VI. Very Fast:
- Allegrissimo or Allegro vivace: 172-176 BPM
- Presto: 168-200 BPM
- Prestissimo: 200+ BPM

VII. Additional Terms:
- Accelerando: Gradually accelerating or speeding up
- Ritardando: Gradually slowing down
- Rallentando: Broadening, often implying a decrease in tempo
- Rubato: Flexible tempo for expressive purposes
- Stringendo: Pressing on faster
- Allargando: Broadening, usually slowing down
- Mosso: Movement, more lively
- Con moto: With motion
- Doppio movimento: Double the speed
- Animato: Animated or lively
- Con brio: With vigor, implies a lively tempo
- Tempo primo: Return to the first tempo
- Sostenuto: Sustained, can imply a slower tempo
- Tranquillo: Tranquilly, can imply a slower tempo
- Cantabile: In a singing style, the tempo can vary
- Scherzando: Playful or joking
- Tempo di marcia: March tempo, variable
- Tempo giusto: Strict, exact tempo

Meters & Feet: The Pulse of Your Words

Meter: The basic rhythmic structure of a line, defined by syllable count and stress patterns. English primarily uses qualitative meter (accentual verse), where rhythm is based on stressed/unstressed syllables.

Foot Name | Stress Pattern | Description | Example Word | Typical Effect
Iamb | unstressed-stressed (uS) | Most common, natural speech | de-fine | Natural, conversational; gravity/grandeur
Trochee | stressed-unstressed (Su) | Opposite of iamb | Po-et | Lighter, buoyant; can be dark/melancholic
Spondee | stressed-stressed (SS) | Two stressed syllables | No! Don't! | Strong, emphatic, urgent; slows line
Dactyl | stressed-unstressed-unstressed (Suu) | Stressed + two unstressed | tel-e-scope | Energetic, militaristic; formal/grandiose
Anapest | unstressed-unstressed-stressed (uuS) | Two unstressed + one stressed | in the heat | Fast, galloping; adds energy/movement
Pyrrhic | unstressed-unstressed (uu) | Two unstressed | on-to | Subtle rhythmic variation
Amphibrach | unstressed-stressed-unstressed (uSu) | Balanced | what-ev-er | Flowing, balanced rhythm
Amphimacer | stressed-unstressed-stressed (SuS) | Strong, driving | twen-ty-nine | Strong, driving rhythm

Meterlines: Describe the number of feet per line.
Monometer: One foot
Dimeter: Two feet
Trimeter: Three feet
Tetrameter: Four feet
Pentameter: Five feet - "Shall I compare thee to a summer's day?"
Hexameter: Six feet - "This is the forest primeval."
Heptameter: Seven feet
Octameter: Eight feet - "Deep into the darkness peering, long I stood there wond'ring, fearing."

Line Length Effects:
Short (1-4 syllables): Urgent, intense, fragmented, focused
Medium (8-10 syllables): Balanced, conversational, predictable
Long (12+ syllables): Flowing, expansive, immersive, narrative
Mixed/Varied: Dynamic, unpredictable, emotionally varied

Types of Rhymes:
Perfect (True): Stressed syllables & all subsequent sounds identical - compare / despair - Strong statements, certainty, resolution.
Near/Slant: Similar but not identical sounds - time / mine - Softer, more organic feel; less predictable.
Feminine: Two-syllable rhyme ending on unstressed syllable - running / stunning - Flowing, gentle; common in ballads/folk.
Masculine: One-syllable rhyme on stressed syllable - heart / start - Strong, definitive; clear cadence.
Internal: Rhyme within a single line - "I fled in the dead of night" - Adds internal rhythm, momentum.
Eye Rhyme: Same spelling, different pronunciation - love / move - Subtle; creates visual pattern without sonic repetition.
Assonance: Shared vowel sounds - "the rain in Spain" - Creates melody, binds lines loosely.
Alliteration: Repeated consonant at word start - "Peter Piper picked" - Adds emphasis, drives rhythm forward.

Last Words:
This is by no means an "Ultimate Guide", as LLMs and AIs are barely understood, even by those who work with them daily and claim to understand them. The fact is, as of right now, AIs like GPT and SUNO are more like animals you're trying to tame and get to follow your instructions 80% of the time, than they are machines that just follow and execute.

However, I will say this is probably the most extensive guide on the subject you'll find, as of today, that isn't branded as some expert resource behind a paywall. Through all my research, testing, iteration, retrying, ect, ect, as I said at the forefront of this guide: Lyrical Structure and Composition matters the most. If song generation is akin to telling a taxi driver where you want to go, [METATAGs] are more like the on and off ramp signs, your style prompts are the vehicle he's going to drive, but the Lyrical Structure and Composition are the road he drives it on.`,
  },
  {
    title: "Guide to Mastering Advanced Suno Features",
    filename: "guide-mastering-advanced-suno.txt",
    content: `Guide to Mastering Advanced Suno AI Features
(Premium Features and v4.5+)

Introduction: Unleash Your Musical Creativity with Suno AI

Suno AI has quickly established itself as a revolutionary artificial intelligence platform, enabling the creation of original musical compositions from simple textual descriptions, or "prompts." Launched in 2023, this technology aims to democratize music creation, making it accessible regardless of the user's technical or theoretical background.

Specific Advantages of the Premium Subscription:
- Increased creation volume (2,500 credits/Pro, 10,000 credits/Premier).
- Commercial usage rights.
- Priority access to the generation queue.
- Execution of a larger number of simultaneous tasks (up to 10).
- Early access to beta features and the latest versions (v4.5+).

Suno AI version v4.5+ marks an important milestone, with:
- Increased musical expressiveness, better variety, and genre accuracy.
- Richer and more nuanced generated vocals.
- Finer interpretation of prompts.
- Innovative tools: "Prompt Enhancement Helper," improved versions of "Covers" and "Personas."
- Maximum song length extended (up to 8 minutes).

Part 1: Expert Handling of the Suno AI Interface and Tools

The Dashboard: Overview and Discoveries
The homepage features "trending" songs and new creations. For Premium users, it highlights new features and beta functionalities.

The Library: Advanced Management of Your Creations
Central hub for organizing projects, playlists, and "Liked Songs."
- Download: MP3 or WAV formats. WAV is recommended for post-production/mixing in a DAW.
- Share: Songs are private by default ("Link-Only"). Option to make public.
- "Personas" Management: Administer created "Personas."

The Creation Space ("Create"):
Two main modes:
- SIMPLE MODE: Quick start, ideal for beginners or sketches.
- CUSTOM MODE: Fine control, essential for advanced users.

Custom Mode Interface (v4.5+):
- Lyrics field: Enter lyrics. Theoretical limit of ~3000 characters.
- Style of Music field: Describe genre, mood, instruments, tempo.
- Title field: To name your composition.
- Model Version selection: Crucial to choose the latest version (e.g., v4.5).
- Instrumental option: Switch to generate music without vocals.
- "Make Random Lyrics" and "Generate Lyrics" buttons.

Key Features of the Premium Subscription:
- CREDIT MANAGEMENT: Pro (2,500 credits/month) and Premier (10,000 credits/month).
- COMMERCIAL USAGE RIGHTS: Included in Pro/Premier.
- PRIORITY GENERATION QUEUE: Reduces waiting times.
- NUMBER OF SIMULTANEOUS JOBS: Up to 10 for Pro/Premier (vs. 2 for free).
- ACCESS TO BETA FEATURES AND V4.5+.

Advanced Editing and Creation Tools:
- "CONTINUE FROM THIS SONG" / "EXTEND": Extends clips to create complete songs.
- "REPLACE SECTIONS": Modifies specific segments without regenerating everything.
- "COVERS": Reinterprets existing songs in new styles, preserving original melody.
- "PERSONAS": Captures the "essence" (voice, style, mood) of a track for reuse.
- "STEMS": Separates vocal and instrumental tracks.
- "UPLOAD AUDIO": Integrates your own recordings (vocals, loops). Up to 120s for Pro/Premier.
- "EXCLUDE STYLES": Negative prompting to exclude genres, instruments, voices.
- "PROMPT ENHANCEMENT HELPER" (v4.5+): Assistant to optimize style prompts.

Part 2: The Art of Advanced Prompting for Custom Music Creation

Fundamental Principles of Effective Prompting:
- SPECIFICITY IS KING: More detailed prompts yield results closer to the creative intent.
- PROMPT EVOLUTION WITH V4.5+: V4.5+ favors descriptive, narrative prompts for "Style of Music."
- BASIC SYNTAX: Commas separate descriptors (genres, instruments, moods).

Using Structure Tags (META TAGS): [Bracketed] instructions to guide the AI.
- [Intro]: Start, often instrumental. Modifiable (e.g., [Long Mellow Intro]).
- [Verse]: Couplet. Modifiable (e.g., [Angry Verse], [Whispered Verse]).
- [Pre-Chorus]: Prepares chorus.
- [Chorus]: Refrain, main message.
- [Post-Chorus]: Follows chorus, variation/extension.
- [Bridge]: Lyrical/musical contrast. [Instrumental Bridge] is effective.
- [Outro]: End, conclusion. Modifiable (e.g., [Long Fading Outro]).
- [Hook]: Memorable catchphrase.
- [Interlude]: Instrumental passage. Modifiable (e.g., [Melodic Interlude]).
- [Solo] (with instrument): E.g., [Guitar solo], [Piano solo].
- [Break]: Pause, marked change.
- [Instrumental]: Purely instrumental section.
- [Spoken Word]: Spoken lyrics.
- [Climactic] / [Crescendo]: Build-up in intensity.
- [End]: Explicit end.

Advanced Directives for Vocal Interpretation in Lyrics:
- Capitalizing First Letter of a Word: Increased volume, intensity, or a shout. Use sparingly.
- Ellipsis: And then... she was gone... - Slowed delivery, more pensive or hesitant tone.
- Exclamation Marks: Stop! In the name of love! - Emphasis on word/phrase.
- Parentheses for Backing Vocals/Echoes: Hello (hello) my friend (my friend) - Creation of backing vocals, echoes, call-and-response.
- Elongated Vowels: I lo-o-o-ve this feeling - Stretching the note on the vowel.
- Onomatopoeia/Vocalizations: (Shoo-be-doo-wop) or Ah-ah-ah-ah - Guiding the melodic line.
- Descriptive Section Tags: [Whispered Verse] - Adapts the singing style of the entire section.

Sculpting Musical Style and Mood ("Style of Music" Field):
- Be specific (main genre, subgenres, mood, instrumentation, tempo).
- Rich descriptive language. E.g., "Gritty blues rock with distorted harmonica and a heavy, slow drum beat."
- Layer elements. E.g., "Chill Lo-fi with soft Rhodes piano melodies, gentle MPC-style beats, and subtle background vinyl crackles."

Creatively Combining Genres and Instruments:
- Fusions: "bittersweet Hindustani Electro-pop", "Jazztronica, Groovy, Electric piano, Urban nightlife"
- Unexpected combinations: "Folk, Introspective, Banjo and synthesizer, Rural futurism"

Using Artistic References, Cultural Influences, Time Periods:
- "In the style of Daft Punk meets Stevie Wonder" (Caution with rights)
- "Ambient, Reflective, Sitar, Urban meditation, Lo-fi textures, Indian classical influence"
- "1980s influence, Synthwave, Nostalgic, Synthesizers, 80s futurism, Analog warmth"

Leveraging "Exclude Styles" (Negative Prompts):
Specify genres, instruments, voices NOT to hear. E.g., for "Energetic Pop Rock", exclude "acoustic guitar, male vocals, excessive synthesizers".

Optimizing Prompts with "Prompt Enhancement Helper" (v4.5+):
- Transforms basic prompt into a rich, detailed, narrative style description.
- Example: Initial prompt "Deep House" -> Boosted: "Starts with Melodic Deep House ambiance, atmospheric... Transitions to modern Melodic Deep House, hypnotic... Evolves to more rhythmic/aggressive style..."

Advanced Style Prompting Strategies (v4.5+):

1. Precise Genre Combination:
Style: Dark Synthwave with a driving Industrial Techno beat, featuring ethereal female vocal pads and gritty basslines.
Exclude: guitars, upbeat melodies

2. Advanced Instrumental Specificity:
Style: Introspective Lo-fi Hip Hop, centered around a melancholic felt piano melody, MPC-style boom-bap drums with a loose swing, upright bass, and subtle vinyl crackle and tape hiss throughout.
Exclude: clean digital sounds, aggressive synths

3. Guiding Progression via Style Prompt:
Style: Epic Orchestral Trailer Music: Starts with a lone, haunting cello... builds with layered strings... Crescendo at 1:00 with powerful brass... fades to a quiet piano resolution.

4. Specific Cultural/Temporal References:
Style: 1960s Psychedelic Rock, reminiscent of early Pink Floyd, with fuzzed-out guitars, swirling Hammond organ, melodic basslines, and dreamy, reverb-drenched vocals.

5. Using Audio Effects as Descriptors:
Style: Dark Ambient Drone, featuring deep sub-bass, layered synth pads with long delays and vast plate reverb, occasional atonal textures, and a sense of desolate space.

Part 3: Advanced Techniques and Production Workflows

Creating Long and Coherent Songs (up to 8 minutes with v4.5):
1. Generate the first segment (45s - 2min).
2. Select the best clip, click "..." > "Continue from this clip" or "Extend."
3. Maintain stylistic coherence: Leave "Style of Music" empty to continue the previous style.
4. Add new lyrics with structure tags.
5. Repeat process until desired length/structure.
6. Final assembly ("Get Full Song").

Mastering "Replace Sections":
1. Access: Library or Create > "..." > "Edit" > "Replace Section."
2. Select area: Click/drag on waveform/timeline.
3. Modify lyrics or add instrumental tags.
4. "Make Same Length as Section" option.
5. Click "Recreate Section." Choose best of two versions.

"Covers" Feature: Reinterpret existing track in new style, preserving original melody.
1. Access: "..." > "Create" > "Cover Song."
2. Lyrics: Imported automatically if they exist.
3. Style prompt: Define the new music style.

"Personas" Feature: Capture "essence" of a track for reuse.
1. Creation: On a liked track, "..." > "Create" > "Make a Persona."
2. Management: Name Persona, image/description, public or private.
3. Usage: In Custom Mode, select saved Persona.

Using Stems (Separate Vocal/Instrumental Tracks):
- Separates into vocal track (acapella) and global instrumental track.
- Access: "..." > "Create" > "Get Stems."
- Limitations: No individual instrument tracks (drums, bass, etc.).
- Quality and artifacts: May have "bleed" or artifacts.

Complete Summary of Structure Meta Tags:
[Intro] - Start of the song. E.g., [Intro - Ethereal synth pads and soft chimes]
[Verse], [Verse 1], [Verse 2] - Couplet sections.
[Pre-Chorus] - Section preparing the chorus.
[Chorus] - Refrain. E.g., [Chorus - Powerful and anthemic]
[Post-Chorus] - Section following the chorus.
[Bridge] - Bridge, contrasting section. [Instrumental Bridge] often well interpreted.
[Outro] - End of the song. E.g., [Outro - Fade out with repeating vocal line]
[Hook] - Musical/lyrical catchphrase.
[Interlude] - Instrumental passage. E.g., [Melodic Interlude]
[Solo] (with instrument) - ALWAYS specify the instrument. E.g., [Saxophone Solo]
[Break] - Pause or marked change. E.g., [Drum Break]
[Instrumental] - Purely instrumental section.
[Spoken Word] - Spoken lyrics.
[Crescendo] / [Climactic] - Build-up in intensity.
[End] - Explicit end. Alternative to [Outro].
[Silence] / [Pause] - Introduction of a silence. E.g., [Pause - 2 seconds]
[Vocal Effect: Echo] - Suggests vocal effect.
[Mood: Melancholic] - Suggests mood for section.

Glossary:
- Prompt: Textual instruction given to the AI to guide music generation.
- Meta Tag: Specific tag (e.g., [Verse], [Chorus]) inserted in lyrics for song structure/performance aspects.
- Stem: Separate audio track (in Suno: vocals vs. global instrumental).
- DAW (Digital Audio Workstation): Software for audio editing (Ableton Live, Logic Pro, Audacity).
- BPM (Beats Per Minute): Unit of tempo measurement.
- Custom Mode: Advanced creation mode in Suno AI.
- Extend: Feature to prolong an existing music clip.
- Replace Sections: Feature to modify a specific portion of a song.
- Covers: Feature to reinterpret a track in a new style while keeping the melody.
- Personas: Feature to capture and reuse the vocal and stylistic essence of a track.
- Upload Audio: Feature to upload your own audio files into Suno.
- Exclude Styles: Negative prompting feature to exclude certain elements.
- Prompt Enhancement Helper: Tool (v4.5+) to enrich style prompts.`,
  },
  {
    title: "More Suno AI Musical Style Keywords (Verified Combinations)",
    filename: "more-suno-musical-style-keywords.txt",
    content: `More Suno AI Musical Style Keywords

Suno.com - Musical Style Keywords (Verified):

acoustic chicago blues, cape verdean afro-jazz, ambient house 16-bit, arabic reggae rock, electro-jungle, hindi southern rock, portuguese breakbeat, korean pacific reggae, surf flamenco, instrumental bluegrass, cajun griot, choral celtic, dakar afro-cuban jazz, hypnagogic pacific reggae, koto gnawa, new orleans grunge, prog avant-garde jazz, dark goa trance, dreamy swing, garage tango, grunge cumbia, shoegaze psybient, acoustic chicago blues algorave, afro-funk, ambient dub techno, arabic pop, reggaetonwave, classical cumbia, hindi jungle, portuguese barbershop, russian dembow, surf classical, bluegrass, cajun algorave, choral big band, cumbia metal, hypnagogic goa trance, koto g-funk, new orleans dembow, prog ambient noise wall, dark electropop, dreamy soul, garage grunge bedroom pop, shoegaze cumbia, acoustic chicago blues, afro-cuban jazz griot, ambient dub boogie, arabic mariachi reggae, dirty south, choral afro-jazz, hindi dream pop, portuguese acoustic rock, urdu rumba, surf acoustic blues, big band new jack swing, cajun afrikaner folk, choral bedroom pop, cumbia acoustic blues, hypnagogic garage, koto drill and bass, new orleans cloud rap, prog afrobeat, reggae dark drum and bass, dreamy shoegaze, electro-chanson, grunge americana, shoegaze boom bap, acoustic carnatic, afro-cuban jazz doo-wop, ambient dub bedroom pop, arabic egyptian, bubblegum bass symphonic metal, hindi doo-wop, portuguese 16-bit, urdu jazzwave, surf, big band grunge, cajun acid rock, choral ambient techno, cumbia, shoegaze afro-funk, hypnagogic electropop, koto dembow, new orleans chillwave, prog afro-jazz, reggae cumbia, dark dance, dreamy pacific reggae, electro-bossa nova, grunge american primitivism, southern rock, acoustic blues slushwave, afro-cuban jazz crunk, alternative rock, arabic classical, soulful soul, ambient dub bachata, hindi chanson, mandarin trance, urdu house, hypnagogic ambient trance, big band cumbia, cajun, choral ambient noise wall, crunk swamp blues, shoegaze afro-cuban jazz, koto coptic, new orleans carnatic, prog afro-funk, rap dirty south, sertanejo southern rock, dark coptic, dreamy house, electro-alternative r&b, grunge afro-cuban jazz, sertanejo emo, acoustic blues mariachi, afro-cuban jazz, alternative r&b griot, arabic ambient techno, soulful ska, drumstep soul, hindi carnatic, mandarin math rock, urdu electropop, hypnagogic algorave, big band boogie, cabaretwave, choral alt-country, crunk punk, koto boom bap, new jack swing big band, pop synthpop, raga jazz, soulful city pop, dark alternative rock, dreamy drum and bass, egyptian flamenco, griot shoegaze, saxophone opera, acoustic afropiano, afro trap alt-pop, afropiano, arabic 16-bit, arabic african folk, hindi alt-country, mandarin drum and bass, urdu acid jazz, hyphy egyptian, big band ambient house, cabaret rock, choral 16-bit, crunk goa trance, koto alt-pop, new orleans alternative r&b, popcorn rap, soulful folk, dark blues, dreamy fife and drum blues, egyptian griot reggae, saxophone gnawa, acoustic acid rock, afro house rock, alt-country surf rock, appalachian folk flamenco, liverpool big band, hindi afrobeat, mandarin disco, spanish samba, hyphy, bengali surf rock, bubblegum dance chanson, chillwave samba, country afro-cuban jazz, kawaii future bass polka, motown pop, bossa nova, raga edm, soulful cabaret, dark acid jazz, dreamy chillwave, edm swamp blues, griot indie, saxophone g-funk, acid trance, afro house drill and bass, alt-country dubstep, appalachian folk cloud rap, dance drill, hindi african folk, mandarin delta blues, spanish pop, hyper-southern rock, bengali surf, bubblegum dance, chillwave caribbean, country dancehall, kawaii future bass afropiano, acid house boom bap, afrikaner folk tango, alt-country jazz, appalachian folk, dance hip hop, hindi, mandarin city pop, spanish r&b, hyphy alt-country, bengali salsa, bubblegum dance ambient, chillwave bossa nova, country blues crunk, kawaii future bass, model urban, raga carnatic, soulful big band, dark alt-country, dreamy carnatic, edm punjabi, griot folk, saxophone boom bap, acid house, afrikaner folk, alt-country grunge, appalachian, dark celtic folk, hindi bluegrass, mandarin chanson, spanish folk rock, hyphy afrobeat, bengali portuguese, bubblegum bass, chillwave, country blues, kawaii bass, model new jack swing, raga, soulful bebop, dark afrobeat, dreamy, edm new jack swing, griot, saxophone, acid jazz synthpop, afrikaner, alt-country funk, ambient trance, celtic folk, hindi bebop, mandarin blues, spanish flamenco folk, hyphy bluegrass, bengali okinawan, bubblegum alt-pop, chillsynth, country afrobeat, jazzwave, model indie, r&b amapiano, soulful afrobeat, dark, dreamy 16-bit, edm cumbia, griot drum and bass, rock cumbia, acid jazz, afropop, alt-country, ambient noise wall, celtic doom metal, hindi bachata, mandarin blues rock, spanish, hyphy acid house, bengali, bubblegum, chillstep, country, jazz fusion drum and bass, lo-fi chill hop, r&b, smooth jazz, dark 16-bit, dreamy 808s, edm bossa nova, griot chanson, rock baroque, acid, afrobeats, alt-j inspired, ambient neo-soul, celtic, hindi afrobeat, mandarin baroque, soul funk, hypnagogic pop, bengali afrikaner folk, bubblegum bass pop, chillhop, country western swing, jazz fusion, lo-fi, r&b bass, smooth jazz acid, dark 808s, dreamy 60s, edm ambient, rock 16-bit, acid afropop, afrikaner folk music, alt-indie, ambient, celtic bagpipe, hindi acid house, mandarin ambient, souful singer-songwriter, hypnagogic indie, bengali afro-cuban jazz, bubblegum bass neo-soul, chilean folk, country western, jazz folk, lo-fi hip hop, r&b atmospheric, soulful r&b, dark 60s, dreamy 50s, edm acoustic, rock, acoustic chicago blues, afro trap, alt-country dark folk, ambient neo-soul, carnatic indian classical, hindi 16-bit, mandarin acoustic, soulful indie, hypnagogic hip hop, bengali afro-funk, bossa nova new jack swing, chilean, country synth, jazz folk afrobeat, lo-fi electronic, r&b 16-bit, soulful, dark 50s`,
  },
  {
    title: "Suno Help Documents (Official Suno Knowledge Base)",
    filename: "suno-help-documents.txt",
    content: `Suno Help Documents & Their Version Dates
(Edited: 06.03.2025)

Making Music:

How do I make a song?
You can make a song in seconds using Suno! Suno allows you to create by entering a simple description, or by entering information including lyrics, style and title.

First, tap Create, or the Create button. Then, simply type a description in the Song Description field. If you do not want lyrics, be sure to enable the Instrumental toggle!

If you use the toggle next to Custom, several new fields will appear. The Create button will be disabled until you enter Lyrics (or toggle to Instrumental), the Style of Music, and Title. After tapping Create, two versions of your song will be generated!

How long will my song be?
Suno allows you to choose between 4 models for creating new songs:
- v2 is the oldest available model, allowing for songs up to 1 minute and 20 seconds.
- v3's maximum song length is 2 minutes.
- v3.5 is our default Basic (free) tier model, now with 4 minutes in the initial generation.
- V4 is our current Pro and Premier model, which also provides up to 4 minutes of output in the initial generation.

You can now use Extend to add more music to the end of your song.

How do I make my song longer?
You can make songs longer by using the Extend feature. This can extend your maximum song length beyond 4 minutes!

From the Create or Library menu, locate the song you want to extend. Tap or click the triple-dot icon and find Extend in the menu that appears. After entering your new lyrics, scroll down to add a title for your song extension. You can also choose a specific point to extend from. After you've listened to the new parts, tap the triple-dot icon next to your favorite extension and choose Get Whole Song to generate a full version with both parts together!

How do I crop a song?
Pro and Premier users can use Crop to fix the beginning or end of your song!
Find a song in Library or in Create > Click the triple-dot More Actions menu button > Go to Edit and click Crop Song > Click and drag across the waveform to make a selection.

Can I replace a section of a song?
Pro and Premier subscribers have access to Replace Section, allowing you to replace a part of your songs.
From the Create or Library view, click the triple-dot More Actions menu and choose Edit and locate Replace Section. Select Replace Section. Click and drag to highlight the section you'd like to replace. You can modify the lyrics, then click Recreate Section. After clicking Confirm, two new versions are created.

How do I use my own lyrics?
Go to the Create tab and look for the Custom toggle. With Custom enabled, a new field for Lyrics will appear, with Style of Music and Title appearing below. You can also use the button to Make Random Lyrics. Regardless of which version of Suno you use, you retain all ownership and rights to any original lyrics you input into Suno.

How do I download my songs?
From your Library, tap the triple-dot icon next to the song you want to download. If you have a Basic plan, you will find Download Audio (mp3) or Download Video (m4a). With Pro or Premier plans, you also have the ability to download wav files.

Can I change the voice or lyrics in my song?
One way to change up the voice, lyrics, or both, is to use the Reuse Prompt function. Find the triple-dot icon next to the song you want to remake and choose Reuse Prompt. This will automatically fill in all of the same details you had previously, but will also allow you to make changes before creating a new version.

Can I separate the vocals and instruments from my songs?
Pro and Premier users have access to Stems! This separates vocals from the instruments in your song.
Go to Library or Create and tap the triple dot icon to the right of the song of your choice to find Get Stems. Suno will create two new songs, a Vocal version and an Instrumental version.

Will my song appear on the Suno home page?
Songs are private by default. From your Library, tap the triple-dot icon to the right of the track you want to change. Under Visibility, the highlighted preference is set to Link Only. Tap Public, and your song will now be on your public profile, available to search, and potentially in featured playlists on our home page!

What does the version number mean?
That's the model you're using to generate songs in Suno! You can try out the different options and hear the difference in how the songs are made. Pro and Premier subscribers get early access to newer models.

What does Upload Audio do?
Upload Audio allows you to turn any sound into music. Whether you've recorded a melody or you hear a sound that could be your next beat, Suno can bring your idea to life.
- Tap Create, and Upload Audio will be located at the top center.
- The Upload window will allow you to import a file from your device or record a new audio clip between 6 and 60 seconds (up to 120 seconds for Pro/Premier users).

How do I delete a song?
Visit your Library or Create menu and tap the triple-dot icon next to the song of your choice. Scroll all the way down to find Move to Trash. Tap the triple-dot icon and the menu will provide options to Restore to Library or Delete Permanently.

How do I share my music?
By default, newly created songs are set to Private/Link Only. In the Library, locate the Copy Link button for the song you wish to share. Alternatively, tap the triple-dot icon, then choose one of the Share options.

Suno Plans & Credits:

What is the difference between the free plan and the paid plans?
The Basic plan is free. Pro and Premier plans offer more credits, commercial usage rights, priority generation queue, and access to advanced features like Replace Section, Covers, Personas, and Stems.

How many credits does it cost to generate a song?
Each song generation uses 10 credits. This creates two songs. Using Extend or Replace Section also uses credits.

What are credits?
Credits are used to generate songs and use premium features. Basic plan users receive a limited number of credits that refresh monthly. Pro plan: 2,500 credits/month. Premier plan: 10,000 credits/month.

Suno Terms of Service (Summary):
- Songs generated with a Basic plan are only available for personal, non-commercial use.
- Songs generated with a Pro or Premier plan include commercial use rights.
- Suno cannot guarantee your local copyright office will protect your work.
- You retain ownership and rights to any original lyrics you input into Suno.

Suno Community Guidelines (Edited 01.29.2025):
- Be kind: Harassment, bullying, or abusive behavior will not be tolerated.
- Constructive feedback: Focus on the content, not the person behind it.
- Respect privacy: Don't share others' private information without their consent.
- No impersonation: Don't pretend to be someone else.
- Intellectual Property: Respect copyright laws.
- Your generated content visibility: If set to Public, it will be visible on your page. If set to Link-Only, it is not private.
- Ownership vs Use Rights: Songs generated with a Basic plan are only for personal use. Pro or Premier includes commercial use rights.
- Forbidden Content: No sexual content, violence promotion, hate speech, false information, or illegal activities.
- No spam or fake engagement.
- Consequences of violating rules: Warnings, temporary suspension, or account termination.`,
  },
  {
    title: "Example Prompts and Genre, Style & Tempo Keywords for AI Music",
    filename: "example-prompts-keywords.txt",
    content: `Example Prompts and Genre, Style, & Tempo Keywords for AI Music Generation

Genre Tags:

Acapella, Acid Jazz, Acid Rock, Acoustic Guitar, Adagio, Adjan, Adjunct, Adult Contemporary, Afro-Cuban, Afrobeat, Aggressive, Allegro, Ambient, Americana, Andante, Anthemic, Arabian, Arabian Ornamental, Art, Atmospheric, Atmospheric Black Metal, Audiobook Background, Avant-garde, Avant-garde Jazz, Avant-garde Metal, Background, Banger, Bangra, Barbershop, Bass, Bass House, Beatboxing, Bebop, Bedroom, Big Band, Black Metal, Bluegrass, Blues, Blues Rock, Bolero, Bossa Nova, Broadway, Brostep, Butoh, Cabaret, Calypso, Call to Prayer, Calming, Carnival, Carnatic, Celtic, Chaotic, Chalga, Chamber Music, Chanson, Chillhop, Chillout, Chillwave, Chiptune, Choir, Christmas Carol, Cinematic, Classic, Classic Rock, Classical Crossover, Club, Comedy Rock, Composer, Contemporary Classical, Contemporary R&B, Cool Jazz, Country, Country Blues, Country Rock, Cowboy, Crunk, Cyberpunk, Dance, Dance Pop, Dancehall, Dark, Dark Ambient, Dark Cabaret, Dark Electro, Dark Folk, Dark Jazz, Dark Pop, Darkwave, Death Metal, Deathcore, Deep House, Deep Techno, Delta Blues, Desert Rock, Disco, Disco Funk, Distorted, Doom, Doom Metal, Doo Wop, Downtempo, Dream Pop, Drone, Drum and Bass, Dub, Dub Techno, Dubstep, Dungeon Synth, EDM, Electro, Electro Swing, Electroacoustic, Electronic, Electronic Rock, Electropop, Emo, Emotional, Enka, Epic, Ethereal, Ethnic, Eurodance, Europop, Experimental, Experimental Rock, Experimental Metal, Fado, Festive, Fingerstyle Guitar, Flamenco, Folk, Folk Metal, Folk Punk, Folk Rock, Forro, Freak Folk, Freestyle, French House, Funk, Funk Metal, Funk Rock, Future Bass, Future Garage, Future House, Gabber, Garage Rock, Glam Rock, Glitch, Glitch Hop, Glitch Pop, Goa Trance, Gospel, Gothic Metal, Gothic Rock, Gregorian Chant, Groove Metal, Groovy, Grunge, Guajira, Gypsy Jazz, Happy Hardcore, Hard Bop, Hard Rock, Hardcore Punk, Hardstyle, Harsh Noise, Haunted, Hawaiian, Heat, Heavy Metal, Heavy Metal Trap, High-NRG, Hindustani, Hip Hop, Honky Tonk, House, Hyperpop, IDM (Intelligent Dance Music), Indie, Indie Folk, Indie Pop, Indie Rock, Industrial, Industrial Metal, Industrial Rock, Instrumental, Instrumental Rock, Intimate, Irish Folk, Islamic Call to Prayer, Italian Opera, Jazz, Jazz Fusion, Jazz Rap, Jingle, Jpop, Jug Band, Juke, Jump Blues, Jungle, K-pop, Kabuki, Kawaii Metal, Kayokyoku, Klezmer, Koto, Latin, Latin Jazz, Latin Pop, Latin Rock, Lo-fi, Lounge, Lounge Singer, Love Song, Lullaby, Lyric Opera, Mambo, March, Mariachi, Martial Industrial, Mashup, Math Rock, Melancholy, Melismatic, Mellifluous, Melodic Death Metal, Melodic Metalcore, Metal, Metalcore, Military, Minimal, Minimal Techno, Minimalism, Mod, Modal Jazz, Modern Classical, Moombahton, Motown, Movie Soundtrack, Mumble Rap, Music Box, Musical Theatre, Musique Concrete, Muzak, Narodna, Narrative, Native American, Neoclassical, Neofolk, Neon Pop, Neurofunk, New Age, New Jack Swing, New Orleans Jazz, New Wave, New York Hardcore, No Wave, Noise, Noise Pop, Noise Rock, Nordic Folk, Nostalgic, Nu Disco, Nu Jazz, Nu Metal, Ode, Opera, Operatic Pop, Orchestral, Organum, Oriental Metal, Outlaw Country, Pagan Metal, Pagode, Parody, Partita, Party, Philadelphia Soul, Piano Blues, Piano Rock, Piedmont Blues, Pipe Band, Plena, Polka, Pop, Pop Punk, Pop Rap, Pop Rock, Post-Bop, Post-Disco, Post-Dubstep, Post-Grunge, Post-Hardcore, Post-Metal, Post-Punk, Post-Rock, Power Electronics, Power Metal, Power Pop, Progressive, Progressive House, Progressive Metal, Progressive Rock, Psybient, Psychedelic, Psychedelic Folk, Psychedelic Pop, Psychedelic Rock, Psychedelic Trance, Psychobilly, Punk, Punk Blues, Punk Jazz, Qawwali, Quebecois Traditional, Quiet Storm, Quintet, Ragga, Ragtime, Rai, Ranchera, Rap, Rap Metal, Rap Rock, Rave, Reggae, Reggaeton, Requiem, Rhapsody, Rhythm and Blues (R&B), Rock, Rock and Roll, Rock Opera, Rockabilly, Rocksteady, Romantic, Roots Reggae, Roots Rock, Rumba, Russian Folk, Salsa, Samba, Samba Rock, Satire, Scandinavian Metal, Schlager, Score, Screamo, Sea Shanties, Sensitive, Shoegaze, Singer-Songwriter, Ska, Ska Punk, Skate Punk, Slow Core, Smooth Jazz, Snap, Soca, Soft Rock, Soul, Soul Jazz, Soundtrack, Southern Gospel, Southern Rock, Space Rock, Spaghetti Western, Spanish Folk, Speed Metal, Spiritual, Spoken Word, Staccato, Stadium Rock, Stoner Rock, String Quartet, Sufi Music, Surf Rock, Swamp Pop, Swing, Symphonic, Symphonic Black Metal, Symphonic Metal, Symphonic Pop, Symphonic Rock, Symphony, Synth-pop, Synthwave, Taarab, Tango, Tech House, Techno, Tejano, Texas Blues, Thai Pop, Thrash Metal, Throat Singing, Timba, Traditional, Traditional Folk, Trance, Trap, Tribal, Trip Hop, Tropical House, Tropicalia, Trot, Troubadour, Truck Driving Country, Turbofolk, Turntablism, TV Themes, Twee Pop, Twelve-tone, Twist, UK Drill, UK Funky, UK Garage, Uplifting, Urban Contemporary, Urban Folk, Vallenato, Vaporwave, Vaudeville, Vegas, Video Game Music, Viennese Waltz, Viking Metal, Vintage, Visual Kei, Vocal, Vocal House, Vocal Jazz, Vocal Trance, Vocaloid, Volksmusik, Waltz, War Metal, West Coast Rap, Western, Western Swing, Witch House, World, World Beat, World Fusion, Worship, Xhosa Traditional, Xoomii (Overtone Singing), Yacht Rock, Ye-ye, Zamba, Zeuhl, Zouglou, Zouk, Zydeco

Tempo Tags:

Here is an organized list with BPM ranges, which are broadly accepted in classical and contemporary music. Keep in mind that these are general guidelines, and actual performance tempos can vary.

Lento to Largo (Very Slow):
- Grave: 20-40 BPM
- Largo: 40-60 BPM
- Larghetto: 60-66 BPM

Adagio (Slow):
- Lento: 45-60 BPM
- Adagissimo: Very slow
- Adagio: 66-76 BPM

Andante (Walking Pace):
- Largamente: Broadly
- Andante: 76-108 BPM
- Andantino: Slightly faster than Andante

Moderato (Moderate):
- Andante moderato: Between Andante and Moderato
- Moderato: 108-120 BPM
- Allegretto: 112-120 BPM
- Tempo comodo: At a comfortable pace

Allegro (Fast):
- Allegro moderato: 116-120 BPM
- Allegro: 120-168 BPM
- Allegro vivace: 132-140 BPM
- Vivace: 140-176 BPM
- Allegro assai: Very fast
- Molto allegro: Very fast
- Vivacissimo: Very lively and fast

Presto to Prestissimo (Very Fast):
- Allegrissimo or Allegro vivace: 172-176 BPM
- Presto: 168-200 BPM
- Prestissimo: 200+ BPM

Additional Terms Reflecting Change or Character:
- Accelerando: Gradually accelerating or speeding up
- Ritardando: Gradually slowing down
- Rallentando: Broadening, often implying a decrease in tempo
- Rubato: Flexible tempo for expressive purposes
- Mosso: Movement, livelier
- Con moto: With motion
- Tempo primo: Return to the first tempo
- Doppio movimento: Double the speed
- Sostenuto: Sustained, can imply a slower tempo
- Allargando: Broadening, usually slowing down
- Stringendo: Pressing on faster
- Tranquillo: Tranquilly, can imply a slower tempo
- Con brio: With vigor, implies a lively tempo
- Cantabile: In a singing style, the tempo can vary
- Scherzando: Playful or joking
- Tempo di marcia: March tempo, variable
- Tempo giusto: Strict, exact tempo
- Animato: Animated or lively

Style Keywords:

Ableton, Acid, Acoustic, Aerial, Aesthetic, Affluent, Affordable, Aggressive, Airy, Aleatory, Ambient, Ambulatory, Amp, Amplified, Analog, Analogous, Angular, Animated, Anodic, Anticipative, Apathy, Apocalyptic, Ardent, Arhythmic, Ascending, Aspirational, Assonant, Astonishing, Atmospheric, Attributive, Audacious, Audiophilic, Augmented, Austere, Authentic, Automated Articulation, Avant-garde, Awakening, Aware, Awash, Axial, Backbeat, Balancing, Balladic, Banging, Bark, Baroque, Barrage, Basal`,
  },
];

export async function applyCustomMigrations(): Promise<void> {
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_fts_idx
    ON terms
    USING gin(
      to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
    )
  `);

  await db.execute(sql`
    ALTER TABLE knowledge_docs
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true
  `);

  await db.execute(sql`
    ALTER TABLE knowledge_docs
    ADD COLUMN IF NOT EXISTS is_system boolean NOT NULL DEFAULT false
  `);

  for (const doc of SYSTEM_DOCS) {
    const existing = await db
      .select({ id: knowledgeDocs.id })
      .from(knowledgeDocs)
      .where(eq(knowledgeDocs.filename, doc.filename));

    if (existing.length === 0) {
      await db.insert(knowledgeDocs).values({
        title: doc.title,
        filename: doc.filename,
        content: doc.content,
        isActive: true,
        isSystem: true,
      });
    }
  }
}
