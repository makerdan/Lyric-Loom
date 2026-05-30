import { sql, eq, inArray, and, isNull } from "drizzle-orm";
import { db } from "./index";
import { knowledgeDocs } from "./schema";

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

In Simple Mode, Suno will take the user’s text input (descriptive prompt) and use it to create a song. The prompt will be interpreted by the AI language model to generate both lyrics and music together. Suno will return 2 songs, each one AI-generated using the user’s style description (based on the user’s descriptive input) and AI-generated lyrics (based on the user’s same descriptive input).

Custom Mode:

Custom Mode splits the text prompts into 2 text input boxes, a “Lyrics Generator” and a “Style of Music” prompt. Each has a user-selectable option to use a random generator.

The Lyrics Generator will create AI-generated, formatted lyrics, which can be edited or expanded by the user. The user may choose to add their ideas for lyrics into the input text box and hit the button “Generate Lyrics”. Or, the user can write their own lyrics or edit existing text before the actual song creation.

The Style of Music text input box isn’t just for music genre keywords, it also includes mood, sub-genres, descriptions, instruments, and vocal keywords. This is usually structured as a comma-separated list of keywords (with no ending period).

When the user is finished editing, they can select the ‘Create’ button to generate their 2 songs.

Suno uses a Large Language Model to convert the Style of Music text into music. Any word might be linked with a time period, a culture, specific song patterns, emotions, etc.

Remember, don’t be limited by pre-conceived ideas of conventional music genres. It’s generative AI, not a database of samples. Explore!

Selecting a style helps shape the musical elements that accompany your lyrics. It is NOT a guarantee; rather each keyword should have an equal chance at influencing the musical outcome.

Write Using Suno’s Lyrics Generator:

To get better results from the Lyrics Generator:
Add a Point of View–even inanimate objects and abstract ideas can be the focus.
Add a Conflict–songs can be a moment in time where the outcome is uncertain.
Add Details–AI is very good at expanding on ideas, not as good at inventing original ideas.

Ideas for after the lyrics are generated:
Edit by deleting—AI adds a lot of filler that rhymes but doesn’t contribute. Cut or change any phrase that isn’t about your song. There may be fewer words, but all words carry weight.
Play with meter and phrasing—try giving the lines different word-lengths. Try making the verse and chorus follow different patterns.
Add line-breaks and punctuation—used to insert short pauses and change the rhythm. Hyphenated words will run together.
Use ad-libs—phrases in parentheses will be sung by backup singers, which can alter the flow of the song.
There’s nothing wrong with using AI to generate song lyrics, but a human touch can always improve them.

Songs made entirely of short repeated phrases (even single words) are all ‘hook’. Suno will create ridiculously catchy melodies guaranteed to get stuck in your head!

Suno asks that only original lyrics are used, and will censor the names of recording artists and well-known song lyrics. If you want to emulate the musical style of certain recording artist(s), then you could separately have AI generate musical style keywords that embody their discography, or certain songs of theirs.
The chosen genre is important! You may need to describe the instrument within the Style Prompt if you want to manipulate it with keywords or tags.
For example:
A [Bass Drop] is a common feature of EDM-genre, but it makes no sense in an acoustic guitar solo.
A [Bluegrass Banjo Interlude] will be easier to conjure within a Country-genre song, but might not work at all within an Orchestral Symphony. Then again, it might work if a ‘banjo’ is added to the style prompt.

Using punctuation, capitalization, and spacing can also change the vocal output—though this is not 100% reliable.
For example:
!
.
—
()
…

Voice Keywords:

A singing voice is generated randomly for each song, but the voice can be influenced inside both the Style of Music input text box and the Lyrics Generator input text box.
For example:
HipHop may default to an urban male voice.
Country will often sing with a western accent.
Jazz may feature a soulful female vocal.
Pop vocals are often female.

The most reliable gender vocal keywords are:
[Male Vocals]
[Female Vocals]

Song Structure Keywords/Tags:

Song structure keywords/tags help to organize and delineate the different sections of a song. Here are some common structure tags that you can use:

Intro represents the beginning of the song, setting the tone and introducing the musical theme. Depending on the genre, this could generate whispered, spoken word, soft, or normal vocals.
For example:
[Intro]

The main body of the song are the verses. It tells the story or develops the theme.
For example:
[Verse]
[Verse 1], [Verse 2], etc.

Pre-chorus and bridge are for stray lyrics outside the main pattern. They build anticipation as the song transitions, and often don’t rhyme or appear to fit the meter. Pre-chorus is a lead-in to a chorus. A bridge can go anywhere.
For example:
[Pre-Chorus]
[Bridge]

The central, repeating section is the chorus, often the most memorable part of the song.
For example:
[Chorus]
[Final Chorus]

A section following the chorus that extends or echoes the chorus theme is the post-chorus.
For example:
[Post-Chorus]
A hook is a repetitive phrase or instrumental. A catchy part of the song, designed to grab the listener’s attention, usually found in the chorus. Try repeating a short line 2-4 times with or without the label.
For example:
[Catchy Hook]

A break is a few bars of the song where the lead instruments or singer go silent, and the accompanying instruments play. A break can sometimes be used strategically to interrupt the current pattern.
For example:
[Break]
[Percussion Break]

An interlude or instrumental is a useful keyword/tag to create an instrumental (without vocals) section within the lyrics.
For example:
[Melodic Interlude]
[Instrumental Interlude]
[Guitar Instrumental]
[Hard Rock Riffs]
[Fingerstyle Guitar Solo]
[Bass Drop]
[Build]
[Melodic Bass]
[Syncopated Bass]

An outro can help to prime the song to end, and may create a loop to fade out and wrap up the song.
For example:
[Outro]

Refrain refers to a recurring line or phrase, often at the end of verses. If used at the end of a song, it may lead the Suno AI to be more ‘creative’ when wrapping up.
For example:
[Refrain]

The phrase big finish may change the melody or tempo to create a climax.
For example:
[Big Finish]

A section where a particular instrument, like a guitar or keyboard, takes the lead with an improvisation or pre-written riff is a solo.
For example:
[Solo]

Breakdown is a section where the music drops in intensity, often featuring minimal instrumentation.
For example:
[Breakdown]

Ad-lib is a spontaneous vocal or instrumental addition, often adding emotion or energy.
For example:
[Ad-lib]

The grand ending of the song, often powerful and climactic, is the finale.
For example:
[Finale]

Style and Genre Keywords List:

Style words, genres, sub-genres, and song types can be combined to create interesting style prompts, but the list will NEVER be complete. This list is missing many world genres and regional sounds and instruments, not to mention all the undiscovered style words used in everyday language.

Dance
Festive
Groovy
Mid-Tempo
Syncopated
Tipsy
Atmospheric
Cold
Dark
Doom
Dramatic
Sinister
Adjunct
Art
Capriccio
Mellifluous
Nü
Nu
Progressive
Unusual
Anthemic
Emotional
Happy
Jubilant
Melancholy
Sad
Aggressive
Banger
Power
Stadium
Stomp
Broadway
Cabaret
Lounge
Operatic
Storytelling
Torch-Lounge
Theatrical
Troubadour
Vegas
Ethereal
Majestic
Mysterious
Ambient
Cinematic
Heat
Minimal
Slow
Sparse
German Schlager
Glam
Glitter
Groovy
Ambient
Bedroom
Chillwave
Ethereal
Intimate
Heat
Sadcore
Carnival
Distorted
Glitchy
Haunted
Hollow
Musicbox
Random
Arabian
Bangra
Calypso
Chalga
Egyptian
Hindustani
Hōgaku
Jewish Music
Klezmer
Matsuri
Middle East
Polka
Russian Navy Song
Suomipop
Tribal

Appalachian
Bluegrass
Country
Folk
Freak Folk
Western
Afro-Cuban
Dance Pop
Disco
Dubstep
Disco Funk
EDM
Electro
High-NRG
House
Trance
Downtempo
Ambient
Synthwave
Trap
Ambient
Cyberpunk
Drum’n’bass
Dubstep
Electronic
Hypnogogical
Phonk
Synthpop
Techno
Trap
Bebop
Gospel
Electro
Frutiger Aero
Jazz
Latin Jazz
RnB
Soul
Bossa Nova
Latin Jazz
Forró
Mambo
Salsa
Tango
Afrobeat
Dancehall
Dub
Reggae
Reggaeton
Black Metal
Deathcore
Death Metal
Heavy Metal
Heavy Metal Trap
Metalcore
Nu Metal
Power Metal
Pop
Dance Pop
Pop Rock
Kpop
Jpop
RnB
Synthpop
Classic Rock
Blues Rock
Emo
Glam Rock
Hardcore Punk
Indie
Industrial Rock
Punk
Rock
Skate Rock
Skatecore
Suomipop
Funk
Electro
HipHop
RnB
Phonk
Rap
Trap

Elevator
Jingle
Muzak
Adan
Adjan
Call to Prayer
Gregorian Chant
I Want Song
Hero Theme
Strut
March
Military
Villain Theme
Lullaby
Nursery Rhyme
Sing-along
Toddler
Adagio
Adjunct
Andante
Allegro
Capriccio
Instruments
Acoustic Guitar
Bass
Doublebass
Electricbass
Electric Guitar
Fingerstyle Guitar
Percussion
Chaotic
Distorted
Glitch
Noise
Random
Stuttering
glissando trombone
legato cello
Orchestral
spiccato violins
staccato viola
Symphonic
1960s
Barbershop
Big Band
Classic
Doo Wop
Girl Group
Mambo
Salooncore
Swing
Traditional
Suffix:
…core
…jam
…out
…wave
Americana
Barbershop
Christmas Carol
Traditional
A Cappella
Arabian Ornamental
Dispassionate
Emotional
Ethereal
Gregorian chant
Hindustani
Lounge Singer
Melismatic
Monotone
Narration
Resonant
Spoken Word
Sprechgesang
Sultry
Scream
Torchy
Vocaloid`,
  },
  {
    title: "MasterofSFL's SUNO Guide: Researched, Tested and Confirmed",
    filename: "masterof-sfl-suno-guide.txt",
    content: `MasterofSFL’s SUNO Guide: Researched, Tested and Confirmed
Lyrical Control: The "Coding" of SUNO Songs
The most crucial discovery in my extensive testing and tuning of SUNO (from v3.0 onwards) is that lyrical structure, including meters, feet, meterlines, rhymes, techniques, word choice, and spacing, is the primary method for controlling your song's output. It's akin to coding. While many users focus on creating "cool" lyrics, often without formal training in lyricism, this often leads to failed generations. This is because, without direct control over a human lyricist, the only way to guide SUNO (and its underlying GPT model) is by "hard coding" through the (Un)Stress patterns of words and their flow between lines. Mastering these stress patterns is key. At the end of this guide are a series of tables for your permanent reference.

How you structure your lines, what their stress patterns are, their relation and position to each other, their sonic connections and rhyming schema, all of this will affect your song more than your style or meta-tagging. I don’t say this lightly. Yes, you can get a song in the genre and style you want, but ultimately everything will bind to the lyrics (Unless you use Asynchronous Lyrics as a style, however that will take your singer out of the rhythm of the song). It’s that binding to the lyrics that creates the most hiccups, errors, glitches and various “weird” outputs that many people complain about.
The way you get around this is by controlling it, not fighting it. Aggressive songs want strong, building, galloping and masculine sounds that create tension, while passive and lighter songs want airy, smooth, walking and feminine sounds that create flow and calm. If you try to throw in five SPONDEE in a row, with a hard masculine rhyme in your cute R&B ballad, you’re going to get a Rap verse, or something spat out; Conversely, if you have five PRRYICHS in a row, with a soft feminine rhyme, for your Thrash Metal power anthem, you’re going to get something more Emo, god forbid

Controlling this tendency means most of your song generation actually starts with you. Are you just writing lyrics, for the sake of it cause you just want something over some sick beats? That’s fine, but you should be making your instrumental first (I provide a unique method down below), then using it as a base to generate lyrics over. However, if you are making lyrics because you want to tell a story with your song, express an idea or just have the song emphasize the lyrics, then you’ll need to learn about and utilize lyrical structure techniques to control the song precisely and not play the SUNO Roulette until you’re out of credits.
I promise you, if you read this guide in full, and apply it to your songs, you will find your sought after sound faster, cheaper and with far more consistency. The only thing I cannot promise you is exactly how to build your lyrics for each genre, that’s something beyond my research and testing at this point. However, what I have found is this: You can use the techniques I’ve discovered and developed, and save yourself a lot of pain, or you can disregard them and I wish you the best of luck.

Getting Started: Basic Tools.
Before I overload you with a series of technical jargon and bullet points, let me first direct you to pull up the following resource:
Perplexity
Gemini
The Suno Sumo (An Old GPT I made for all of this, but it helps)
Metronomer, Classic

There is a lot of information within this document, much of it I won’t explain in explicit detail, because it’s already 27 pages. This guide is meant to be read, but also uploaded to AIs for reference.

I don’t expect you, or anyone not classically trained for that matter, to know what a Spondee Hexameter with an internal rhyme, that ends on a masculine slant. Perplexity will help you quickly get these resources, and with this guide download you can upload it to help further research. Gemini I find is the fastest of the LLMs and gives reasonable results with Flash 2.5, if used as I have instructed within this guide. The Suno Sumo is an intensely crafted GPT that helped me build most of my songs’ lyrics, it’s outdated to a good degree now, but it’s built to help you start from the basics and get into the advanced ways of lyric creation, so it’s very good for brainstorming and getting a song’s concept up and running, while layering more advanced techniques. Finally, Metronomer will provide you simple BPM mp3s at the sime signatures you want, which will help properly pace your songs.

Beyond Basic Rhymes: Elevating Your Lyrical Game
Moving beyond simple AABB, ABAB, or ABAX rhyme schemes is essential. Incorporating diverse schemas like AABC, ABCA, ABCDBA, ABCABC, or ABCCBA (and many others) significantly enhances SUNO's generations. Furthermore, understanding and applying internal rhymes, masculine and feminine rhymes, assonance, and alliteration, and using different schemas for various sections, will yield superior results.
This approach not only prevents your songs from sounding generic but also signals to GPT (and thus SUNO) that there's unique lyrical depth. This guides its token prediction down more interesting and colorful paths, which, in conjunction with METATAGs, often leads to the exact musical direction you're aiming for.
Genre, Tempo, and the "By 2s" Method
While the consistent method of lyrical control remains, genre, genre focus, and subgenre blends play a massive role. I can offer two key areas of guidance here:
Standard Lyrical Elements: Songs are typically built on standard meterlines, rhyming schemas, and techniques that influence their feel and flow. These tried-and-true methods generally work well with some tweaking.
Genre Blending for Vocal Aggression: If your lyrics lean towards genres like Techno, Ballad, or R&B but you desire a more aggressive vocal delivery without sacrificing much of your original lines, incorporating subgenres like Thrash or Nu-Metal can be highly effective. By subtly modifying your lyrics to match the pacing of these aggressive genres, GPT (and SUNO) will pick up on these cues, shifting its prediction towards those desired vocal characteristics.
For English/Western music, a good rule of thumb across all genres is the "By 2s" method: most elements come in pairs, except for occasional one-off statements. This means aiming for:
6-8 line Verses
2-line Pre-Chorus
4-6 line Chorus
8-12 line Bridges
This structure creates the familiar "Question and Answer" flow common in Western music. If you choose to use odd-line sections, be aware that their structure and order will dramatically impact the song's outcome—it'll either be a "banger" or fall flat. Even minor changes in foot, meter, rhyme, or punctuation can cause SUNO to either flow perfectly or exhibit glitches.
Lyric Creation with GPTs: Brainstorming, Not Generating
Most of us aren't professional lyricists, making it challenging to translate raw thoughts and feelings into a complete song. While turning to GPTs might seem like the obvious solution, the way you use them is crucial. Relying on GPTs to generate full songs upfront presents two significant drawbacks:
Limited Creative Control: You have almost no creative input over the song's lyrics.
Generic Word Choice: LLMs tend to be generic due to how token prediction works.
While custom GPTs/GEMs (like my own The Suno Sumo) have shown mixed results, my conclusion after extensive LLM usage is to use them as brainstorming tools, not as primary generation tools.
Instead of directly asking for lyrics, develop your song's idea, mood, themes, concepts, and desired genres in your own words. Flesh out these elements thoroughly. Only then should you approach GPTs to brainstorm. I've found three methods consistently produce quality lyrics, both in structure and word choice:
1. The Friendly Method
Present your GPT with your complete idea and intended song structure (including sections, meters, feet, and meterlines). Use a prompt similar to:
"Write me lyrics for this song, under this format. Do not write like a goddamn 6th grader just trying to pass his English poetry class. Write like a professional, college graduate, with an embedded dictionary and thesaurus, attempting to write something unique and quality."
This will likely yield decent lyrics, though longer lyrics may be less consistent. The persistent challenge is that all LLMs tend to revert to AABB or ABAB rhyming schemas. This means you'll almost always need to either force line-by-line changes or manually edit them (which isn't a bad thing).
2. The Brute Force Method
This method involves prompting the LLM directly, line-by-line, with specific instructions and constraints, essentially forcing it to use its full capabilities for each individual line. While the Friendly Method is more collaborative, the Brute Force Method is highly directive.
Example Prompt:
"I am writing a song, which has a harsh, gritty and raw feeling, filled with anxiety and desperation, told from a third-party perspective, about a man who is doing everything he can to survive the insane and deadly conditions of the Mojave Desert. I have decided that the Intro will be just an intro, that is slow, but picks up into an Allegro tempo. I want you to write the first single line Hook, that is an Anapestic Hexameter, that starts with a Consonant and has a masculine internal rhyme. Do not write like a goddamn 6th grader just trying to pass his English poetry class. Write like a professional, college graduate, with an embedded dictionary and thesaurus, attempting to write something unique and quality."
Example Outputs:
"Crushed under sunlight, he scrapes at the shape of escape with a gasp." - The Suno Sumo
"Through the sand, he would stumble with unending dread on his desperate bed." - Gemini, Flash 2.5
You then continue this process for each subsequent line. This method yields superior results as your skill improves, but it's best for users who want to dedicate significant time to crafting a truly exceptional song. Further refinement can be done using tools like StressFinder.
3. The Section Method (Preferred)
This method blends the previous two. You generate larger lyrical chunks (like the Friendly Method) but force the LLM to focus intensely on each specific section (like the Brute Force Method). This requires a prior understanding of your desired song structure, including Meters, Feet, Meterlines, and Rhymes.
The process involves building out each section with desired lengths and stress patterns, intentionally staggering lines (e.g., Anapestic Trimeter over Trochaic Quatrameter). You then provide this structured outline along with the section's purpose, meaning, or message.
This approach adds depth in terms of vocal textures and tempos, forcing the LLM to break its typical prediction patterns. This, in turn, improves word choice and helps avoid repetitive AABB or ABAB rhyming.
Example Output (Note the staggered meter, varied rhyming and rhythmic timing):
"The chains had been broken, a riot, a mess,
Dust swirled, HOT, DRY, stinging.
A wild, desperate gamble, a chance to transgress,
Sun beat, FIERCE, HIGH, burning.
His breath came in ragged and rasping gasps,
Hope flickered, FAINT, BRIEF, then: GONE. NIGHT."
My Own Testing: Unlocking Deeper Control
Extensive personal testing has revealed critical patterns in how SUNO interprets and generates music based on lyrical and prompting cues. I've compiled a dedicated playlist on my SUNO page, "Resource (Examples and Learning)," which provides concrete examples of these practices in action.
1. The Nuances of Style Prompts
SUNO's interpretation of genre and style is more sophisticated than simple tag inclusion, though you should use tags, you should also incorporate these into your style prompts:
Percentage Weightings: Style prompts respond effectively to percentage weightings, allowing for nuanced genre blending. For example, Thrash Metal (80%), EDM (20%) will yield a dominant thrash sound with discernible EDM elements. My "Rampancy" song and album serve as prime examples of this principle.
Mixed Tagging and Narrative Description: Combining specific tags with narrative descriptions provides more precise guidance. Instead of just Thrash Metal (80%), EDM (20%), consider: 80s Era Thrash Metal (80%), Influenced by 90s Era EDM (20%), EDM vibes are layered behind Thrash Metal Sound. This allows for directional instruction, like specifying instrumentation: Guitars, Lead Guitar Syncopated Riffs, Rhythm Guitar Chord Strums.
Recognition of Actual Instrument Kits: SUNO appears to recognize and respond to references to specific instrument kits. For example: Referencing Lars Ulrich's drums in And Justice For All, Tama Granstar drum kit, repeatedly helped me get that ‘clicky’ kick drum sound from the album.
2. The Power of Layered METATAGs
The strategic layering, order, placement, and detailed description of METATAGs are paramount to controlling SUNO's output. This is evident in many of my recent songs, which are complete rebuilds of older tracks (e.g., "Absent a Leviathan," "Ode: Funky Can'o Rehab," and "Inertia's Grip").
Structure Tags are Essential: These tags are fundamental for defining song sections and ensuring proper transitions:
[Start]
[Intro]
[Verse 1], [Verse 2], etc.
[Pre-Section], [Pre-Chorus]
[Chorus]
[Instrumental]
[Bridge]
[Solo]
[Outro]
Transitional Tags for Flow: These tags maintain smooth song flow:
[Post-Section (Verse/Chorus/Bridge/Ect)]
[Instrumental]
[Interlude]
[Type Break]
[Drop]
Descriptive Context for Structure and Transitions: Adding descriptors to structure and transitional tags provides crucial context, emotional feel, and consistency:
[Verse] versus [Verse: Spoken Word, Guitar Focus, Rhythmic]
Consistent Focus Tags: These tags are generally reliable for directing specific elements:
[Instrument: Type]
[Vocals: Type]
[Genre: Type]
[Mood: Feeling]
Instructional Tags: Hit or Miss and Highly Specific:
Tempo:
[Tempo: BPM] is largely ineffective.
[Tempo: Fast] has an impact but lacks specific context.
[Tempo: Vivace] works consistently and effectively, likely because GPT LLMs recognize established Italian tempo markings.
Pause and Silence:
[Pause/Silence Xs] is somewhat effective for controlling stops or quiet periods.
Precision in Directing Transitions, Vocals, and Instrumentation:
Musical References: Use actual chord progressions and music references for precise instruction: [Chord Progression: I-IV-V (C7, F7, G7)]. Works, likely because music resources are within GPT’s training data.
Vocal Ranges and Italian Terms: For singers, use specific ranges and Italian vocal terms: [Vocals/Vocalist: Male, Baritone, ranges A7 - G7, raspy].
Intentional Transitions: Generic instructions like [Transition to a complex solo with heavy drums] are often ineffective. Instead, build transitions into the structure with layered tags:
Combine [Verse/Chorus/Bridge], [Post-Verse/Chorus/Bridge] with [Break/Drop/Build] then [Interlude/Instrumental/Solo/Vocal Only]. This approach consistently yields desired results, likely because GPT recognizes these non-standard song elements and shifts its token prediction accordingly.
Crucially, when using these breaks, you must transition back to the main song. Use tags like [Break/Instrumental/Ect begins to end], [Break, Instrumental/Ect ends], [Band Syncs], [Return to Main Riff/Song/Loop/Ect]. Failure to do so will likely prevent SUNO from effectively returning to the original song form, as GPT won't signal a familiar return point.
METATAG Dependency on Style Prompt: Some METATAGs will not function unless their underlying concept is first established in the initial Style Prompt. For example, to get consistent call and response vocals using lyrics like "Whatever this is // Whatever that was" or "Whatever this is (Whatever that was)", you must both include Call and Response Vocals in your Style Prompt and layer in [Call and Response] or add :Call and Response to the structure tag. Otherwise, you will likely get inconsistent results.
3. Layering METATAGs: Strategic Placement
While layering METATAGs can be finicky, specific patterns yield more consistent results:
Structure Tags as Navigators: [Structure tags] clearly tell GPT/SUNO where proper transitions and song updates should occur.
Focus and Instructional Tags' Relationship to Structures: [Focus Tags] and [Instructional Tags] have their own distinct relationships with [Structures], not necessarily sharing the same weighting.
Sandwiching Focus Tags: [Focus Tags] appear to be better recognized when "sandwiching" [Structures]. Placing them around the structure, e.g., [Tempo], [Mood], [Instrument], [Structure], [Vocals], likely leads GPT to process a richer set of contextual information surrounding the structure, influencing SUNO's token prediction in real-time.
Instructional Tag Placement: [Instructional Tags] are most effective when placed at the very beginning or very end of a section. Placing them in the middle of a section often results in them being ignored.
The sole exception seems to be [Vocal] tags. These can oddly be effective when interweaved within a line, or directly after and under the line just below a lyric, right before the next lyric.
Examples:
"Trapped in a nightmare, I can't seem to win [Sound: Echos]" (From "Inertia's Grip")
"But still, I cling to the darkness, [Vocalist: Glitching] "unwilling to make myself whole"" (From "Inertia's Grip")
[Chorus- Melodic Female Vocals, Gritty Male Choir] [Female Choir] Cold claws claim the quiet quell, [Male Vocals] Deep dread drives the desperate dell, [Female Choir] Lone leaps leave lingering lulls, [Male Vocals] Faint flickers feed the fearing full. (From "Absent a Leviathan") (In this example, specific lines were consistently sung by a male or female choir as specified by the tags).
4. Punctuation, Capitalization, Spacing, and Sentence Structure
All forms of punctuation, capitalization, spacing, and sentence structure within the lyrical portions of a song significantly influence SUNO's interpretation and generation. The following punctuation marks hold sway:
Periods (.): Subtle pause; affects beat/emphasis.
Commas (,): Subtle pause; affects beat/emphasis; helps clarify phrasing.
Exclamation Points (!): Elongates words; adds vocal intensity. Varies by AI version; can lead to "hallucinations" in V4.
Question Marks (?): Subtle pause; adds curious/interrogative vocal tone.
Hyphenated Words (d-a-s-h-e-s): Sung continuously as one flow.
Parentheses (): Ad-libs, call-and-responses, background harmonies. Also aids in helping smooth out vocal tempos and maintaining flow.
En dash (– – Hold Alt and type 0150): Creates pauses and breaks, when wrapped around vocal text.
Em Dash (— – Hold Alt and type 0151): Creates longer pauses and breaks when wrapped around vocal text.
Extra Line: Creates additional pause and consideration, typically allows for instrumental fills, for the singer to ‘catch his breath’ or otherwise reset vocally for the next line. It’s the difference between someone yapping on without pause and someone having a normal conversation. Of all of the above, this has the most impact.
Putting It All Together: A Systematic Approach to Song Creation
Having absorbed the nuances of lyrical structure, METATAGs, and advanced features, it's time to synthesize this knowledge into a practical workflow. This systematic approach will dramatically reduce trial-and-error, saving you time, credits, and frustration.
The Basic Song Template
Here's a foundational outline you can adapt for virtually any song, incorporating the structural and instrumental tags we've discussed:
[Start][Silence 5s][Tempo: Andante][Instrument: Drum, Slow beat][Build up]
[Intro][Instrument: Guitar, Chord Progression: E5 - C5 - G5 - D5][Instrumental]...[Pause 3s]...[Drop]...[Instrument: Guitar, Riff][Verse 1][Verse 2][Pre-Chorus][Chorus][Instrumental Break][Post-Chorus][Follow Up, Quickly into Verse][Verse 1][Bridge][Post-Bridge][Solo][Pre-Chorus][Chorus][Instrumental Interlude][Outro][End]
Case Study: "Mojave Bars (SUNO Tutorial)" – Iteration for Perfection
To illustrate the power of this methodical approach, I developed the song "Mojave Bars (SUNO Tutorial)," providing three distinct versions, each a minor iteration tweak. This demonstrates how a structured process can save significant time, frustration, and credits.
Here is the fully detailed template for "Mojave Bars (SUNO Tutorial)", incorporating specific meterlines and detailed tags:

[Start][Silence 5s][Tempo: Andante][Instrument: Drum, Slow beat][Build up, Drums building intensity][Intro][Instrument: Guitar, Chord Progression: E5 - C5 - G5 - D5][Instrumental][Intro Line][Pause 3s][Drop, Heavy Drums, Distorted Guitar Riff][Instrument: Guitar, Riff][Verse 1] Anapestic Trimeter Trochaic Quatrameter Anapestic Trimeter Trochaic Quatrameter Anapestic Trimeter Trochaic Quatrameter + SPONDEE Monometer[Verse 2] Amphibrach Trimeter Spondee Dimeter Amphibrach Trimeter Spondee Dimeter Amphibrach Trimeter Spondee Dimeter, Pyrrhic Monometer[Pre-Chorus, Aggressive Vocals] Trochaic Trimeter[Chorus, Powerful Vocals, Harmonized in parts][Tempo: Allegro] Iambic Pentameter (Line 1 of 6) Iambic Pentameter (Line 2 of 6) Iambic Pentameter (Line 3 of 6) Iambic Pentameter (Line 4 of 6) Iambic Pentameter (Line 5 of 6) Iambic Pentameter (Line 6 of 6)[Instrumental Break, Guitar Solo lead-in][Post-Chorus] Pyrrhic Trimeter (Repeating Line 1) Pyrrhic Trimeter (Repeating Line 2) Pyrrhic Trimeter (Repeating Line 3)[Follow Up, Quickly into Verse][Verse 1] Anapestic Trimeter Trochaic Quatrameter Anapestic Trimeter Trochaic Quatrameter Anapestic Trimeter Trochaic Quatrameter + SPONDEE Monometer[Bridge, Reflective Vocals, Building Intensity][Tempo: Moderato] Dactylic Trimeter + SPONDEE Monometer (Line 1 of 3) Dactylic Trimeter + SPONDEE Monometer (Line 2 of 3) Dactylic Trimeter + SPONDEE Monometer (Line 3 of 3) Iambic Pentameter SPONDEE Dimeter Anapestic Trimeter + Spondee Monometer[Post-Bridge, Echoing Vocals] Pyrrhic Trimeter (Repeating Line 1) Pyrrhic Trimeter (Repeating Line 2) Pyrrhic Trimeter (Repeating Line 3)[Solo, Lead Guitar][Tempo: Vivace][Pre-Chorus, Aggressive Vocals] Trochaic Trimeter[Chorus, Powerful Vocals, Harmonized in parts][Tempo: Allegro] Iambic Pentameter (Line 1 of 6) Iambic Pentameter (Line 2 of 6) Iambic Pentameter (Line 3 of 6) Iambic Pentameter (Line 4 of 6) Iambic Pentameter (Line 5 of 6) Iambic Pentameter (Line 6 of 6)[Instrumental Interlude, Atmospheric Guitars][Outro, Spoken Word, Fading out][End]
The Iteration Process and Its Benefits:
Initial Setup & Version 1 (Trial & Error):
I started with a sound I thought might fit lyrics generated from the middle of this guide.
Audio Input: Uploaded a 130 BPM 6/8 metronome beat.
Sliders: Used a 50/50/25 setting (Weirdness / Style / Other - assuming these are the sliders you refer to).
Results (v1, 1 and 2 130 BPM): The initial outputs were "okay," but had noticeable issues.
Version 2 (Refinement & Adjustment):
Genre Adjustment: Removed Black Metal and Death Metal from the style prompt.
Vocal/Lyrical Toning: Toned down some of the lyrical aggression and adjusted the singer's characteristics.
Sliders (Genre Rebuilder): Increased the sliders to 60 / 90 / 30.
Results (v2, 1 and 2): "Better" but still experienced glitches and maintained a "too punk" feel, not aligning with what I wanted it to sound like.
Version 3 (Strategic Overhaul & Success):
Audio Input Change: Replaced the 130 BPM 6/8 metronome with a 115 BPM 6/8 metronome.
Genre Refinement: Removed punk entirely and replaced it with Rock.
Sliders (The Rebirth - Radical Transformation): Adjusted sliders to near 80 / 85 / 15.
Lyrical Structure Adjustment: Made crucial structural changes to the lyrics themselves, specifically where the AI struggled with enunciation, interpretation, or seemed forced. I smoothed out meterlines to improve flow.
Results (v3, 1 and 2): The resulting tracks were clearly superior to v1 and v2, and sound better than most publicly available SUNO creations.
Cost: The entire iterative process for these three versions cost only 30 credits total.
The Path to Perfection and Future Savings:
From this successful Version 3, the next logical step would be to:
Clip a Persona: Extract the strongest, most representative sections from Version 3 to create a custom Persona. This would cost approximately 40 additional credits.
Further Refinement: With a functional Persona, achieving a superior, finished version of the song would likely only require 2-3 more generations, bringing the total cost for a polished song to around 100 credits.
The Long-Term Value:
The true power of this method lies in its long-term cost-effectiveness. Once you have a high-quality, working Persona:
For any future songs in a similar vein, you simply need to change the Metronome audio input (if desired), make minor adjustments to the style prompt, and leverage your established Persona as a strong control mechanism.
Future generations for these new songs would likely only cost 30-50 credits to achieve the desired result, potentially saving you 40-100 credits per song in the future.
This systematic, iterative process, driven by an understanding of lyrical mechanics and SUNO's interpretative patterns, is the most efficient and reliable path to realizing your musical vision.

Last Words

This is by no means an “Ultimate Guide”, as LLMS and AI’s are barely understood, even by those who work with them daily and claim to understand them. The fact is, as of right now, AIs like GPT and SUNO are more like animals you’re trying to tame and get to follow your instructions 80% of the time, than they are machines that just follow and execute.

However, I will say this is probably the most extensive guide on the subject you’ll find, as of today, that isn’t branded as some expert resource behind a paywall. Through all my research, testing, iteration, retrying, ect, ect, as I said at the forefront of this guide: Lyrical Structure and Composition matters the most. If song generation is akin to telling a taxi driver where you want to go, [METATAGs] are more like the on and off ramp signs, your style prompts are the vehicle he’s going to drive, but the Lyrical Structure and Composition are the road he drives it on.

And credit is where credit is due:Jack Righteous’ testing for sandwiching [METATAGs] confirmed a lot of what I had already discovered, and his testing of the Sliders is invaluable.
I also have to give the user from this server, ManiioK, credit for alerting me to the Chord Progression/Music terminology ques, as this does help you get a lot of certain notes locked in, even if it isn’t fully and wholly accurate at all times.

Resources

Here's the musical tempo markings presented in a table format: Make sure you use the Tempo Markings, as these are what are most consistently recognized by GPT and SUNO.
Category
Tempo Marking
BPM Range
Description
I. Very Slow
Grave
20-40 BPM
Very slow 1

Largo
40-60 BPM
Broadly, slowly 2

Larghetto
60-66 BPM
Rather broadly, slowly 3
II. Slow
Lento
45-60 BPM
Slowly 4

Adagissimo
Very slow
Very slow 5

Adagio
66-76 BPM
Slowly, at ease 6
III. Walking Pace
Largamente
-
Broadly 7

Andante
76-108 BPM
At a walking pace 8

Andantino
-
Slightly faster than Andante (but sometimes interpreted as slightly slower than Andante) 9
IV. Moderate
Andante moderato
-
Between Andante and Moderato 10

Moderato
108-120 BPM
Moderately 11

Allegretto
112-120 BPM
Moderately fast 12

Tempo comodo
-
At a comfortable pace 13
V. Fast
Allegro moderato
116-120 BPM
Moderately fast 14

Allegro
120-168 BPM
Fast, quickly, bright 15

Allegro vivace
132-140 BPM
Fast and lively 16

Vivace
140-176 BPM
Lively and fast 17

Allegro assai
-
Very fast 18

Molto allegro
-
Very fast 19

Vivacissimo
-
Very lively and fast 20
VI. Very Fast
Allegrissimo or Allegro vivace
172-176 BPM
Very fast 21

Presto
168-200 BPM
Very fast 22

Prestissimo
200+ BPM
As fast as possible 23
VII. Additional Terms (Tempo Adjustments & Character)
Accelerando
-
Gradually accelerating or speeding up 24

Ritardando
-
Gradually slowing down 25

Rallentando
-
Broadening, often implying a decrease in tempo 26

Rubato
-
Flexible tempo for expressive purposes 27

Stringendo
-
Pressing on faster 28

Allargando
-
Broadening, usually slowing down 29

Mosso
-
Movement, more lively 30

Con moto
-
With motion 31

Doppio movimento
-
Double the speed 32

Animato
-
Animated or lively 33

Con brio
-
With vigor, implies a lively tempo 34

Tempo primo
-
Return to the first tempo 35

Sostenuto
-
Sustained, can imply a slower tempo 36

Tranquillo
-
Tranquilly, can imply a slower tempo 37

Cantabile
-
In a singing style, the tempo can vary 38

Scherzando
-
Playful or joking 39

Tempo di marcia
-
March tempo, variable 40

Tempo giusto
-
Strict, exact tempo 41

Meters & Feet: The Pulse of Your Words
Meter: The basic rhythmic structure of a line, defined by syllable count and stress patterns. English primarily uses qualitative meter (accentual verse), where rhythm is based on stressed/unstressed syllables.
Poetic Feet: The fundamental rhythmic units (groupings of 2-3 syllables).
Foot Name
Stress Pattern
Description
Example Word/Phrase
Typical Effect/Purpose
Iamb
unstressed-stressed (uS)
Most common, natural speech
de-fine
Natural, conversational; gravity/grandeur
Trochee
stressed-unstressed (Su)
Opposite of iamb
Po-et
Lighter, buoyant; can be dark/melancholic
Spondee
stressed-stressed (SS)
Two stressed syllables
No! Don't!
Strong, emphatic, urgent; slows line
Dactyl
stressed-unstressed-unstressed (Suu)
Stressed + two unstressed
tel-e-scope
Energetic, militaristic; formal/grandiose
Anapest
unstressed-unstressed-stressed (uuS)
Two unstressed + one stressed
in the heat
Fast, galloping; adds energy/movement
Pyrrhic
unstressed-unstressed (uu)
Two unstressed
on-to
Subtle rhythmic variation
Amphibrach
unstressed-stressed-unstressed (uSu)
Balanced
what-ev-er
Flowing, balanced rhythm
Amphimacer
stressed-unstressed-stressed (SuS)
Strong, driving
twen-ty-nine
Strong, driving rhythm

Meterlines: Describe the number of feet per line.
Meter Name
Number of Feet
Example Line
Monometer
One
Thus I. / Pass by,
Dimeter
Two
Workers earn it. / Spendthrifts burn it.
Trimeter
Three
As I came to the edge of the woods.
Tetrameter
Four
The grave's a fine and quiet place,
Pentameter
Five
Shall I compare thee to a summer's day?
Hexameter
Six
This is the forest primeval. The murmuring pines and the hemlocks.
Heptameter
Seven
'Tis but as ivy-leaves around the ruin'd turret wreathe,
Octameter
Eight
Deep into the darkness peering, long I stood there wond'ring, fearing.

Line Length
Typical Syllable/Word Count
Effect on Feel/Pace
Common Uses/Examples
Structural Implications
Short
1–4 syllables / 2–3 words
Urgent, intense, fragmented, focused
Hip-hop, spoken word, staccato pop/rock lines
Slows pacing, emphasizes key words/ideas
Medium
8–10 syllables / 4–5 words
Balanced, conversational, predictable
Standard pop/folk verses, classic poetry, jazz standards
Supports natural phrasing and melodic symmetry
Long
12+ syllables / 6+ words
Flowing, expansive, immersive, narrative
Ballads, folk storytelling, free verse, progressive rock
Speeds up pacing, allows for detailed storytelling
Mixed/Varied
Combination of short/medium/long
Dynamic, unpredictable, emotionally varied
Jazz, experimental poetry, modern indie/alternative songs
Creates surprise, highlights shifts in emotion

Rhyme Scheme
Pattern
Sound/Feel
Usage
Effect on Song/Poem
Spenserian Stanza
ABABBCBCC
Interwoven, rolling, with a strong closing line
Used in epic poetry (e.g., Spenser’s The Faerie Queene)
Builds momentum with interlocking rhymes, the final alexandrine line gives weight and closure to each stanza5.
Terza Rima
ABA BCB CDC DED ...
Flowing, chain-like, propulsive
Italian poetry, Dante’s Divine Comedy, English adaptations
Creates a sense of forward motion and unity, challenging for songwriters but can add sophistication25.
Villanelle
ABA ABA ABA ABA ABA ABAA
Circular, hypnotic, with repeated refrains
Fixed-form poetry, e.g. Dylan Thomas’s “Do not go gentle into that good night”
Repetition and refrain create a haunting, obsessive mood, suitable for themes of memory or struggle256.
Ballade
ABABBCBC (x3), BCBC
Formal, stately, with a recurring refrain
Medieval French poetry, formal lyric poetry
The refrain and complex rhyme add grandeur and a sense of inevitability, useful for storytelling or moralizing256.
Rhyme Royal
ABABBCC
Elegant, stately, with a closing couplet
Geoffrey Chaucer’s poetry, narrative and reflective works
The closing couplet provides resolution, while the interwoven rhymes build tension and release5.
Ottava Rima
ABABABCC
Flowing, narrative, with a strong final couplet
Epic and narrative poetry (e.g., Byron’s Don Juan)
The couplet at the end gives punch and closure, while the alternating rhymes keep the stanza lively5.
Onegin Stanza
aBaBccDDeFFeGG
Alternating masculine/feminine rhymes, intricate and musical
Alexander Pushkin’s Eugene Onegin
Alternation of rhyme types adds musicality and variety, challenging but rewarding for advanced lyricists5.
Chant Royal
ababccddedE (x5), ddedE
Highly formal, complex, with repeated refrain
Rare, used for grand or philosophical subjects
The repeated refrain and complex structure create a ceremonial, almost liturgical effect5.
Sestina
No rhyme; lexical repetition
Repetitive, spiraling, intricate
Elizabeth Bishop’s “Sestina,” advanced poetic forms
Instead of rhyme, word repetition at line ends creates a mesmerizing, echoing quality, adaptable for lyrics5.
Décima
ABBAACCDDC
Dense, tightly woven, with internal echoes
Spanish poetry, improvisational verse
The intricate pattern demands skill, producing a rich, layered sound

Rhymes: Sonic Connections
Rhyme: Repetition of identical or similar sounds, typically at the end of words. Crucial for organizing flow, emphasizing ideas, structure, memorability, and "singability."
Types of Rhymes:
Rhyme Type
Definition
Example
Typical Effect/Purpose
Perfect (True)
Stressed syllables & all subsequent sounds identical, initial consonant differs.
compare / despair
Strong statements, certainty, resolution.
Slant (Half/Near)
Similar but not identical sounds (vowel/consonant match only).
wake / wait, keep / sweet
Subtlety, depth, creative freedom; natural tone; uncertainty, longing, tension.
Eye (Sight)
Spelled similarly, but pronounced differently.
move / love
Visual unity; tension between sight/sound.
Internal
Rhyming words within the same line, or mid-line to end-line.
...midnight dreary, ...weak and weary
Subtle musicality, rhythmic flow, maintains momentum.
End
Rhyming words at the end of lines. Most common.
red / blue, sweet / you
Strong completion, clear rhyme scheme, rhythmic impact.
Masculine
Stress on the last syllable of rhyming words (often single-syllable).
see / be
Direct, strong, emphasis, finality.
Feminine (Double)
Stress on the penultimate (second-to-last) syllable, followed by unstressed.
climb-ing / tim-ing
Rhythmic complexity, playful/nuanced feel, alters tone.
Semirhyme
One word rhymes with another but has an extra unstressed syllable.
time / climbing
Softens masculine rhyme, trailing feel.
Pararhyme
All consonants same, vowels differ.
leaves / loves
Dissonance, unease, subtle connections.
Additive
Rhyming vowel sounds with added extra letters/consonants to end of second word.
year / feared
Weaker, softer, creative freedom, suggests incompleteness.
Subtractive
Rhyming vowel sounds with removed consonant sounds.
plane / rain
Instability, change.
Sound Devices: Auditory Experience
Repetition of sounds for musicality, rhythm, mood.
Device Name
Definition
Example
Mood/Effect Contribution
Alliteration
Repetition of initial consonant sounds.
Peter Piper picked. Sweet spring.
Musicality, rhythm, emphasis, memorability; specific moods.
Assonance
Repetition of vowel sounds (close together).
bake a cake, roof / tooth
Internal rhyme, flow, evokes emotions, builds tension.
Consonance
Repetition of consonant sounds (end of stressed syllables).
pitter-patter, best / least
Rhythm, mood, links words; tension, instability.
Onomatopoeia
Words imitate natural sounds.
boom, ding, bark
Brings text to life, engages senses, immersive.
Here's the information about repetition, structured into a table:
Type of Repetition
Definition
Effect
Overall Effect
C. Repetition
Deliberate reuse of words, phrases, or structures.
Emphasis & Engagement
Psychological anchor for memory and emotional/thematic engagement
Anaphora
Repetition at the beginning of successive lines or clauses.
Strong emphasis, builds momentum, persuasive, emotionally impactful.

Epistrophe
Repetition at the end of successive lines or clauses.
Emphasis, conclusion, finality.

Refrains & Hooks

Refrain
Line(s) repeating throughout song, often at the end of a verse.
Increases memorability, highlights main theme, cohesion, familiarity, builds emotional intensity.

Hook
Catchiest, most memorable part (typically the chorus).
Increases memorability, highlights main theme, cohesion, familiarity, builds emotional intensity.`,
  },
  {
    title: "Guide to Mastering Advanced Suno Features",
    filename: "guide-mastering-advanced-suno.txt",
    content: `Hello Suno Team and the community,

As a passionate user and after numerous tests and creations on your platform, I would like to share a detailed guide that I believe could significantly help in mastering the advanced features of Suno AI, especially for Premium subscription holders and with the capabilities of version v4.5 and later. This feedback and synthesis aim to be constructive and to contribute to the evolution and understanding of this already impressive tool.

The objective is to enable a thorough mastery of Suno AI to produce personalized, high-quality musical works.

----------------------------------------------------------------------
--- Introduction: Unleash Your Musical Creativity with Suno AI ---
----------------------------------------------------------------------
(Premium Features and v4.5+)

--- A. Presentation of Suno AI for the Advanced User ---

Suno AI has quickly established itself as a revolutionary artificial intelligence platform, enabling the creation of original musical compositions from simple textual descriptions, or "prompts." Launched in 2023, this technology aims to democratize music creation, making it accessible regardless of the user's technical or theoretical background. For the advanced user, and particularly those with a paid subscription, Suno AI transcends simple automatic generation to become a powerful creative collaborator, offering a palette of tools to sculpt sound with increasing finesse.

This tutorial aims to guide the user with a full subscription (Pro or Premier) through the intricacies of Suno AI, emphasizing the optimal use of its most advanced features.

--- B. Specific Advantages of the Premium Subscription and Focus on the Latest Version (v4.5 and beyond) ---

Opting for a paid Suno AI subscription (Pro or Premier) unlocks a significant range of advantages:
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

The evolution of Suno AI shows a clear direction towards more sophistication and granular control, catering to demanding users.

--- C. Prerequisites: Suno AI Premium Account, Firefox, Windows 10 ---

This tutorial is optimized for Suno AI users with a Premium account (Pro or Premier), using Firefox on Windows 10. A paid subscription is imperative for access to the advanced features described. Using Suno AI v4.5+ is recommended.

*************************************************************************************************
*** Part 1: Expert Handling of the Suno AI Interface and Tools (Focus v4.5+) ***
*************************************************************************************************

A thorough mastery of Suno AI begins with expert familiarity with its web interface and tools, especially those optimized for or exclusive to Premium subscribers.

--- 1.1. Optimized Navigation of the Suno AI Web Interface ---

 - THE DASHBOARD: OVERVIEW AND DISCOVERIES
 The homepage (dark theme to reduce eye strain) features "trending" songs and new creations, offering inspiration. For Premium users, it highlights new features and beta functionalities.

 - THE LIBRARY: ADVANCED MANAGEMENT OF YOUR CREATIONS
 Central hub for organizing projects, playlists, and "Liked Songs."
 Possible actions:
 - Download: MP3 or WAV formats. WAV is recommended for post-production/mixing in a DAW.
 - Share: Songs are private by default ("Link-Only"). Option to make public (visible on profile and potentially homepage). Note: A shared link, even if not public, allows listening and potentially reusing prompts/lyrics if "Reuse Prompt" is active.
 - "Personas" Management: Administer created "Personas."
 IMPORTANT NOTE: With a Premium account, rigorous management (clear names, playlists, share rights management) is crucial.

 - THE CREATION SPACE ("CREATE"): DETAILED EXPLORATION
 Creative core of Suno AI, via the "Create" tab.
 Two main modes:

 - SIMPLE MODE vs. CUSTOM MODE:
 - Simple Mode: Quick start, ideal for beginners or sketches (general style/mood description).
 - Custom Mode: Fine control, essential for advanced users (activate via dedicated switch).

 - "CUSTOM MODE" INTERFACE (v4.5+):
 - Lyrics field: Enter lyrics. Theoretical limit of ~3000 characters, but Suno generates in shorter segments. Allows structure tags (meta tags).
 - Style of Music field: Describe genre, mood, instruments, tempo. V4.5+ encourages detailed narrative descriptions to guide song progression.
 - Title field: To name your composition.
 - Model Version selection: Crucial to choose the latest version (e.g., v4.5) for improvements.
 - Instrumental option: Switch to generate music without vocals.
 - "Make Random Lyrics" and "Generate Lyrics" buttons:
 - "Make Random Lyrics": Random lyrics for quick inspiration.
 - "Generate Lyrics" (or ReMi in v4): AI composes lyrics based on description/theme/keywords. Offers more thematic guidance.

 - TABLE 1: COMPARISON OF SUNO AI CREATION MODES
 (Table adapted to list format for plain text)

 * Feature: Lyrics Input
 * Simple Mode: No (AI generates if not instrumental)
 * Custom Mode: Yes (by user or via "Generate/Make Random Lyrics")
 * Feature: Music Style Control
 * Simple Mode: General description
 * Custom Mode: Detailed description (genre, mood, instruments, tempo, etc.), narrative prompts (v4.5+)
 * Feature: Structure Control (via tags)
 * Simple Mode: No
 * Custom Mode: Yes (use of meta tags like [Verse], [Chorus])
 * Feature: Instrumental Option
 * Simple Mode: Yes (switch)
 * Custom Mode: Yes (switch)
 * Feature: Use of "Personas"
 * Simple Mode: No
 * Custom Mode: Yes (selection of an existing Persona)
 * Feature: Use of "Covers"
 * Simple Mode: No (initiated from the library)
 * Custom Mode: No (initiated from the library, but Custom Mode is used to define the new style)
 * Feature: Use of "Exclude Styles"
 * Simple Mode: No
 * Custom Mode: Yes (dedicated field for negative prompts)
 * Feature: Use of "Prompt Enhancement Helper"
 * Simple Mode: No
 * Custom Mode: Yes (for the "Style of Music" field)

--- 1.2. Key Features of the Premium Subscription (Pro/Premier) ---

 - CREDIT MANAGEMENT: Pro (2,500 credits/month) and Premier (10,000 credits/month) plans. "Credit Top Ups" available.
 - COMMERCIAL USAGE RIGHTS: Included in Pro/Premier. Crucial: songs created with a free plan remain non-commercial even after upgrading.
 - PRIORITY GENERATION QUEUE: Reduces waiting times.
 - NUMBER OF SIMULTANEOUS JOBS ("Running jobs"): Up to 10 for Pro/Premier (vs. 2 for free). Speeds up experimentation.
 - ACCESS TO BETA FEATURES AND V4.5+: Early access to innovations.

 - TABLE 2: SPECIFIC ADVANTAGES OF THE PREMIER SUBSCRIPTION
 (Table adapted to list format for plain text)

 * Advantage: Credit Volume (10,000/month)
 * Description: Allows generation of approx. 2,000 songs per month.
 * Impact for Advanced User: Massive experimentation freedom, large-scale production, multiple variations without excessive credit constraints.
 * Advantage: Commercial Usage Rights
 * Description: Authorizes use of generated songs for profit.
 * Impact for Advanced User: Essential for professionals, content creators monetizing their work, commercial projects.
 * Advantage: Priority Generation Queue
 * Description: Reduced waiting times.
 * Impact for Advanced User: Smoother workflow, increased productivity.
 * Advantage: 10 Simultaneous Jobs
 * Description: Allows up to 10 parallel generations.
 * Impact for Advanced User: Rapid exploration of ideas/variations, time-saving.
 * Advantage: Beta Access / v4.5+
 * Description: Early access to new features and latest AI models.
 * Impact for Advanced User: Stay at the forefront, experiment with innovative tools, superior sound quality and expressiveness.
 * Advantage: Advanced Features
 * Description: Full access to "Extend," "Replace Sections," "Covers," "Personas," "Stems," "Exclude Styles," "Prompt Enhancement Helper."
 * Impact for Advanced User: Significantly increased creative control, precise refinement, reimagining existing content, deep style and voice customization.

--- 1.3. Advanced Editing and Creation Tools (Initial Overview - Details in Part 3) ---

 - "CONTINUE FROM THIS SONG" / "EXTEND": Extends clips to create complete songs.
 - "REPLACE SECTIONS": Modifies specific segments (lyrics, instrumentals) without regenerating everything. (Pro/Premier)
 - "COVERS": Reinterprets existing songs (Suno creations or uploads) in new styles, attempting to preserve original melody. (Pro/Premier, often beta)
 - "PERSONAS": Captures the "essence" (voice, style, mood) of a track for reuse. (Pro/Premier, often beta)
 - "STEMS": Separates vocal and instrumental tracks. (Pro/Premier). Voice/backing separation, not individual multi-tracks.
 - "UPLOAD AUDIO": Integrates your own recordings (vocals, loops). Basis for "Covers," "Personas," "Extend." Duration varies by plan (up to 120s for Pro/Premier).
 - "EXCLUDE STYLES": Negative prompting to exclude genres, instruments, voices. (Pro/Premier)
 - "PROMPT ENHANCEMENT HELPER" (v4.5+): Assistant to optimize style prompts, turning concise ideas into detailed descriptive instructions.

These tools position Suno AI as an interactive and iterative creation environment, approaching an AI-assisted DAW.

*************************************************************************************************
*** Part 2: The Art of Advanced Prompting for Custom Music Creation ***
*************************************************************************************************

"Prompting" is the cornerstone of creating with Suno AI.

--- 2.1. Fundamental Principles of Effective Prompting ---

 - SPECIFICITY IS KING: More detailed prompts yield results closer to the creative intent. Vague terms = generic results.
 - PROMPT EVOLUTION WITH V4.5+: V4.5+ favors descriptive, even narrative prompts for "Style of Music," guiding progression and mood.
 - BASIC SYNTAX: Commas separate descriptors (genres, instruments, moods).
 - AI's INTERNAL MECHANISMS: Distinct models for vocals (e.g., "Bark") and instruments (e.g., "Chirp"). Understanding this helps target prompts.

--- 2.2. Mastering Custom Lyrics in Custom Mode ---

 - ADVANCED TEXT FORMATTING:
 - Clear central theme advised.
 - Line breaks for verses/stanzas (helps AI with rhythmic/metric structure).
 - Generation by segments/clips (e.g., 60s, or two 45s variations), then extended/combined.

 - USING STRUCTURE TAGS (META TAGS): \`[Bracketed]\` instructions to guide the AI.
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
 - [Break]: Pause, marked change. Can specify instrument (e.g., [Drum Break]).
 - [Instrumental]: Purely instrumental section.
 - [Spoken Word]: Spoken lyrics.
 - [Climactic] / [Crescendo]: Build-up in intensity.
 - [End]: Explicit end.
 - Specific vocal tags: [Male Vocal], [Female Vocal], [Choir]. Prefer style prompt for v4.5+ to avoid misinterpretation as lyrics.
 - Instrument tags in lyrics: [synthwave], [noodling electric guitar solo] for specific passages.

 - TABLE 3: ESSENTIAL META TAGS FOR STRUCTURING YOUR LYRICS
 (Table adapted to list format for plain text)

 * Tag: [Intro]
 * Main Function: Marks the start of the song
 * Example: [Intro] (potentially followed by an instrumental description)
 * Notes/Tips (Premium): Combine with a descriptive initial style prompt to set the mood.
 * Tag: [Verse]
 * Main Function: Defines a verse
 * Example: [Verse] (followed by verse lines)
 * Notes/Tips (Premium): Use descriptors like [Mellow Verse] or [Energetic Verse].
 * Tag: [Chorus]
 * Main Function: Identifies the refrain
 * Example: [Chorus] (followed by chorus lines)
 * Notes/Tips (Premium): Heart of the song; ensure impactful lyrics. AI tends to give more energy.
 * Tag: [Bridge]
 * Main Function: Creates a contrasting section
 * Example: [Bridge] (followed by bridge lines)
 * Notes/Tips (Premium): Ideal for variation. [Instrumental Bridge] is an effective option.
 * Tag: [Solo] (with instrument)
 * Main Function: Introduces an instrumental solo
 * Example: [Guitar solo] (can be followed by "..." to indicate duration)
 * Notes/Tips (Premium): Specifying the instrument is crucial. Combine with descriptors in the style prompt.
 * Tag: [Instrumental]
 * Main Function: Designates a purely instrumental section
 * Example: [Instrumental]
 * Notes/Tips (Premium): Useful for musical breaks. Refine with indications in the style prompt.
 * Tag: [Outro]
 * Main Function: Marks the end of the song
 * Example: [Outro] (followed by fade or conclusion instructions)
 * Notes/Tips (Premium): [Fading Outro] or [Abrupt Outro] can guide the ending.
 * Tag: [Spoken Word]
 * Main Function: Indicates a spoken section
 * Example: [Spoken Word] (followed by text to be spoken)
 * Notes/Tips (Premium): Tone influenced by style prompt.
 * Tag: [Instrument Name] (e.g., [Sad Trombone])
 * Main Function: Requests a specific instrument sound
 * Example: [Sad Trombone] waah-Waaah-WAAH
 * Notes/Tips (Premium): Experimental, for sound effects/short instrumental phrases.

 - WRITING PERFECT PROMPTS (WITHIN THE LYRICS FIELD ITSELF):
 - Define theme and general tone at the beginning of lyrics.
 - Descriptive language (images, emotions, atmospheres).
 - Provide key phrases/refrains for emphasis.
 - E.g., [Verse - Calm and introspective] before verse lines.

 - INSERTING VOCAL PERFORMANCE DIRECTIVES:
 - Punctuation: ... (slow down, pause), ! (emphasis, intensity).
 - Capitalize First Letter of a Word: For louder, shouted passages.
 - Parentheses (): For backing vocals, harmonies, ad-libs, echoes, call-and-response. Ex: sing me a song (sing me a song).
 - Elongated vowels: e.g., lo-o-o-ve (stretch note, emphasis).
 - Onomatopoeia/Vocalizations: ooh ooh la la la, dee dee doo doo (sketch melody/vocal rhythm).
 - Pauses: [Pause] or [Pause - 2 seconds].
 - Descriptive section tags ([Whispered Verse], [Happy Chorus], [Aggressive Voice]).

 - TABLE 4: ADVANCED DIRECTIVES FOR VOCAL INTERPRETATION IN LYRICS
 (Table adapted to list format for plain text)

 * Technique/Directive: Use of Capitalizing First Letter of a Word
 * Formatting/Example: I Will Never Let You Go!
 * Expected Effect: Increased volume, intensity, or a shout.
 * Expert Tip: Use sparingly for maximum impact. Can be combined with !.
 * Technique/Directive: Ellipsis
 * Formatting/Example: And then... she was gone...
 * Expected Effect: Slowed delivery, more pensive or hesitant tone.
 * Expert Tip: Effective for creating suspense or highlighting subtle emotion.
 * Technique/Directive: Exclamation Marks
 * Formatting/Example: Stop! In the name of love!
 * Expected Effect: Emphasis on word/phrase, possible increase in intensity.
 * Expert Tip: Reinforces emotional impact or urgency.
 * Technique/Directive: Parentheses for Backing Vocals/Echoes
 * Formatting/Example: Hello (hello) my friend (my friend)
 * Expected Effect: Creation of backing vocals, harmonies, echoes, or call-and-response.
 * Expert Tip: Experiment with placement and content of parentheses to vary effects.
 * Technique/Directive: Elongated Vowels
 * Formatting/Example: I lo-o-o-ve this feeling
 * Expected Effect: Stretching the note on the vowel, adding emphasis or melisma.
 * Expert Tip: Particularly useful for emotional keywords or creating stylized vocal effects.
 * Technique/Directive: Onomatopoeia/Vocalizations
 * Formatting/Example: (Shoo-be-doo-wop) or Ah-ah-ah-ah
 * Expected Effect: Guiding the melodic line, adding non-lexical vocal textures.
 * Expert Tip: Can fill instrumental passages or create rhythmic vocal patterns.
 * Technique/Directive: Descriptive Section Tags
 * Formatting/Example: [Whispered Verse] (followed by verse lyrics)
 * Expected Effect: Adapts the singing style of the entire section to the given description.
 * Expert Tip: Allows more global control over a section's mood. Combine with the general style defined in "Style of Music" prompt.

 - ALIGN LYRICS WITH MUSIC STYLE AND TEMPO: Crucial coherence. Including [Tempo: ...] and [Key: ...] at the start of lyrics can help.

--- 2.3. Sculpting Musical Style and Mood ("Style of Music" Field) ---

 - WRITING STYLE PROMPTS: V4.5+ encourages longer, narrative, detailed descriptions.
 - Be specific (main genre, subgenres, mood, instrumentation, tempo).
 - Rich descriptive language (precise adjectives). E.g., "Gritty blues rock with distorted harmonica and a heavy, slow drum beat."
 - Layer elements (primary/secondary instruments, textures). E.g., "Chill Lo-fi with soft Rhodes piano melodies, gentle MPC-style beats, and subtle background vinyl crackles."

 - DEFINING GENRE, MOOD, TEMPO, KEY, EMOTIONAL CONTEXT:
 - Genres: Vast palette (Rock, Jazz, Pop, Electro, Hip-hop, Lo-fi, Trap Metal, etc.). V4.5+ recognizes more genres/mashups.
 - Mood/Emotion: Energetic, melancholic, joyful, dark, epic, nostalgic, etc.
 - Tempo/Rhythm: Speed (fast, slow, mid-tempo), characteristics (syncopated, ternary, groovy). Specific BPM possible.
 - Key: E.g., C major, D minor, A blues scale.

 - CREATIVELY COMBINING GENRES AND INSTRUMENTS:
 - Fusions: "bittersweet Hindustani Electro-pop", "Jazztronica, Groovy, Electric piano, Urban nightlife", "midwest emo with neosoul".
 - Unexpected instrumental combinations: "Folk, Introspective, Banjo and synthesizer, Rural futurism".

 - USING ARTISTIC REFERENCES, CULTURAL INFLUENCES, TIME PERIODS:
 - Artistic references: "In the style of Daft Punk meets Stevie Wonder". (Caution with rights).
 - Cultural/regional influences: "Ambient, Reflective, Sitar, Urban meditation, Lo-fi textures, Indian classical influence".
 - Time periods: "1980s influence, Synthwave, Nostalgic, Synthesizers, 80s futurism, Analog warmth".

 - LEVERAGING "EXCLUDE STYLES" (NEGATIVE PROMPTS): (Pro/Premier, Custom Mode)
 Specify genres, instruments, voices NOT to hear. E.g., for "Energetic Pop Rock", exclude "acoustic guitar, male vocals, excessive synthesizers".
 Very powerful for refinement, sculpting by subtraction. More effective than negations in the positive prompt.

 - OPTIMIZING PROMPTS WITH "PROMPT ENHANCEMENT HELPER" (v4.5+): (Premium)
 - Icon ("magic wands"/"sparks") next to "Style of Music" field, active after typing an initial prompt.
 - Transforms basic prompt into a rich, detailed, narrative style description, often in phases.
 - Helps adopt narrative/evolutionary prompting style effective for v4.5+.
 - Example: Initial prompt "Deep House" -> Boosted (simulation): "Starts with Melodic Deep House ambiance, atmospheric... Transitions to modern Melodic Deep House, hypnotic... Evolves to more rhythmic/aggressive style... Ends with soft Melodic Electronic Outro..." (inspired by ).

 - TABLE 5: ADVANCED STYLE PROMPTING STRATEGIES (v4.5+)
 (Table adapted to list format for plain text)

 * Strategy: Precise Genre Combination
 * Description: Fuse 2-3 genres specifically, indicating their role.
 * Example Positive Prompt: Dark Synthwave with a driving Industrial Techno beat, featuring ethereal female vocal pads and gritty basslines.
 * Example with "Exclude Styles": Style: Dark Synthwave, Industrial Techno <br> Exclude: guitars, upbeat melodies
 * Example "Prompt Enhancement Helper" (Concept): Initial: Synthwave Industrial. <br> Boosted: Initiate with a brooding Dark Synthwave soundscape... Introduce a relentless Industrial Techno rhythm at 0:30... Layer ethereal female vocal textures...
 * Strategy: Advanced Instrumental Specificity and Textures
 * Description: Detail instruments, timbre, playing technique, specific sound effects.
 * Example Positive Prompt: Introspective Lo-fi Hip Hop, centered around a melancholic felt piano melody, MPC-style boom-bap drums with a loose swing, upright bass, and subtle vinyl crackle and tape hiss throughout.
 * Example with "Exclude Styles": Style: Lo-fi Hip Hop, felt piano, boom-bap drums <br> Exclude: clean digital sounds, aggressive synths
 * Example "Prompt Enhancement Helper" (Concept): Initial: Lo-fi piano beat. <br> Boosted: Craft an Introspective Lo-fi Hip Hop piece. Core: melancholic felt piano melody... Accompany with MPC-style boom-bap drums... Integrate vinyl crackle...
 * Strategy: Guiding Progression/Structure via Style Prompt
 * Description: Describe the song's evolution directly in the style prompt.
 * Example Positive Prompt: Epic Orchestral Trailer Music: Starts with a lone, haunting cello... builds with layered strings... Crescendo at 1:00 with powerful brass... fades to a quiet piano resolution.
 * Example with "Exclude Styles": Style: Orchestral Trailer, building intensity <br> Exclude: electronic elements, comedic sounds
 * Example "Prompt Enhancement Helper" (Concept): Initial: Epic orchestral build. <br> Boosted: This Epic Orchestral Trailer piece begins with solitary cello... Slowly, introduce strings... From 0:45, initiate crescendo... Conclude with decrescendo to piano chord.
 * Strategy: Specific Cultural/Temporal References
 * Description: Anchor the style in a specific era or musical tradition.
 * Example Positive Prompt: 1960s Psychedelic Rock, reminiscent of early Pink Floyd, with fuzzed-out guitars, swirling Hammond organ, melodic basslines, and dreamy, reverb-drenched vocals.
 * Example with "Exclude Styles": Style: 60s Psychedelic Rock, Hammond organ <br> Exclude: modern production, digital synths, heavy metal distortion
 * Example "Prompt Enhancement Helper" (Concept): Initial: 60s psych rock. <br> Boosted: Transport to 1960s Psychedelic Rock. Evoke early Pink Floyd... fuzzed-out guitars... swirling Hammond organ... Vocals dreamy, saturated with vintage spring reverb.
 * Strategy: Using Audio Effects as Descriptors
 * Description: Integrate names of audio effects to sculpt the sound. (List of effects in )
 * Example Positive Prompt: Dark Ambient Drone, featuring deep sub-bass, layered synth pads with long delays and vast plate reverb, occasional atonal textures, and a sense of desolate space.
 * Example with "Exclude Styles": Style: Ambient Drone, delay, reverb <br> Exclude: drums, vocals, traditional melodies
 * Example "Prompt Enhancement Helper" (Concept): Initial: Dark ambient space. <br> Boosted: Generate a Dark Ambient Drone. Foundation: profound sub-bass rumble. Weave synth pads with long delays and expansive plate reverb... Introduce atonal elements...

*************************************************************************************************
*** Part 3: Advanced Techniques and Production Workflows with Suno AI (Premium Account v4.5+) ***
*************************************************************************************************

--- 3.1. Creating Long and Coherent Songs (up to 8 minutes with v4.5) ---

 - DETAILED USE OF "CONTINUE FROM THIS SONG" / "EXTEND":
 1. Generate the first segment (45s - 2min).
 2. Select the best clip, click "..." > "Continue from this clip" or "Extend."
 3. Maintain stylistic coherence: Leave "Style of Music" empty to continue the previous style. Subtle adjustments possible for evolution.
 4. Add new lyrics: Insert lyrics for the next section with structure tags.
 5. Repeat process until desired length/structure.
 6. Final assembly ("Get Full Song"): Click "..." on last segment > "Get Full Song."

 - V4.5 CAPABILITIES: Songs up to 8 minutes. "Extend" remains useful for fine-tuning, adding sections, exceeding limits.

 - CONCRETE EXAMPLE: Creating a 3-min song in 2-3 segments.
 - Segment 1 (0:00 - 1:30): Lyrics: [Intro] (instrumental) [Verse 1] ... [Chorus] ... | Style: Upbeat indie pop...
 - Segment 2 (Continuation): Lyrics: [Verse 2] ... [Chorus] ... [Bridge] ... [Outro] ... | Style: (Empty or subtly adjusted).
 - Assembly: "Get Full Song."

--- 3.2. Precision Editing and Refinement ---

 - MASTERING "REPLACE SECTIONS": (Pro/Premier)
 1. Access: Library or Create > "..." > "Edit" > "Replace Section."
 2. Select area: Click/drag on waveform/timeline. Corresponding lyrics appear and are editable.
 3. Modify:
 - Lyrics: Edit text.
 - Instrumental: Erase lyrics, insert tag (e.g., [guitar solo], [melodic piano interlude]). Adjust style prompt if needed.
 4. "Make Same Length as Section" option (if available):
 - Enabled: New section has same duration.
 - Disabled: More flexibility to extend/shorten (useful for solos).
 5. Generation: Click "Recreate Section." Choose best of two versions. Suno creates new "Full Song."

 - CONCRETE EXAMPLE: Replace unsatisfactory vocal verse, then add a solo.
 1. Generate initial song. [Verse 2] vocals unsatisfactory.
 2. "Replace Section" on [Verse 2]. Keep lyrics, add [Verse 2 - more energetic vocals]. Generate.
 3. On corrected version, "Replace Section" on instrumental part/end of chorus. Write [saxophone solo]. Disable "Make Same Length...". Generate.

--- 3.3. Reimagining and Customizing Your Creations (v4.5+ Features) --- (Pro/Premier)

 - "COVERS": Reinterpret existing track (Suno creation or upload) in new style, attempting to keep original melody.
 1. Access: "..." > "Create" > "Cover Song."
 2. Lyrics: Imported automatically if they exist. Keep original lyrics to preserve melody on first attempt.
 3. Style prompt: Define the new music style. E.g., transform folk ballad into "Uptempo 80s Synthpop with female vocals...".
 4. Generate.

 - "PERSONAS": Capture "essence" (voice, style, mood) of a track for reuse.
 1. Creation: On a liked track, "..." > "Create" > "Make a Persona."
 2. Management: Name Persona, image/description, public (usable by others, links to your profile) or private.
 3. Usage: In Custom Mode, "Persona (beta)" section to select saved Persona. New song will adopt characteristics.

 - COMBINED "COVERS" AND "PERSONAS" WORKFLOW (v4.5+): "Remix voice, style, and structure all-in-one."
 "Transplant" a Persona (vocal/stylistic identity) onto an existing melodic structure, then stylistically reshape the whole (Cover). "Persona" is a config option in "Remix" feature.
 - Example (conceptual):
 1. Preparation: Persona A (ethereal voice). Source track B (uploaded piano melody).
 2. Transformation: On track B, initiate "Cover"/"Remix".
 - Specify Persona A.
 - New style prompt (e.g., "Epic Cinematic Orchestral...").
 - New lyrics.
 - Generate.
 3. Result: Track B (piano melody) transformed into an epic orchestral piece, sung with Persona A's voice, new lyrics.

--- 3.4. Integrating and Manipulating External Audio ---

 - ADVANCED USE OF "UPLOAD AUDIO" (PRO/PREMIER, UP TO 120S):
 1. Access: "Create" tab > "Upload Audio" button. Import file or record via mic.
 2. Conditions: Agree to ToS (rights to uploaded audio).
 3. Upload duration: 6-60s (free/basic Pro), up to 120s (Pro/Premier).
 4. Post-upload workflow: Clip appears in library ("Uploaded"). Options:
 - "Extend": Build around the clip (lyrics, style).
 - "Cover Song": Reinterpret uploaded clip in new style.
 - "Make Persona": Capture vocal/instrumental essence of clip.

 - EXPORTING AND USING "STEMS" (SEPARATE VOCAL/INSTRUMENTAL TRACKS): (Pro/Premier)
 Separates into vocal track (acapella) and global instrumental track.
 1. Access: "..." > "Create" > "Get Stems."
 2. Limitations: No individual instrument tracks (drums, bass, etc.).
 3. Quality and artifacts: May have "bleed" or artifacts ("shimmer," "metallization").
 4. Finer cleaning/separation: External tools (Moises.ai, Fadr, iZotope RX, Audacity) often needed. Suno's "Remaster V4" on vocal stem can help.

--- 3.5. Case Studies: Advanced Creations from A to Z (for Premium Subscribers) ---

 - EXAMPLE 1: COMPLEX SONG "CYBERPUNK REGGAE"
 1. Lyrics (Custom Mode):
 [Intro] (Instrumental for 8 bars)
 [Verse 1 - Male vocals, slightly robotic filter, calm delivery]
 Neon rain on chrome boulevards,
 System's hum, a silent guard.
 ... (full lyrics as in your original document) ...
 [Outro] (Instrumental fade out for 8-16 bars)
 2. Style of Music: Cyberpunk Reggae, futuristic, gritty, synth-heavy, prominent offbeat guitar skank, deep sub-bass, robotic vocal processing on verses, powerful clean vocals on chorus, atmospheric pads, 130 BPM, A minor. Incorporate sound effects like distant sirens and computer glitches subtly. (Use "Prompt Enhancement Helper" if available).
 3. Generation and Extension: Successive segments with "Extend," empty style for consistency. "Get Full Song."
 4. Refinement: "Replace Sections" if needed. Export Stems for external mixing.

 - EXAMPLE 2: POLISHING AN INITIAL GENERATION
 1. Initial generation: Pop song, good chorus melody, weak verse, no bridge.
 2. Correct verse: "Replace Sections" on weak verse. Rewrite lyrics, add [Verse - more energetic vocals]. Generate.
 3. Add bridge: "Extend" after 2nd chorus. Lyrics: [Bridge] New lyrics... Style: Calm and melodic bridge section. Generate.
 4. Improve outro: "Extend" on last section. Lyrics: [Outro] (Instrumental fade out...). Empty style. Generate.
 5. Assemble.

 - EXAMPLE 3: CREATIVE WORKFLOW WITH UPLOAD, COVERS, PERSONAS (v4.5+)
 1. Create unique vocal Persona: Record/upload a cappella. "Make Persona" (e.g., "MySoulVoice").
 2. Prepare instrumental base: Upload simple piano riff.
 3. Transform & customize: On uploaded piano riff, "Cover Song"/"Remix".
 - Select Persona "MySoulVoice".
 - Write full new lyrics.
 - Define new style prompt (e.g., Slow burn R&B ballad...).
 - Generate.
 4. Expected result: Original piano riff melody transformed into R&B ballad, sung by "MySoulVoice" Persona, new lyrics.
 5. Additional refinement: "Extend," "Replace Sections," another "Cover."

*************************************************************************************************
*** Conclusion: Pushing the Boundaries of Music Creation with Suno AI ***
*************************************************************************************************

This guide has explored the advanced capabilities of Suno AI (Premium, v4.5+). From interface mastery to subtle prompting, through complex production workflows, Suno AI is a true creative partner.
Advanced techniques (meta tags, narrative prompts, "Extend," "Replace Sections," "Covers," "Personas," "Stems," "Upload Audio," "Exclude Styles," "Prompt Enhancement Helper") transform the creation process, offering control and personalization.
Experimentation is key. Suno rewards curiosity and iteration. Premium users are well-positioned for this creative exploration.
AI-generated music is a constantly evolving field. Suno AI is at the forefront. Staying informed, participating in the community (Discord), and honing your techniques will be essential for continuously pushing your own musical creativity. Suno AI doesn't replace the artist; it offers unprecedentedly powerful tools to bring sonic visions to life.

*************************************************************************************************
*** Appendix ***
*************************************************************************************************

--- Glossary of Technical Terms ---

 - Prompt: Textual instruction given to the AI to guide music generation.
 - Meta Tag: Specific tag (e.g., [Verse], [Chorus]) inserted in lyrics for song structure/performance aspects.
 - Stem: Separate audio track (in Suno: vocals vs. global instrumental). Not to be confused with multitrack stems from a DAW.
 - DAW (Digital Audio Workstation): Software for audio editing (Ableton Live, Logic Pro, Audacity).
 - BPM (Beats Per Minute): Unit of tempo measurement.
 - Custom Mode: Advanced creation mode in Suno AI.
 - Extend: Feature to prolong an existing music clip.
 - Replace Sections: Feature to modify a specific portion of a song.
 - Covers: Feature to reinterpret a track in a new style while keeping the melody.
 - Personas: Feature to capture and reuse the vocal and stylistic essence of a track.
 - Upload Audio: Feature to upload your own audio files into Suno.
 - Exclude Styles: Negative prompting feature to exclude certain elements.
 - Prompt Enhancement Helper: Tool (v4.5+) to enrich style prompts.
 - Bark / Chirp: Names (potential/past) of Suno AI models for vocals/instruments.

--- Complete Summary Table of Structure and Modification Meta Tags ---
(Resumption and extension of Table 3)

 * Tag: [Intro]
 * Function: Start of the song.
 * Example: [Intro - Ethereal synth pads and soft chimes]
 * Notes: Can be followed by a description.
 * Tag: [Verse]
 * Function: Couplet.
 * Example: [Verse 1]
 * Notes: Numbering helps structure.
 * Tag: [Pre-Chorus]
 * Function: Section preparing the chorus.
 * Example: [Pre-Chorus]
 * Notes: Creates upward dynamic to chorus.
 * Tag: [Chorus]
 * Function: Refrain.
 * Example: [Chorus - Powerful and anthemic]
 * Notes: Catchy lyrics here.
 * Tag: [Post-Chorus]
 * Function: Section following the chorus.
 * Example: [Post-Chorus - Instrumental hook repeats]
 * Notes: Variation/transition.
 * Tag: [Bridge]
 * Function: Bridge, contrasting section.
 * Example: [Bridge]
 * Notes: [Instrumental Bridge] often well interpreted.
 * Tag: [Outro]
 * Function: End of the song.
 * Example: [Outro - Fade out with repeating vocal line]
 * Notes: Include fade/resolution instructions.
 * Tag: [Hook]
 * Function: Musical/lyrical catchphrase.
 * Example: [Hook - Catchy synth melody]
 * Notes: Highlights memorable element.
 * Tag: [Interlude]
 * Function: Instrumental passage.
 * Example: [Melodic Interlude]
 * Notes: Musical breathing space.
 * Tag: [Solo] (with instrument)
 * Function: Instrumental solo.
 * Example: [Saxophone Solo]
 * Notes: ALWAYS specify the instrument.
 * Tag: [Break]
 * Function: Pause or marked change.
 * Example: [Drum Break]
 * Notes: Rhythmic breaks.
 * Tag: [Instrumental]
 * Function: Purely instrumental section.
 * Example: [Instrumental - Guitar melody over chords]
 * Notes: More generic than [Solo] or [Interlude].
 * Tag: [Spoken Word]
 * Function: Spoken lyrics.
 * Example: [Spoken Word]
 * Notes: Delivery style influenced by style prompt.
 * Tag: [Crescendo] / [Climactic]
 * Function: Build-up in intensity.
 * Example: [Crescendo]
 * Notes: Prepares climax.
 * Tag: [End]
 * Function: Explicit end.
 * Example: [End - Final chord resolves]
 * Notes: Alternative to [Outro].
 * Tag: [Silence] / [Pause]
 * Function: Introduction of a silence.
 * Example: [Pause - 2 seconds] or Silence... then a thunderous beat
 * Notes: Creates dramatic effect/caesura.
 * Tag: [Instrument Name]
 * Function: Requests a specific sound.
 * Example: [Chugging Guitar] chuka-chuka
 * Notes: For sound effects/short instrumental phrases.
 * Tag: [Vocal Effect: Echo] (Use with caution in lyrics, prefer style prompt)
 * Function: Suggests vocal effect.
 * Example: [Vocal Effect: Echo] (Hello)
 * Notes: Effects better managed in style prompt.
 * Tag: [Mood: Melancholic] (Prefer style prompt)
 * Function: Suggests mood for section.
 * Example: [Verse - Mood: Hopeful]
 * Notes: Nuance sections if style prompt is general.

VOCAL PERFORMANCE INDICATIONS (in lyrics):
 - Capitalize First Letter of a Word: (to shout/sing loudly).
 - Parentheses (): Main line (backing harmony) (for backing vocals, ad-libs, echoes).
 - Elongated vowels: Lo-o-ove (to stretch a note).
 - Onomatopoeia: (dum-dum-tss) (to suggest a rhythm/sound).

--- Useful Links ---

 * Suno Official Site: https://suno.com/ (or https://suno.ai/)
 * Official Blog: https://suno.com/blog
 * Help Center: https://help.suno.com/en/
 * Community Guidelines: https://suno.com/community-guidelines`,
  },
  {
    title: "More Suno AI Musical Style Keywords (Verified Combinations)",
    filename: "more-suno-musical-style-keywords.txt",
    content: `More Suno AI Musical Style Keywords

Suno.com - Musical Style Keywords (Verified):

•acoustic chicago blues
•cape verdean afro-jazz
•ambient house 16-bit
•arabic reggae rock
•electro-jungle
•hindi southern rock
•portuguese breakbeat
•korean pacific reggae
•surf flamenco
•instrumental bluegrass
•cajun griot
•choral celtic
•dakar afro-cuban jazz
•hypnagogic pacific reggae
•koto gnawa
•new orleans grunge
•prog avant-garde jazz
•dark goa trance
•dreamy swing
•garage tango
•grunge cumbia
•shoegaze psybient
•acoustic chicago blues algorave
•afro-funk
•ambient dub techno
•arabic pop
•reggaetonwave
•classical cumbia
•hindi jungle
•portuguese barbershop
•russian dembow
•surf classical
•bluegrass
•cajun algorave
•choral big band
•cumbia metal
•hypnagogic goa trance
•koto g-funk
•new orleans dembow
•prog ambient noise wall
•dark electropop
•dreamy soul
•garage grunge bedroom pop
•shoegaze cumbia
•acoustic chicago blues
•afro-cuban jazz griot
•ambient dub boogie
•arabic mariachi reggae
•dirty south
•choral afro-jazz
•hindi dream pop
•portuguese acoustic rock
•urdu rumba
•surf acoustic blues
•big band new jack swing
•cajun afrikaner folk
•choral bedroom pop
•cumbia acoustic blues
•hypnagogic garage
•koto drill and bass
•new orleans cloud rap
•prog afrobeat
•reggae dark drum and bass
•dreamy shoegaze
•electro-chanson
•grunge americana
•shoegaze boom bap
•acoustic carnatic
•afro-cuban jazz doo-wop
•ambient dub bedroom pop
•arabic egyptian
•bubblegum bass symphonic metal
•hindi doo-wop
•portuguese 16-bit
•urdu jazzwave
•surf
•big band grunge
•cajun acid rock
•choral ambient techno
•cumbia
•shoegaze afro-funk
•hypnagogic electropop
•koto dembow
•new orleans chillwave
•prog afro-jazz
•reggae cumbia
•dark dance
•dreamy pacific reggae
•electro-bossa nova
•grunge american primitivism
•southern rock
•acoustic blues slushwave
•afro-cuban jazz crunk
•alternative rock
•arabic classical
•soulful soul
•ambient dub bachata
•hindi chanson
•mandarin trance
•urdu house
•hypnagogic ambient trance
•big band cumbia
•cajun
•choral ambient noise wall
•crunk swamp blues
•shoegaze afro-cuban jazz
•koto coptic
•new orleans carnatic
•prog afro-funk
•rap dirty south
•sertanejo southern rock
•dark coptic
•dreamy house
•electro-alternative r&b
•grunge afro-cuban jazz
•sertanejo emo
•acoustic blues mariachi
•afro-cuban jazz
•alternative r&b griot
•arabic ambient techno
•soulful ska
•drumstep soul
•hindi carnatic
•mandarin math rock
•urdu electropop
•hypnagogic algorave
•big band boogie
•cabaretwave
•choral alt-country
•crunk punk
•koto boom bap
•new orleans cajun
•prog acoustic texas blues
•rap bedroom pop
•soulful reggaeton
•southern rock ska
•dark chillstep
•dreamy grime
•electro-acid house
•grunge african folk
•sertanejo chillstep
•acoustic blues glitch hop
•afro trap r&b
•alternative r&b dembow
•arabic afrobeat
•delta blues house
•hindi bubblegum dance
•mandarin house
•urdu drill
•hyphy egyptian
•big band ambient house
•cabaret rock
•choral 16-bit
•crunk goa trance
•koto alt-pop
•new orleans alternative r&b
•popcorn rap
•soulful folk
•dark blues
•dreamy fife and drum blues
•egyptian swing
•grunge
•saxophone shoegaze
•acoustic ambient trance
•afro trap algorave
•alternative r&b
•arabic acid house
•liquid drum and bass house
•hindi ambient house
•mandarin hawaiian
•urdu coptic
•hyphy bluegrass
•big band alt-country
•cabaret americana
•chillwavewave
•crunk calypso
•klezmer pop
•new jack swing big band
•pop synthpop
•raga jazz
•soulful city pop
•dark alternative rock
•dreamy drum and bass
•egyptian flamenco
•griot shoegaze
•saxophone opera
•acoustic afropiano
•afro trap alt-pop
•afropiano
•arabic 16-bit
•arabic african folk
•hindi alt-country
•mandarin drum and bass
•urdu acid jazz
•hyphy alternative r&b
•bengali swamp blues
•cabaret
•chillwave swing
•country jazz
•klezmer
•new jack swing
•pop g-funk
•raga egyptian
•soulful chillsynth
•dark alt-pop
•dreamy dembow
•egyptian griot reggae
•saxophone gnawa
•acoustic acid rock
•afro house rock
•alt-country surf rock
•appalachian folk flamenco
•liverpool big band
•hindi afrobeat
•mandarin disco
•spanish samba
•hyphy
•bengali surf rock
•bubblegum dance chanson
•chillwave samba
•country afro-cuban jazz
•kawaii future bass polka
•motown pop
•bossa nova
•raga edm
•soulful cabaret
•dark acid jazz
•dreamy chillwave
•edm swamp blues
•griot indie
•saxophone g-funk
•acid trance
•afro house drill and bass
•alt-country dubstep
•appalachian folk cloud rap
•dance drill
•hindi african folk
•mandarin delta blues
•spanish pop
•hyper-southern rock
•bengali surf
•bubblegum dance
•chillwave caribbean
•country dancehall
•kawaii future bass afropiano
•metal grunge pop
•raga algorave
•soulful bubblegum dance
•dark acid house
•dreamy bubblegum dance
•edm jungle
•griot
•saxophone edm
•acid techno psybient
•afro house dembow
•alt-country disco
•appalachian folk anti-folk
•illbient egyptian
•hindi acoustic rock
•mandarin cumbia
•spanish merengue
•hyper-motown
•bengali psybient
•bubblegum bass grime
•chillwave egyptian
•coptic grunge
•kawaii future bass afro-cuban jazz
•merengue
•polka emo
•raga acid breaks
•soulful boogie
•dancepop breakbeat
•dreamy boom bap
•edm grime
•grime tango
•saxophone bossa nova
•acid techno avant-garde jazz
•afro house acoustic blues
•alt-country 2-step
•anti-folkwave
•dubstep rock
•hindi acid rock
•mandarin american primitivism
•spanish mariachi
•hyper-jungle
•bengali math rock
•breakstep synthwave
•chillwave bubblegum bass
•coptic flamenco
•kawaii future bass
•math rock ambient noise wall
•polka raga
•soulful acoustic texas blues
•dancepop
•dreamy afro-jazz
•edm g-funk
•grime synthpop
•saxophone barbershop
•acid techno
•afro house
•algorave psybient
•anti-folk drumstep
•tuareg
•harpischord symphonic metal
•mandarin afrobeat
•spanish funk
•hyper-indie
•bengali grunge
•bubblegum bass
•chillsynth mento
•coptic afro-rock
•saxophone alt-country
•k-pop acoustic texas blues
•math rock piano
•klezmer
•r&b gospel
•soulful acid trance
•dancehall synthwave
•dreamy acoustic rock
•edm disco
•grime surf rock
•acid rock p-funk
•afrikaner folk tango
•algorave hawaiian
•anti-folk big band
•electro-classical
•harpischord gospel
•mandarin acid trance
•spanish ambient trance
•hyper-grime
•bengali electropop
•breakstep samba
•chillsynth
•coptic saxophone 2-step
•k-pop mariachi
•piano country
•punk polka
•soulful acid house
•dancehall new wave
•dreamy acid house
•edm breakbeat
•grime reggaeton
•acid rock city pop
•afrikaner folk pacific reggae
•algorave garage
•anti-folk urdu shoegaze
•future egyptian
•korean fife and drum blues
•spanish acoustic rock
•hyper-egyptian
•bengali egyptian
•breakbeatwave
•chillstep chillwave
•cloud rap symphonic metal
•samba soul
•jungle ambient noise wall
•lo-fi trap
•piano chillstep
•punk electropop
•soul dembow
•dancehall flamenco
•dream pop g-funk
•edm anti-folk
•grime reggae
•acid jazz crunk
•afrikaner folk drill
•algorave acid jazz
•americana soul
•havana glitch hop
•future chillwave
•korean opera
•russian techno
•hyper-dance
•bengali drill
•breakbeat trance
•chillstep
•cloud rap slushwave
•samba dirty south
•jungle afrobeat
•lo-fi synthpop
•piano cape verdean
•punk acid trance
•soul
•dancehall country
•dream pop appalachian folk
•edm grime norteño
•acid house boom bap
•afrikaner folk
•algorave americana jungle
•havana funk
•french ska
•korean drumstep
•russian samba
•hyper-crunk
•bengali cape verdean
•breakbeat coptic
•chanson soul
•cloud rap samba country
•jungle
•lo-fi roots reggae
•piano caribbean
•psychedelic swing
•slushwave new jack swing
•dancehall city pop
•dream pop
•dubstepcore
•grime calypso
•acid house
•african folk math rock
•afroswing new wave
•american primitivism illbient
•havana electropop
•french shoegaze
•korean cabaret
•russian salsa
•hyper-blues rock
•bengali barbershop
•breakbeat balkan brass band
•chanson funk
•classicalwave
•samba boom bap
•jazz soul
•lo-fi pacific reggae
•piano afroswing
•psychedelic psybient
•slushwave dancehall
•dancehall acoustic texas blues
•doo-wop pop
•dubstep samba
•grime avant-garde jazz
•acid breaks alt-country
•african folk drill
•afroswing k-pop
•american primitivism bedroom pop
•havana chillstep
•french samba
•korean americana
•russian roots reggae
•hyper-afrobeat
•bengali american primitivism
•bossa nova merengue
•chanson alt-pop
•classical surf
•samba bachata
•jazz sertanejo
•lo-fi cloud rap
•piano afro-rock
•psychedelic motown
•slushwave chillstep
•dancehall
•doo-wop drumstep
•dubstep kawaii future bass
•grime 2-step
•havana cajun
•accordion tango
•african folk
•afroswing
•american primitivism 2-step
•french psybient
•korean algorave
•russian k-pop
•hyper-acid house
•slushwave acid house
•bengali afroswing
•bossa nova
•chanson
•classical grime
•samba afropiano
•jazz future bass
•lo-fi bubblegum bass
•piano african folk
•psychedelic house
•dancecore
•doo-wop classical
•dubstep
•grime
•havana bubblegum bass
•accordion rap
•acoustic texas blues chillstep
•afropiano blues rock
•ambient trance mento
•french grunge
•korean afrobeat
•russian grunge
•hyper-2-step
•ska liquid drum and bass
•bengali acoustic chicago blues
•boom bap p-funk
•celtic tango
•classical folk
•samba
•jazz
•lo-fi ambient dub
•pacific reggae ska
•psychedelic hawaiian
•dance southern rock
•disco cloud rap
•drumstep chillsynth
•gospelwave
•havana bedroom pop
•accordion jungle
•acoustic texas blues afrobeat
•afropiano
•ambient trance jungle
•french glitch hop
•korean afro-funk
•russian grime
•house symphonic metal
•ska coptic
•bedroom pop ska
•boom bap celtic
•celtic cloud rap
•classical dirty south
•salsa polka
•j-pop chillsynth
•lo-fi afro-cuban jazz
•pacific reggae samba
•psychedelic dream pop
•dance illbient
•disco classical
•drum and bass swing
•gospel shoegaze
•havana 2-step
•accordion hawaiian
•acoustic texas blues
•afrobeat swing
•ambient trance folk
•french dubstep
•korean acid trance
•russian glitch hop
•house reggae
•ska
•bedroom pop samba
•boogie celtic
•celtic
•classical caribbean
•salsa
•j-pop blues
•lo-fi afro house
•pacific reggae afrobeat
•psychedelic cabaret
•dance disco chillsynth
•drum and bass goa trance
•gospel dream pop
•havana american primitivism
•accordion drill
•acoustic slushwave
•afrobeat rockabilly
•ambient trance chanson
•french dembow
•japanese swing
•russian flamenco
•hip hop dubstep
•sitar southern rock
•bedroom pop new jack swing
•boogie caribbean
•carnatic glitch hop
•classical boom bap
•rumbawave
•j-pop acid jazz
•liquid drum and bass slushwave
•p-funk samba
•psychedelic acid trance
•dakar raga
•disco chillstep
•drum and bass acoustic rock
•gospel disco
•harpischord klezmer
•accordion delta blues
•acoustic rockabilly
•afrobeat new jack swing
•ambient trance alternative rock
•french big band
•japanese surf rock
•russian dubstep
•hip hop techno
•sitar sertanejo
•bedroom pop
•boogie
•carnatic acid trance
•classical
•rumba cape verdean
•j-pop acid breaks
•liquid drum and bass rockabilly
•p-funk mariachi
•psybient new wave
•rumba
•dakar new wave
•disco alternative r&b
•drill sertanejo
•gospel acid breaks
•harpischord hip hop
•accordion ambient techno
•acoustic rock chillsynth
•afrobeat griot
•ambient techno mento
•french afro-rock
•japanese surf
•russian celtic
•hip hop sitar rumba
•barbershop breakbeat
•blues rock american primitivism
•carnatic
•city pop symphonic metal
•indie grunge
•liquid drum and bass new jack swing
•p-funk jazz
•psybient griot
•roots reggae house
•dakar math rock
•dirty south boom bap
•drill raga
•goa trance afro-cuban jazz
•harpischord g-funk
•accordion afro trap
•acoustic rock afro-jazz
•afrobeat garage
•ambient techno hyphy
•fife and drum blues p-funk
•japanese shoegaze
•russian cumbia
•hawaiian r&b
•sitar goa trance
•barbershop balkan brass band
•blues rock afropiano
•caribbean
•city pop psybient
•dakar j-pop
•indie g-funk
•liquid drum and bass blues
•p-funk cloud rap
•prog swamp blues
•roots reggae flamenco
•dirty south balkan brass band
•drill chillwave
•goa trance
•harpischord drill
•sitar drum and bass
•accordion african folk
•acoustic rock
•afrobeat disco
•ambient techno chanson
•sitar delta blues
•flamenco hip hop
•japanese merengue
•russian appalachian folk
•hawaiian merengue
•sitar glitch hop
•balkan brass band raga
•blues rock
•cape verdean acoustic rock
•city pop classical
•dakar house
•indie
•liquid drum and bass bluegrass
•p-funk
•prog shoegaze
•roots reggae avant-garde jazz
•house
•dirty south
•drill cajun
•gnawa wave
•harpischord drill and bass
•sitar fife and drum blues
•house surf
•accordion 16-bit
•acoustic raga
•afrobeat
•ambient techno afroswing
•sitar cumbia
•fife and drum blues acid breaks
•japanese jungle
•russian ambient techno
•hawaiian electropop
•balkan brass band classical
•blues folk
•cape verdean
•city pop breakbeat
•dakar gospel
•lo-fi swing
•illbient wave
•liquid drum and bass
•norteño wave
•prog rockabilly
•rockabilly tango
•swamp blues r&b
•dembow punk
•drill bubblegum dance
•gnawa funk
•harpischord doo-wop
•swamp blues boogie
•2-step surf
•acoustic grime
•afro-rock bachata
•ambient techno
•sitar cape verdean
•swamp blues
•electropop grunge
•japanese dancehall
•russian afrikaner folk
•havana trap
•sitar bubblegum dance
•bachata
•blues cumbia
•calypso surf
•choral reggae
•dakar future bass
•swing grime
•reggae k-pop
•illbient cumbia
•koto tuareg
•norteño pop
•prog dubstep
•rockabilly raga
•swing bedroom pop
•house roots reggae
•dembow balkan brass band
•drill breakbeat
•gnawa bubblegum bass
•harpischord boogie
•trap g-funk
•2-step country
•acoustic funk
•afro-rock ambient dub
•ambient noise wall chanson
•surfwave swing
•electronic math rock
•japanese chanson
•portuguese surf rock
•havana techno
•sitar bubblegum bass
•avant-garde jazz rap
•blues afro house
•calypso opera
•choral folk
•dakar flamenco
•swing samba
•illbient alternative rock
•koto trap
•new wave acid trance
•prog drum and bass
•rockabilly country
•dembow
•drill and bass
•gnawa gnawa afrobeat
•harpischord anti-folk
•sitar bossa nova
•trap 2-step
•acoustic electropop
•afro-rock
•ambient house p-funk
•surf slushwave
•swing sertanejo
•electronic grunge
•japanese boogie
•portuguese southern rock
•havana synthwave
•swing roots reggae
•avant-garde jazz illbient
•bluegrass rock
•calypso bachata
•choral drill and bass
•dakar drumstep
•illbient afrikaner folk
•koto swing
•new wave prog dream pop
•rockabilly surf rock boogie
•trap k-pop
•dark salsa
•drill and bass balkan brass band
•gnawa harpischord ambient house
•sitar blues trance
•16-bit roots reggae
•acoustic classical
•afro-jazz drill
•ambient house electropop
•symphonic bluegrass
•electronic disco
•japanese americana
•portuguese dancehall
•havana grime
•symphonic algorave
•avant-garde jazz griot
•bluegrass punk
•calypso afroswing
•choral country
•dakar boom bap
•tango illbient
•koto surf
•new orleans trance
•prog disco
•rock liquid drum and bass
•surf rock
•synthpop dark reggaeton
•drill glitch hop swing
•harpischord acid jazz
•sitar alternative r&b
•synthpop coptic
•16-bit celtic
•acoustic chicago blues
•reggaeton afro-jazz
•carnatic ambient house
•cajun symphonic afro-cuban jazz
•electro-techno
•japanese ambient house
•portuguese chill synth
•french acoustic chicago blues
•avant-garde jazz
•bluegrass
•k-pop cajun synthpop
•choral chill synth
•dakar ambient dub
•tabla jazz
•hypnagogic swamp blues
•koto polka
•new orleans samba
•prog breakbeat
•rock dance
•surf raga
•dark merengue
•dreamy trance
•glitch hop acoustic texas blues
•grunge new jack swing
•sitar afro-jazz
•16-bit acoustic chicago blues
•motown afro-jazz blues rock
•ambient house breakstep
•tabla hawaiian electro-new wave
•japanese algorave
•portuguese chillstep funk
•bedroom pop surf grunge
•tango boogie
•avant-garde jazz disco
•bluegrass bubblegum bass
•cajun new wave
•choral chanson
•dakar afrobeat
•hypnagogic shoegaze
•koto house
•new orleans house
•prog big band
•rock balkan brass band
•synthpop hawaiian dark jazz
•dreamy tango
•glitch hop 2-step
•grunge funk
•rock americana
•sitar afro-funk
•synthwave trance`,
  },
  {
    title: "Suno Help Documents (Official Suno Knowledge Base)",
    filename: "suno-help-documents.txt",
    content: `Suno Help Documents & Their Version Dates
(Edited: 06.03.2025)

Making Music:

How do I make a song?
(Edited 03.10.2025)
You can make a song in seconds using Suno!
Suno allows you to create by entering a simple description, or by entering information including lyrics, style and title. The screenshots below are from our mobile web browser version:
First, tap Create, or the Create button

Then, simply type a description in the Song Description field. There's a placeholder there already, so you can immediately tap Create and generate a song based on the placeholder, too. If you do not want lyrics, be sure to enable the Instrumental toggle!

If you use the toggle next to Custom, several new fields will appear. The Create button will be disabled until you enter Lyrics (or toggle to Instrumental), the Style of Music, and Title.
After tapping Create, two versions of your song will be generated!Note: If you prefer one over the other, use the thumbs up and down icons to help refine future results!

How long will my song be?
(05.07.2025)
Suno allows you to choose between 4 models for creating new songs, and each has a unique song duration.
v2 is the oldest available model, and allowing for songs up to 1 minute and 20 seconds
v3's maximum song length is 2 minutes
v3.5 is our default Basic (free) tier model, now with 4 minutes in the initial generation.
V4 is our current Pro and Premier model, which also provides up to 4 minutes of output in the initial generation.
To change between versions, locate the tab that defaults to v3.5 at the top right of the Create menu:

You can now use Extend to add more music to the end of your song. Click Here to learn more about Extend!

How do I make my song longer?
(10.03.2024)
Do you wish your songs had a different ending? You can make songs longer by using the Extend feature. Best of all, this can extend your maximum song length beyond 4 minutes, too!
Here's how:
From the Create or Library menu, locate the song you want to extend. Tap or click the triple-dot icon and find Extend in the menu that appears.

The next steps are written in the Lyrics field:

After entering your new lyrics, scroll down to add a title for your song extension. You can also choose specific point to extend from. When you're all set, tap Create.

After you've listened to the new parts, you tap the triple-dot icon next to your favorite extension and choose Get Whole Song to generate a full version with both parts together!

The finished product will have a Full Song tag added to it so you can easily identify the original, the extension (noted as Part 2), or the Full Song.

How do I crop a song?
(12.03.2024)
Too much at the beginning or end of your song? Pro and Premier users can now try Crop to fix it! A new dedicated editing menu has been added to our desktop web version of Suno that allows you to crop a song in addition to changing the displayed lyrics for your song.

Find a song in Library or in Create
Click the triple-dot More Actions menu button
Go to Edit and click Crop Song
Click and drag across the waveform to make a selection. You can then click and drag from either end of the selection to adjust as needed.
Click Crop Song, and new song will be added to your Library and Create views
Crop and the new Edit Details workflows are currently available while using Suno on a laptop or desktop. We are working to port these to tablet-web and mobile-web!

Can I replace a section of a song?
(12.03.2024)
Pro and Premier subscribers now have access to Replace Section, an editing feature that allows you to replace a part of your songs. While Crop is helpful to cut off the beginning or end of a song, Replace Section allows you to add or remove middle sections, change lyrics, etc. Here's an example of changing the lyrics:
From the Create or Library view, click the triple-dot More Actions menu and choose Edit and locate Replace Section

In the edit menu that appears, select Replace Section. As you click and drag to highlight the section you'd like to replace, the original lyrics are highlighted on the right, and added to the Lyrics box on the left.

You can modify the lyrics to the left, then click Recreate Section where you would normally find Create. The menu that appears next will confirm your changes.

After clicking Confirm, two new versions are created. Listen to both versions, then select the one you prefer!

After selecting you choice, Suno will create a new Whole Song including the updated section. These are tagged as Section and Full Song for easy identification.

Curious what this ended up sounding like? Click here to listen to the final version!

How do I use my own lyrics?
(Edited 10.03.2024)
Want to take your songs to the next level? In addition to prompting with a song description, you can use your own lyrics while creating songs in Suno.
Go to the Create tab and look for the Custom toggle. While Custom is off, the only text box is the Song Description field.

With Custom enabled, a new field for Lyrics will appear, with Style of Music and Title appearing below:

You can also use the button to Make Random Lyrics, then keep or modify the lyrics, style, and title before creating!
Worried about who owns your lyrics? Regardless of which version of Suno you use, you retain all ownership and rights to any original lyrics you input into Suno.

How do I download my songs?
(Edited 10.03.2024)
Suno allows you to download your songs as audio or video files so you can share with anyone, post videos to socials, or save a backup copy for yourself.
From your Library, tap the triple-dot icon next to the song you want to download. If you have a Basic plan, you will find Download Audio (mp3) or Download Video (m4a). With Pro or Premier plans, you also have the ability to download wav files in addition to mp3 or m4a files.

If you want to download the song currently in the Music Player, tap the triple-dot icon then tap Download to see your download options:

How do I download my songs?
(Edited 10.03.2024)
Suno allows you to download your songs as audio or video files so you can share with anyone, post videos to socials, or save a backup copy for yourself.
From your Library, tap the triple-dot icon next to the song you want to download. If you have a Basic plan, you will find Download Audio (mp3) or Download Video (m4a). With Pro or Premier plans, you also have the ability to download wav files in addition to mp3 or m4a files.

If you want to download the song currently in the Music Player, tap the triple-dot icon then tap Download to see your download options:

Can I change the voice or lyrics in my song?
(Edited 10.03.2024)
This isn't as easy as it sounds!
Suno currently outputs your song as one audio file containing all music and words (or just music, in the case of an instrumental). In this way, you can't really change the voice or lyrics in that version of your song.
One way to change up the voice, lyrics, or both, is to use the Reuse Prompt function. You can do this with any song in your library; just find the triple-dot icon next to the song you want to remake and choose Reuse Prompt.

This will automatically fill in all of the same details you had previously, but will also allow you to make changes before creating a new version. From here, you can edit Lyrics, Style of Music, and even the Title so you can easily identify each version you make with Reuse Prompt.

You can also change the ending of your song using the Extend function. This replaces the entire ending (music and lyrics) and allows you to decide where you want the original version to end and the new part begin. Check out this link for details!
Our team is exploring new options to edit your songs, including the ability to edit more than just the end and keep the song you like rather than getting something completely new. We can't wait to bring you more flexibility soon!

Can I separate the vocals and instruments from my songs?
(Edited 10.03.2024)
Pro and Premier users now have access to Stems! This separates vocals from the instruments in your song.
Go to Library or Create and tap the triple dot icon to the right of the song of your choice to find Get Stems

Suno will create two new songs, a Vocal version and an Instrumental version and also add a tag to identify them each as a Stem

Keep in mind, this is v1! This version works by separating a finished song rather than separating during the creation phase, so it may not sound perfect. Stems are just one way Suno is giving you more flexibility and control with the songs you make!

Will my song appear on the Suno home page?
(Edited 10.03.2024)
Songs are private by default, but there's just one quick step to change that!
From your Library, tap the triple-dot icon to the right of the track you want to chang

Under Visibility, the highlighted preference is set to Link Only. Tap Public, and your song will now be on your public profile, available to search, and potentially in featured playlists on our home page!

You can change the visibility of your songs at any time. Only songs set to Public will be eligible to appear in curated playlists or the new music area. Check out some of the featured playlists to see what's popular in the Suno community!

What does the version number mean?
(Edited 09.11.2025)
Have you ever wondered what that dropdown in at the top right of your Create menu means?

That's the model you're using to generate songs in Suno! You can try out the different options and hear the difference in how the songs are made. Pro and Premier subscribers get early access to newer models, so be sure to check out your options in the dropdown menu!What's being deprecated:
v2 and v3 models—No longer available for free users
Remaster v4—Deprecated for all users

What does Upload Audio do?
(Edited 04.03.2025)
There's a new way to make music in Suno, and it starts with your sounds!
Upload Audio allows you to turn any sound into music. Whether you've recorded a melody or you hear a sound that could be your next beat, Suno can bring your idea to life in just a few short steps. Here's what it looks like in a mobile web browser:
Tap Create, and Upload Audio will be located at the top center

The Upload window will allow you import a file from your device or record a new audio clip between 6 and 60 seconds (up to 120 seconds for Pro/Premier users)

In this case, we chose My Device and selected a 4-bar drum loop that we created previously

An image was generated based on the loop name, so we've changed the title and generated new album art using the prompt "the challenge of climbing a mountain"

With the uploaded file, new title, and new album art, we tap Continue and agree to the terms stating that we own the material

With the loop uploaded, we can now visit our Library, choose Extend, and build a new instrumental track. With Instrumental enabled, we can set the style of music, the title, and the point to extend from. We just want to use the drums as an intro, so we're extending from the six second mark.

After tapping Create, two new instrumentals are generated and tagged as Part 2. You'll also note the original is tagged as Uploaded

How do I delete a song?
(Edited 10.03.2024)
Too many songs in your Library? You can move them to trash and permanently delete them as needed!
Start by visiting your Library or Create menu and tap the triple-dot icon next to the song of your choice. Scroll all the way down to find Move to Trash

If you need to access the songs in Trash, go to your Library and find the icon at the top right of the page

Tapping the icon will open the Trash view

Tap the triple-dot icon and the menu will provide options to Restore to Library or Delete Permanently. If you choose to delete, a warning will appear as a reminder that the action cannot be undone!

How do I share my music?
(Edited 10.03.2024)
There are several ways to share your music with friends and new listeners alike!
By default, newly created songs are set to Private/Link Only. This means the songs are not publicly displayed on your profile, or featured on the Suno home page. You can still share a link to these songs, but another person can only see it if they have the direct link.
In the Library, locate the Copy Link button for the song you wish to share

Alternatively, tap the triple-dot icon, then choose one of the Share options

To boost exposure, change the Visibility from Link Only to Public. This will allow your music to be featured on our home page and in any playlists created by Suno or other users!
If you're looking to share music beyond your normal social channels, try the Suno Discord server- you can find an invite button at the footer of this knowledge base! You'll find tons of like-minded creators, places to showcase your music, and even enter community-driven contests!

What is a Cover?
(Edited 12.03.2024)
Many popular songs are actually covers, but what does that mean?
A Cover is a new version of a song, made by someone other than the original artist. The original writer is always recognized as such, but there are occasions when a cover becomes more popular than the original! These tend to be made in an updated style, performed by a popular artist, or part of a viral trend.
In Suno, we've introduced Covers as a way for you to transform the style of an existing song while keeping the melody. This feature is in Beta, and currently only available for Pro and Premier users.
A few quick notes:
You can only use this feature for songs you created. It will not be available for you to use on another person's work.
This is a feature in progress, so we don't expect it to be perfect! It may take a few tries to get it just right.
Since we know you might have mixed results, the first batch of generations will be free (zero credits)!
How to use covers:
Visit your Library and find the song you'd like to cover
Click the triple-dot (More Actions) icon and hover over Create to find Cover Song
Add a new song style in Style of Music, update the title if needed, then click Create
More info at our blog here!

How do I exclude elements of a song?
(Edited 12.03.2024)
Exclude Styles is now available in Early Access Beta for Pro and Premier subscribers!
We generate songs by using descriptions which can include genres, specific instruments, voice styles, and more. What if there's something you don't want? This is the perfect use for Exclude Styles.
Here's how it works:
Go to Create and toggle Custom to the On position to expose Exclude Styles

This will open a new text box for Exclude Styles directly below Style of Music

In example below, the prompt includes Male Vocals, while Female Vocals is noted in the Exclude Styles menu:

Tip: Use the thumbs up and thumbs down icons to like or dislike the tracks you made with Exclude Styles; this helps us give you better results!

Does Suno moderate songs?
(Edited 12.03.2024)
We support a welcoming community for anyone to make music, but inappropriate content may get flagged before you can generate a song.
At the moment, songs you generate are set to Link Only by default, and you can toggle them to Public at any time. By changing your songs to Public, they will appear in your public profile and can be featured in playlists on the Suno homepage. This is great to help you gain exposure and share your music with new audiences, but we still want to make sure the homepage is friendly for any listener.
While attempting to create music, your songs may not generate if they include:
The names of well known artists or people
Copyrighted or trademarked terms
Derogatory or defamatory terms
Excessive profanity
Other inappropriate topics or phrases
Some songs may not get flagged, but the community will alert us if posted material violates our Terms of Service or contains any of the points mentioned above. Moderation may include preventing a song from being generated, a team member asking for a song to be switched to Link Only, or the material being removed without warning. Similarly, Suno will follow DMCA guidelines for copyrighted material flagged by the original owner. For more details, please view our Terms of Service.
If you're unsure why certain content was flagged, feel free to reach our team at support@suno.com.

What are Personas?
(Edited 01.03.2025)
Do you want to capture the vibe of one of your songs, and use it to make more great music? If so, Personas will help you get there!
With Personas, you can save the essence of a song—its vocals, style, etc., and recall it for new songs whenever you need it!
Create a Persona:
Find a song you love, then click the triple-dot More Actions icon
Choose Create > Make Persona
The first message will let you know that Personas are public by default; if you don't want other users seeing your persona, just toggle to private!
In the Create a Persona menu, you can:
Name the Persona
Generate or upload an avatar
Add a description
At the top, you will also find the original song in which the persona is based on.
You can locate your Personas or create a new Persona in your Library; look for the Personas tab, or visit here for a direct link: https://suno.com/me/personas

Using Personas After Creating
After you've made personas, you can access them any time you are using Custom mode to generate a new song. Just look for the Personas area directly above the Title field, click to show your options, and choose the Persona you want to use. The style details for the Persona will automatically populate in Style of Music.

Want to see a Persona in the wild? Click this link to see an example of a song created with a Persona. If the persona is public, it will be directly to the right of the Display Name.

Can Remaster clean up my older songs?
(Edited 02.03.2025)
Yes! Along with Suno's v4 model, a new tool called Remaster can do just that!
Remaster works with any of the songs you've made in Suno. When viewing your song in the Create menu or the Library, tap the triple-dot More Actions menu and locate Create, then find Remaster. This will generate two different remastered versions to listen to!
Try Remaster with any song you made in Suno; you can even Remaster a previously Remastered version and you will hear even more differences in the overall sound of your mix. Remember to give the thumbs up to the tracks you like most (and a thumbs down to those you don't) to help refine future results!

Updating a Version 3.5 Persona for Use in Version 4.5 
(Edited 06.06.2025)

While we’re always excited to release new things, it’s common to hear “but what about this old thing I like a lot?”. While I personally make personas specific to each model, here’s a quick trick to get your v3.5 persona ready for use in v4.5:

Find an existing v3.5 persona song in your library, and open it in the new Song Editor.
Add a fade, which will trigger an update to your clip to be compatible with v4.5.
After saving your new clip (the old persona song with the new fade), create a new persona from the edited clip!

This should give you a more consistent output with your old persona within our newest model. We’re still working on Personas, so we’ll keep you updated as we continue to make progress. Have fun, and thanks for making music with Suno! 

Suno V4—What's New?
(Edited 05.07.2025)
Now available for Pro and Premier users, this model delivers cleaner audio, sharper lyrics, and more dynamic song structures. Here's a quick breakdown of everything you'll see and hear with v4:

New Features
Remaster: Enhance any of your songs made in Suno, made with any model!
New Lyrics Model: Choose between Classic and ReMi, a newly designed model with some edgier results
Updated Cover Art: More creative, cleaner, and inspired designs

Upgrades powered by v4:
Covers: Reimagine your original songs in new styles
Personas: Capture a track’s vibe and carry it into future projects

What is ReMi?
(Edited 02.03.2025)
ReMi (pronounced "ray me") is our latest lyric generating model, available in Beta via Suno's Custom mode on mobile/desktop web browsers.
What's with the name? If you've ever heard someone sing a musical scale using Do Re Mi Fa Sol La Ti Do, you've heard of solfège—a system for teaching pitch in western music. Though the origin of how we landed on ReMi remains lore, it makes perfect sense that our lyric model includes this nod to music in the name!
Is it actually different than before? Yes! You can still choose to generate lyrics with our classic model, but ReMi will give you very different creative results. You may find the lyrics a little edgier, too.
How do I access ReMi?
In the Create menu, ensure Custom mode is enabled.
In the Lyrics field, click Write with Suno. In the field that appears, write a description of the lyrics or topic you want to generate.
The dropdown menu on the right side will allow you to choose ReMi or the Classic model. Choose your lyrics model, then click Write Lyrics.

Remember: you don't have to keep generated lyrics exactly as they are. Try editing some lines, adding lyrics, or moving around certain phrases. You can change up as much as you want before making your song!

What are Workspaces?
(Edited 03.03.2025)
Workspaces are a great way to manage your music the way you want to! Unlike handling your tracks in the Library, Workspaces can be found in the Create menu. Here are a few uses for Workspaces:
Organize while creating: In the Create menu, you can find Workspace above the Create button. Click on My Workspace to show a menu of available workspaces, or type in the empty box and hit enter to create a new workspace.
Organizing your Edits: If you love using Extend, try creating a Workspace for all of those Extends to land in one place.
Batch your favorites: From your Library, you can Shift+click a group, or Command+click to select several songs, then choose the More Actions menu and select Move to Workspace
Pro Tip: Use the Filters button to show only the content you wish to see. For example, click Public to only see the songs that are set to Public!

What is Lyrics Co-Writing?
(Edited 04.03.2025)
Lyrics Co-Writing is a feature that allows you to rewrite, refine, and remix your lyrics line by line- without copy/pasting or starting from scratch. Whether you're adjusting a single bar or experimenting with new phrasing, this tool makes it easier than ever to test variations, tweak your lines, and craft the perfect lyrics, all within Suno’s interface.
How Does It Work? Using Lyrics Co-Writing is simple:
In the Create menu, Select the By Line button above the lyrics field to enable Co-Writing Mode.
Enter your ideas in the suggestion field on the left and click Write Here
Need to modify? Highlight a lyric line—the Write Here button will change to Rewrite, allowing you to modify that specific section.
Once finished, select the Save button at the bottom and you are ready to create!

Song Radio feature

Song Radio shows other similar songs by the genre tags that you used, and can create a new playlist or queue for you to listen to.

Suno Model Timeline & Information
(Edited 05.08.2025)
Suno launched music creation via Discord in 2023, moving to direct in suno.com later that year. Here's a quick guide to Suno models:

V2 Released Fall 2023, max generation 1min, 20 sec
V3 Released Spring 2024, updated 2 min generations
V3.5 Released Summer 2024, better song structure, max 4 min first generation, extend up to two minutes per extend
V4 Released November 2024, improved vocal quality, max 4 min first generation, plus Extend, Cover, and Persona
V4.5 Released May 2025, max 8 minute first generation, improved prompt adherence, smarter style mashups, etc. More info here
V4.5+ Released July 2025, introduces more creative rhythms, better harmonies, better support for Covers and Personas, and three ways to co-create with Suno.
V5.0 Released September 2025, superior audio quality, authentic vocals.

Artist Update:

Why was my song short?
By DAViD
9/29/25, 11:05 AM

Question: I thought the song would be longer—why did it stop early?

Answer: Suno songs don’t always reach the full maximum duration. Depending on the features and inputs you’re using, your song may be shorter than expected—even if everything is working as intended.

What Affects Song Duration?

Several factors can reduce the final length of a song:
Shorter lyrical inputs often lead to shorter musical outputs, since the model has less content to structure around
Slider adjustments (especially when pushed higher than default) can shorten the generation window
Using features such as Persona, Cover, or Inspo (some of the generation time is reserved for the audio clip)
Uploading your own audio or instrumental

Each of these uses a portion of the model’s available generation window, leaving less time for the rest of the music.

Tips:
Including bracketed instrumental breaks can help to lengthen a track.
Don’t be surprised if songs generated with Persona, Cover, Inspo, Upload, Sliders, or short input are shorter than standard tracks
If you’d like to build out a longer version of an already generated song, try running Extend again on the output
When writing prompts, aim for full-length lyrics and give clear structural guidance for more consistent song length. Keep in mind, if you do this when using some features then it’s more likely to get cut off, as mentioned above. This isn’t a bug—it’s a natural result of how different features allocate time during generation.

Add Instrumental Breaks

Another way to naturally lengthen your songs is by including instrumental sections in your lyrics between the parts. You can do this by adding bracketed directions (e.g., [instrumental break] after your verse and before your chorus). This signals the model to create space for music without vocals, often resulting in fuller and longer generations.

Feel free to share your track in the┃tech-prompt-talk channel if you’re unsure what may have shortened it—we’re happy to help take a look!

Tips & Tricks for Using the New Model Version 5 & Getting Started

By DAViD
9/30/25, 5:27 PM
Hey Suno community! 👋

First off, a huge thank you to all of you who’ve been jumping in and having fun with the new v5 model! The energy and creativity have been amazing to see. We wanted to share some helpful practices we’ve learned while testing the new model:

When Testing the New Model:
Ease into Style of Music:
When beginning, start by adding one or two genre tags to the Style of Music and keep your lyric structures simple.
Build gradually:
Layer in more complex text, add bracketed guidance [meta tags] in the lyrical field to help guide your song’s direction, and slowly expand the Style of Music field—just one or two tags at a time.
Refine with exclusions:
Use exclude tags to push away areas you don’t want.
Explore features:
Covers, Persona, Inspo, Extend, Replace sections—these can all help shape results.

Important to Know:
Testing waters:
Keep in mind that prompts which worked well with earlier models may not translate the same way with the new model. Treat it as fresh territory—experiment, adjust, and see what resonates.
Use sliders carefully!
When using sliders, tweak them one at a time. Don’t jump above 50% immediately—adjust, test, and roll back or forward carefully.
If the results still don’t feel right, reset the slider back to default with a double-click and try generating again without sliders.
Songs cut short?
Shorter lyrical inputs can result in this. Some features (Cover, Inspo, Persona) may reduce the length of the generated song. This isn’t a bug—it’s a natural result of how different features allocate time during generation.
Inspo (1–4 songs):
Inspo works best when using between one and four songs. We encourage you to be very selective (up to four) if you’re using playlists with this feature.

Did You Know…
Drag & Drop Remix/Inspo:
You can now drag and drop directly into your Create panel from your workspace song list. Select and drag your song—two options will appear:
Drop here to Remix
Drop here to use as Inspiration
With Inspiration, you can drag and drop up to four songs as reference.
New to Studio? When opening Suno Studio, you’ll see a Learn button in the top right to guide you through first-step practices.
Feedback: suno.com/feedback is our preferred method for surfacing bugs, feature requests, and any other feedback. Reach out as often as you like—we’d love to hear from you!

We’ll keep sharing more helpful tips & tricks to help you make the most of your experience using Suno.

Hope you have a great day making awesome jams!

Suno Studio is LIVE

Hey @everyone 👋,

We just launched Suno Studio—and it’s a game-changer. This is the creative workspace you’ve been waiting for: built for real experimentation, fast iteration, and pure fun.

Here’s what you can do in Studio:
Start with any audio → Upload samples, pull from your Suno library, or break things down into stems.
Create infinite stem variations → Instantly generate vocals, drums, synths, and more that flow with your audio.
Edit in a multitrack timeline → Arrange, layer, and refine with precision. Control BPM, volume, pitch, and more.
Export everything → Send stems out as audio or MIDI and pick up right where you left off in your DAW.

Whether you’re starting fresh with a prompt or building on something you’ve already made, Studio gives you the freedom to push your sound further—with fewer barriers and more ways to play.

To learn more, click Learn at the top right when you open Studio. 

Studio is available now for Premier subscribers. You can find information about our plan tiers here.

And as always, please share your thoughts and feedback with us at suno.com/feedback or here in Discord: ⁠@studio-feedback

v5 IS HERE

Hey @everyone 👋,

Everything changes today. The world’s best music model is now in your hands.

What you're getting with v5:
The clearest audio we've ever produced
Vocals that sound genuinely human
Way more creative control over every element
Better genre understanding and mixing

But here's the best part: v5 isn't just about better music today. It's the breakthrough technology that powers everything we're building next, starting with Suno Studio for Premier users. And this is just the beginning.

Drop your first v5 creations—we'll be listening to everything and featuring our favorites.

And as always, please feel free to submit feedback to us via suno.com/feedback

New Feature: Hooks!

Hey all! Over the next few days we’ll be rolling out Hooks: a new, short-form music video format that brings your Suno music to life and gives creators a new platform to tell stories. 

Try creating a hook and share in our new Discord hannel: @hooks-showcase

We can’t wait to see the Hooks you create! And as always, feel free to submit feedback at suno.com/feedback!

Suno Radio is LIVE!

Hey @everyone! We just launched Suno Radio—a 24/7 live station made entirely from songs being created in real time by the Suno community.

🎧 Listen together
💬 Chat with others
🌊 Vote to influence what plays next

Tune in now → https://suno.com/live-radio

Artist Profiles & Blocking Update
(Edited 07.01.2025)

Artist Profiles are now available for suno.com users!
🔁 You can now reorder the sections on your profile.
📌 You can now pin up to 10 songs.
🖼️ You can add a cover photo to your profile.
🏷️ You can pick up to 5 genres to display on your profile.
🔗 You can add your social links to your profile.
Miss the old view? Just hit “See More” in the songs sections!

Another part of this update that deserves its own line is user-level blocking. 
Beyond just blocking comments, you can now block users from viewing your profile.
Visit the page of the user, then click the (…) More Actions button, then select Block.

New feature just dropped—Video Song Art
(Edited 04.21.2025)

You can now upload 10-second looping videos as your song art. Just head to ‘Song Details’ in your library, upload a video, and hit save to publish. Plays on web and mobile.

What is included in Suno's Artist Update?
(Edited 06.03.2025)

Pro and Premier subscribers have even more creative options for making music, including:

Upgraded Song Editor: Reorder, rewrite, and remake your track section by section—right from the waveform.
Stem Extraction: Split your track into 8 clean stems. Vocals, drums, bass, and more—ready to preview and download.
Extended Uploads: Upload full songs(up to 8 min) and start creating from your own sound, whether it’s a complete track or a guitar riff.
Creative Sliders: Choose how weird, structured, or reference-driven your generations get—with three new controls that shape output your way.

How to Use: Creative Sliders
(Edited 06.03.2025)
Want to add some flavor to your tracks? Try Creative Sliders while making music in Custom mode:

Weirdness goes from Safe to Chaos, where 50% is the "normal" expected result.
Style Influence lets you choose how close you stay to your style input from Loose to Strong.

If you're using an Audio Upload, you'll also get a third slider for Audio Influence!

How to Use: Audio Uploads
(Edited 05.31.2025)
Audio uploads can be an integral process of creating in Suno. Whether you've recorded a rough demo and want to instantly bring a song to life, or heard something interesting on a walk and want to remember it in a special way, audio uploads can transform any moment into a song.
Creators on the Basic (free) plan can upload up to 60 seconds of audio, then Extend, Cover, etc.
Subscribers with Pro or Premier plans can now upload up to 8 minutes, allowing you to upload full songs, rather than just parts.
In the Create page, the Audio Upload button is located directly next to the Create button:

Click the button to record or add an existing audio file. The audio will be added to your library so you can create something new with it at any time!

How to Use: Song Editor
(Edited 05.31.2025)
After you create a song in Suno, there's still plenty you can do! Here's a look at the new song editor:

Throughout the editor, you will see some familiar areas like the lyric field and a timeline of your song. You may also notice the song tempo at the bottom, and a new icon at the top right to get stems.
For now, let's check out some of the features that make editing easier than ever:

In the bottom corner of the first and last sections of your song, you'll find Fade In and Fade Out icons. Click the icon one time to create a fade, hover over to highlight the faded area, and click and drag to make your fade longer or shorter!
In the example image above, you'll also notice that the first section in yellow is highlighted. Hover over the section name to see the grab tool, then click and drag to move the section to another part of the song! This can be great for swapping verses, etc.
Below the highlighted section is an orange button: this one is Quick Replace; your way to instantly audition a new version of the selected section.
Above the two yellow sections, there is a + icon. Click once to create a new section between the two sections. Below is an example after moving the previously highlighted section, then clicking + to start a new section:

Click the button below the new space to create your new section, or use the lyrics field at the left of the Edit Menu to write your new lyrics:

At the bottom left, you can adjust the number of beats in the section to be added, then write lyrics to fit the section. After, click Create Section. You can preview two different versions, and Commit to add it to your song, or Regenerate to try with something new.

One more thing for now: the More Actions button! You may have noticed the (...) icon at the bottom of the timeline, any time you click within or highlight a section. Click this to edit details like section name and color, and perform actions like Split or Crop a section!

Full feature details can be found below:
Replace a Section
Select a clip or highlight a region of the track.
Choose “Replace” from the left panel or click the Quick Replace button.
Add a prompt (e.g. “Make this section sound dreamier”) or use the default behavior.
Preview alternate versions in the Edits Library on the right.
Click Generate More to explore additional options.
Fine-tune the transition between the original and the new version by dragging the boundary line on the waveform.
Edit Lyrics
Highlight a region you want to update.
In the left panel, select Edit Lyrics.
Update the lyrics in the Replace Lyrics box.
Click Replace Section to regenerate the audio with the new lyrics.
Extend the Song
Click the + icon at the far right of the track.
Enter a prompt to steer the extension, or use Quick Extend for a seamless continuation.
Crop a Section
Highlight a region of the track to remove.
Click Remove in the toolbar or press the Delete key.
Fade In / Fade Out
Add fades by clicking and dragging from the top-left (fade in) or top-right (fade out) corners of any audio clip.

How to use: Stem Extraction
(Edited 05.31.2025)
Want to isolate individual parts of your song? Stem Extraction helps you do just that!
From your Library or within a Workspace, click the More Actions (...) icon and hover over Get Stems to see the original option (Vocals+Instrumental), or the new 12 track option to isolate each part of the song!

If you're already working on a song in the Song Editor, the Get Stems icon is at the top right:

Next, choose Extract Stems and Suno will break out all of the sounds in the song:

Here's an example of the finished process, where you can Download any individual stem, Download All, Regenerate, or listen to either version, including the ability to solo or mute any stem during playback:

Remix & Attribution

Remix FAQ's
(Edited 05.22.2025)
What is a Remix?
In Suno, the term Remix encompasses four workflows: Cover, Extend, Reuse, and Speed. For example, if another creator has Remix enabled for their track, you can make your own Cover version, and attribution to the original displayed alongside your new track!
Can I control which songs from my library can be Remixed?
Of course! You can enable or disable Remix on any of your songs at any time! Go to More Actions (...), then find Visibility & Permissions and use the toggle next to Allow Remixes
What happens if someone uses my song?
No matter how many times your song is Remixed, each version will lead back to your original. When listening to someone else's version, there's a visual that is clickable back to your original work. If someone covers their version, your original work can still be traced back to. Additionally, you'll be able to view all of the remixes of your song in the right sidebar!
Who owns the Remixed version of my song?
In a perfect world, the people who use Remix see this as social and collaborative, and welcome the diversity that will come with allowing your song to be used as inspiration. That said, remixes are not eligible for commercial use.
For example, if Creator A makes the original song and Creator B made a cover of the song, Creator B may not know if those lyrics were written or generated, and thus shouldn't attempt to monetize something they don't own. Rather than ownership, it might be helpful to think about who has commercial use rights to the material. In this case, only the original work would be eligible.
Are Remixes eligible for commercial use?
If you remix someone else's song, your version is not eligible for commercial use. If someone remixes your song, their version is not eligible for commercial use. In both cases only the original is eligible for commercial use if it was made while subscribed.
If you remix your own song that was made while subscribed, and your remix was made while subscribed, then that new version will be eligible for commercial use.

Will I get attribution when someone Remixes my song?
(Edited 05.22.2025)

Yes! Any time someone makes their own Remix, your original version is also displayed so the listener has easy access to the original, and they can identify who made the original! Looking at a song page for a cover, the original song is shown directly under the timestamp.

How do I access Remix?
(Edited 05.21.2025)

Remix is now available in the Web version of Suno. These features can also be found on iOS, with more coming to Android soon!

In our Web version, you can find Remix at the top of the More Actions (...) menu.

If you are remixing someone else's music, it will look like black text on a white bar background.

For your own songs, you'll see Remix and Edit options together, showing as a black bar with white text.

Beyond the More Actions, you'll see the Remix icon at the bottom of the right sidebar. If you click the number of remixes, you can easily view all versions!

As a reminder, Remix utilizes four functions:
Cover
Extend
Reuse
Speed

You can remix tracks across Suno—not just your own.
Tap More Actions (...) next to a song, hit Remix, and choose to Cover, Extend, or Reuse Prompt to make it yours.
You’ll be able to see every remix made from a track—so no one loses sight of the source material. 

If you Remix someone else's song, it does not include commercial use rights. Similarly, if someone Remixes your song, they do not have commercial use rights to their version of your work. If you Remix your own, however, you're good to go!

Want full control? Toggle Remix permissions on or off anytime.
One more thing! While Remix is new, you'll find examples on the homepage, making it even easier to access songs you can Remix.

How do I enable or disable Remixes?
(Edited 05.21.2025)
Remix uses the following features: 
Cover
Extend
Reuse Prompt
Adjust Speed.

When using Suno in a web browser, Remix is the first section of the More Actions (...) menu on any enabled song.

By default, any songs made before May 21, 2025 are set with Remix disabled.

All newly created songs will have Remix enabled, but your songs will still be set to link-only. This allows you to choose who can listen to and remix your song, and making your song Public also means more people can find and remix your song.

You can enable and disable the Remix feature for any of your songs in the Visibility and Permissions section of the More Actions (...) menu.

Version 4.5

What's new in V4.5
(Edited 05.08.2025)

The model, version 4.5, was officially launched to Pro and Premier users on May 1, 2025. 

In this released version, you'll get:
Expanded genres & smarter mashups:
Way more genre options—and v4.5 understands them more accurately than ever. Blends like midwest emo + neosoul or EDM + folk come together seamlessly.
Enhanced voices:
Vocals now hit harder—with more depth, emotion, and range. From intimate whispers to full-on power hooks, v4.5 delivers with feeling.
More complex, textured sound:
v4.5 picks up the subtleties that make your music shine—layered instruments, tone shifts, and sonic details with depth. Prompts like “leaf textures” or “melodic whistling” now come through with clarity and dimension
Better prompt adherence:
Your words hit harder. Mood, vibe, instruments, and detail are captured with precision—so what you imagine is what you hear.
Prompt enhancement helper:
Drop in a few tags or a rough idea, hit Enhance, and get a rich, fully-formed style prompt you can roll with or remix.
Upgraded Covers + Personas:
Covers hold onto more melodic detail. Genre switching feels seamless. Personas better preserve the vibe and character of your track—and now…
Covers + Personas can be combined:
Remix voice, structure, and style all at once. It’s a whole new way to create.
Extended song length:
Previously 4 minutes, now create up to 8 minutes without using Extend.
Improved audio:
Fuller, more balanced mixes with reduced shimmer and degradation—everything sounds better.

Creative Prompt Boosting in V4.5
(Edited 05.06.2025)

Want to quickly take your prompts to the next level? There's a magic button in v4.5 that can do just that!

Type your style prompt then tap the icon at the top right to give your prompt a creative boost

Here's an example of before the boost:
An ambient rock song, heavy guitar chords, intricate lead lines

And after:
Ambient rock textures unfold with lush synth pads and reverb-soaked atmospheres. Heavy, sustained guitar chords anchor each section, contrasted by intricately woven lead guitar lines that cascade throughout. Drums remain restrained, supporting airy transitions and dynamic builds.

Want to hear it for yourself? Check out two different examples, here and here!

Create in V4.5: Better Prompts in Lyrics
(Edited 05.03.2025)

Our latest model brings tons of great changes, including better prompts in the Lyrics box. If you use the Style field to give genre-specific information, try adding more context for your songs directly in the Lyrics box.

Create in V4.5: Detailed Style Instructions
(Edited 05.03.2025)
One of the many benefits of the new 4.5 model is the ability to provide more detailed style instructions. In previous models, you would want to prioritize certain genre and style details, but your instructions can now include a more conversational prompt.

Before, you might get best results using something like: "deep house, emotional, melodic"

Now, you can write something like: "Create a melodic, emotional deep house song with organic textures and hypnotic rhythms, Begin with soft ambient layers, natural sounds, and a deep, steady groove, Build gradually with flowing melodic synths, warm basslines, and intricate, subtle percussion"

Version 4.5+

Add Vocals, Add Instrumentals, and Inspire
(Edited 07.17.2025)
Hello everyone—introducing v4.5+ model and three new ways to co-create with Suno.

This v4.5+ model will do its best to surprise you, to take your ideas and bring them to life in ways that make you smile, and to bring you goosebumps:
More creative rhythms: Less repetitive; more variety, especially in metal/pop punk.
Better harmonies: More spontaneous and complex vocal arrangements.
Better support for Covers and Personas.

🧑‍🎤 Add Vocals:
Start with an instrumental, either using a Suno instrumental or using a stem, and transform it into a full song with lyrics. Experiment with different lyrics that best match the vibe of your song, seamlessly integrating vocals on top of your instrumentals. 

🥁 Add Instrumental:
Turn your voice into a full production. Upload a voice recording or use a vocal stem to start. Then add an instrumental underneath the recording to bring your melody to life.

💭 Inspire (“Inspo”):
Guide the sound with your playlists. Click “Inspo” to make new tracks that capture the vibe of your favorite songs. Only songs you've created will shape the sound. If a playlist contains songs you didn't create, those songs will be ignored.

Add Vocals
(Edited 08.2025)

Turn an instrumental idea into a full song by adding a vocal

What It Does:
Upload an instrumental, generate one using the Instrumental toggle in the create form, or use stems to create one from an existing song
Add Vocals will layer on a custom vocal based on lyrics you provide
Great for producers looking to test toplines or vocalists looking to spark collaboration
Where to Find It:
The Add Vocals feature is accessible only for uploaded tracks or generated instrumentals.

To use this feature:
Navigate to your Library or Workspaces
On a valid song, click the (...) More Actions menu
Select Add Vocals from the remix dropdown menu
Input your lyrics and click Create
Note: This beta feature is currently available exclusively to Pro and Premier users.
Tips & Tricks:
Experiment with adjusting the ‘Audio Strength’ slider in advanced options—it will determine how much the new song adheres to the old instrumental.
For best results, make the text in the style box describe the instrumental+vocal you want to hear out the other side. This might involve describing the existing instrumental as best you can.

Inspire
(Edited 08.2025)

Create a new song in the style of your favorite playlist

What It Does:

Inspire lets you generate a brand-new track in the style of a playlist of your music.

Create a playlist of songs you’ve made and add it as an “Inspo” at generation time. Suno will figure out what makes them tick (mood, tempo, instrumentation, etc.) and channel it into a brand-new composition according to your lyrics and style description.

Accessing the Feature:

There are two ways to utilize this feature:
From the Create Page (Custom Mode):
Navigate to the Create page
Select custom mode
Locate the +Inspo button situated directly above the lyrics box on the right side of the creation form.
Choose a playlist containing at least one of your previously created songs.
From Any Playlist:
Find the Inspire button positioned at the top of any playlist.

Tips & Tricks

For the most control over the generation, stick to short playlists of 3-5 songs.

Version 5.0

Introducing v5
(Edited 09.2025)

v5 is officially here and available to our Pro and Premier users. Suno v5 represents our most significant technological leap yet:

Intelligent Composition Architecture: 
v5 maintains flawless structural coherence across any format—from punchy 30-second hooks to expansive 8-minute epics. Every section flows naturally into the next, with professional transitions and dynamic progression.
Adaptive Creative Intelligence: 
The system learns your style preferences and adjusts in real-time, offering suggestions that align with your creative vision while pushing boundaries when you want to explore.
Streamlined Creative Workflow: 
Redesigned interface eliminates friction between idea and execution. Complex operations now happen with single actions, making professional production accessible to creators at every level.
Persistent Voice & Instrument Memory: 
Characters and instrumental signatures remain consistent throughout your project. Build layered arrangements where each element maintains its unique identity across multiple generations.
Professional Control Suite: 
Access granular parameters for tempo, key, dynamics, and arrangement without overwhelming complexity. Fine-tune every aspect or let v5 handle the technical details.
Zero-Compromise Performance: 
Generate quality tracks in seconds, not minutes. v5 delivers 10x faster processing while producing significantly higher quality output than any previous version.
Intelligent Arrangement Engine: 
Automatically structures your composition with verses, choruses, bridges, and outros that make musical sense. Or take manual control and craft unconventional structures that break the rules.

Remaster
(Edited 09.2025)

The Remaster feature allows you to create subtle variations of a clip, giving you more control over the final sound. It can be accessed from the Create menu.

Remaster is especially useful when you’re happy with the structure, lyrics, and performance of your track but want to refine how it sounds. You can use it to improve the overall sound quality, adjust the mix and balance of instruments and vocals, experiment with different sonic textures while keeping the same song, or even enhance the clarity and pronunciation in the vocals.

When you select Remaster on a song, you’ll see controls for the Model selector and Variation strength. Starting in V5, Remaster includes control over the level of variation, giving you more flexibility in how closely the new clip matches the original.

Variation strength options:

Starting in V5, when using Remaster, you can choose the Variation strength to control how much the output differs from the original:
Subtle – Very close to the original; only small acoustic and production details are changed.
Normal (default) – Keeps duration and style the same while adding slight variations to musical details.
High – Creates more noticeable differences, including possible changes to musical elements and vocals.

Here are some practical examples of when to use each Variation strength:
Subtle → Use this if you already like the track but want a slightly cleaner mix, smoother balance, or clearer pronunciation.
Normal → Choose this if you’d like the track to stay true to the original but with just enough variation to feel refreshed.
High → Select this if you want to experiment with noticeable twists, such as a new vocal tone, different instrument balance, or added creative details.

How Remaster and Cover are related

Both Cover and Remaster generate variations of a clip, but the type and scale of changes are different:

Cover is designed for significant transformations. Use it when you want to change:
The vocalist,
Musical style,
Timing, or
Specific musical elements.

Remaster is best for subtle adjustments where the core structure, lyrics, and arrangement remain the same. It focuses on mix and audio production details such as:
Instrument balance
Audio effects
Sonic character and polish

Note: Remaster is not intended for changing lyrics or drastically altering the musical style.

Hooks

New feature: Hooks
(Edited 09.2025)

Hooks combines your music and videos into short-form content to share with the Suno community. Hooks can add a new visual element to your Suno songs, and act as a new way to tell stories on Suno. Other creators can give a Thumbs-Up, leave Comments, Share, and Remix your Hooks, too!

Creating a Hook:

To create a Hook, tap on Create a Hook at the top right of the Hook's feed
Then, select a Song from your Recents, Public, or Liked library
Choose Start Point
You can Scrub through your song to choose where your Hook will start
Uploading your Video
Next, upload your Video from your device's library
After selecting your Video from your Library, you can choose to show your song lyrics by selecting Show Lyrics
When you're ready, select Post to add your Hook to the Hooks Feed

That's it! Hooks are a great way to promote your music on Suno. We hope you have fun sharing your music AND discovering new music on the Hooks Feed. Remember to give a thumbs-up or Remix any Hooks you like that come across your feed!

Studio

Introduction to Studio
(Edited 09.2025)

*Studio is only available with a Premier plan*

Suno Studio is a groundbreaking web-based Generative Audio Workstation (or GAW) that merges traditional Digital Audio Workstation functionality with AI-powered music creation. Its multitrack interface lets you layer, arrange, edit, extract stems, record audio, and adjust tempo with complete creative control. You can instantly generate AI stems—basslines, percussion, melodies, and more—that seamlessly integrate with existing songs, eliminating the need for sample libraries or additional musicians. Whether you're experienced with Digital Audio Workstations or just starting out, this guide will have you making music in Studio in no time!

To get started with Studio, select the Studio icon under the Create icon in the lefthand panel.

Once Studio opens, you'll see what's called the Contextualize Bar at the bottom of the Timeline. The Contextualize Bar changes depending on what is present on the Timeline. The Contextualize Bar upon opening a Project in Studio will allow you to open the Create Panel to Create a Song as you would in Create. Open Library opens the Library Panel so you can easily access songs you've already made to import into Studio. And Upload Audio will allow you to upload audio from your device onto the Timeline.

Okay, let's make some music! Let's use the Contextualize Bar to grab something from the Library.

The Details panel opens on the far right in Studio once you select a song from the Library.

In the Details panel, you can click Remix/Edit to access the editing options. To add specific Stems to the Timeline, click the arrow icons next to each stem. You can also click the three dots next to any stem's arrow to access additional options for using that stem in different ways on Suno. For this example, we'll add all of the stems from our song to the Timeline by scrolling to the bottom of the Stems section and clicking Insert All.

Now that we have Stems loaded onto the Timeline, lets Play our song. Hitting your spacebar will Play/Pause your song. You can also click on the Play button down on the Transport.

Let's add an instrument to go along with our song. Let’s add a Keyboard part. To do this we will use the Contextualize Bar and add a track. As you can see, the Contextualize bar has changed to a Create tool. We can expand the Contextualize Bar to access the Advanced Options that are available in Create to add details to our Keyboard addition.

Just like making songs in Create, adding instruments in Studio will give you two generated versions in the form of what are called Take Lanes. 

To access Take Lanes:
Go to the track where you created the new section and click the dropdown menu with the column icon.
Select Show Take Lanes.
Version 1 will be present on the Main Track 
Take Lanes will include both Version 1 and Version 2.

You can audition the versions by clicking the respective Speaker icons next to each version and hitting Play. Once you've decided which version you'd like to use on the main track, simply select Copy to Main Track.

With the two versions of your creation in the Take Lanes, you can perform a style of editing called Comping. Select different portions of each version that you like and combine them into one new section in the Timeline on the Main Track. 

Once you've decided on a single version or your “Comped” edits, click Copy to Main Track.

Studio allows you to Upload audio as well. Simply scroll down to the Transport and click Upload to upload audio from your device.

And just like with Create, you can record audio directly into Studio to keep as is or Remix the recorded audio as a new section. These are the steps on how to record audio in Studio:
Add a new track if you don't have an audio track on the Timeline
Select where on the timeline you'd like to record your audio
Arm your track by pressing the Red Record button on the track
Press Record on the Transport at the bottom of the Timeline page

You can also create new songs by clicking and dragging a region from the Timeline into the Create panel. This is a great technique to utilize if you're curious about specific parts of your song being used to create entirely new songs that will be saved to your Library.

You may have noticed that there isn't a save button like you would typically see in other DAWs. That's because Studio automatically saves your projects, ensuring your progress never gets lost.

To access the saved Versions of your project:
Click on the Project Menu (where your project title appears)
Scroll down to Versions
You'll see time-stamped saves of your project that you can access and edit further.

Once you're happy with your song after mixing, editing, or adding more instruments and parts, you're ready to Export your final creation.
To export your song:
Navigate to the top right corner above the Timeline and click the Export button
A dropdown menu will appear with three export options:
Full Song, which exports your entire track from start to finish and saves it to your Suno Library;
Selected Time Range, which exports only a specific section you've highlighted in the Timeline to your Suno Library;
Multitracks, which downloads individual tracks/stems as separate files to your device.

Mixing in Studio
(Edited 09.2025)
The best part of having Studio at your fingertips, is the ability to Mix the songs you've made on Suno further in Studio.
What does it mean to Mix your music?

Mixing is the process of combining and balancing multiple audio tracks (vocals, instruments, drums, etc.) into a cohesive final stereo or multichannel file. While Suno generates pre-mixed songs based on your prompts, you can fine-tune individual elements in Studio—for example, making vocals louder or softer.

Using Faders to Balance Your Tracks

To adjust track volumes in Studio, use the faders:
Click and drag the fader slider left to decrease volume
Click and drag right to increase volume

As you adjust the fader, you'll see numbers followed by "dB" (decibels). Decibels are the standard unit for measuring sound levels in audio production. Each adjustment changes the relative loudness of that track within your mix.

This gives you precise control over how each element sits in your final mix, allowing you to highlight vocals, bring drums forward, or create the perfect balance for your song.

Panning

Panning lets you position audio tracks anywhere in the stereo field—from left to right across your speakers or headphones. By default, tracks are centered, meaning they play equally through both channels.

How to Pan Your Tracks

In Studio, use the pan slider (located below the volume fader):
Drag left to move audio toward the left channel
Drag right to move audio toward the right channel
Double-click the pan slider to return to center

When you pan a track fully left or right, that audio will play exclusively through that channel. This technique helps create space in your mix and gives each element its own position in the stereo field, making your music sound wider and more professional.

Solo and Mute

Solo and Mute are essential mixing tools that help you isolate or silence specific tracks while working on your project.

Mute

The Mute button silences a track completely. When activated, that track won't play through your speakers or contribute to your mix. This is useful for:
A/B testing (comparing your mix with and without certain elements)
Removing tracks temporarily without deleting them
Cleaning up your mix by turning off unused tracks
Creating arrangement variations on the fly

To use the Mute button on a track in Studio. Simply navigate to the Speaker icon on a track and click it to Mute the track and audio.

Solo

The Solo button does the opposite—it isolates one or more tracks by muting everything else. When you solo a track, you hear only that track (or tracks) in isolation. This helps with:
Focusing on specific elements for detailed editing
Checking individual tracks for issues or unwanted noise
Fine-tuning EQ or effects on a single instrument
Troubleshooting problems in your mix

To utilize the Solo button, simply click on the letter "S" (as in Solo) below the Mute/Speaker icon to Solo and isolate that track from the rest of the Mix.

Editing in Studio
(Edited 09.2025)

When Creating or Recording audio in Studio, your audio will populate as a Region. Just like in any other Digital Audio Workstation, you can Copy, Duplicate, Delete, Crop and Heal Edits on Regions or specific parts of a region.

To get to these Tools, hover over the Region until you have the Grabber icon and right-click to access them.

Clip Settings

In the Details panel:
Change specific settings to the Clip from your Regions.
Change the Clip's Color
Switch the Tempo of your Clip to be On Beat or be the Original Tempo.
Transpose your Clip in Semitones. 
Change the Speed of your Clip
Change the Clip Volume

Fades

You can Fade In or Fade Out audio regions by hovering your mouse over to the bottom left or bottom right of the clip. A double arrow icon will appear for you to adjust your fades on the clip accordingly.

Resizing Regions

You can Resize your Regions by hovering on the bottom of your track until you get the double-sided arrow going up and down. Once you have the arrow, click and move up and down to resize your Region.

Undo

If you've made any edits that you are not happy with, you can easily undo them by using the Undo tool in Studio.

To Undo:
Go to the top right corner above the Timeline and click on the Back Arrow. (Command+Z on Mac or Control+Z on Windows will also do the trick).

To Redo:
Simply click on the Forward Arrow next to the Back Arrow. (Command+Shift+Z on Mac or Control+Shift+Z on Windows will also enable Redo).

Keyboard Shortcuts for Studio
(Edited 09.2025)

Like many digital audio workstations, Suno's Studio has many keyboard shortcuts to speed up your workflow to get you making music as fast as possible. Below are the different shortcuts currently supported in Studio.
Navigation
Toggle create panel
1
Toggle library panel
2
Toggle timeline panel
3
Toggle details panel
4
Audio Playback

Play/Pause
Space
Move cursor to 0.0
Return
Toggle metronome
c
Solo track
⌘⇧s
Mute track
⌘⇧m
Audio Editing (timeline)
Copy
⌘c
Paste
⌘v
Split region
⌘e
Duplicate region
⌘d
Add fade to clip (selection must include empty space and fade region)
⇧f

Transport controls in Studio
Edited 9 days ago

In Studio, Transport refers to the control interface that handles playback, recording, and navigation through your project timeline. It's essentially the Studio's version of the play, stop, record, and navigation buttons you'd find on a tape machine or media player. You can find the Transport below the Timeline in Studio.

The Transport includes:
Project Tempo:
Tempo controls the overall speed of the Project.
Tempo is measured in Beats Per Minute, or BPM.
Like most DAWs, Studio defaults to 120 BPM when opening a new project.
Clicking on Tempo allows you to set the project's BPM.
You can select Follow Track, which makes the Tempo follow the natural tempo of regions on the timeline
You can select Manual Tempo, which allows Studio to set a fixed tempo for the entire project and automatically adjusts the BPM of individual regions to match the project's tempo.
Metronome:
The Metronome is a built-in timing tool that produces regular clicking sounds at the project's tempo, helping musicians stay in time during recording and production.
Simply click the Metronome to disable and enable it.
Record:
Record enables the capture of sound from external sources (microphones, instruments, or line inputs) and converts it into digital audio files within Studio on the Timeline.
To record audio, an Audio Track must have an Input with an active signal selected, and recording must be enabled by clicking the corresponding Record button on the track itself.
Back to Section Start:
Back to Section Start allows you to quickly return to the beginning of regions on the Timeline.
You can also use Back to Section Start when you've listened to your entire song and want to return to the very beginning.
Play/Pause:
Play and Pause are the fundamental transport controls that start and stop playback of your project.
Play starts playback from the current playhead position.
Pause temporarily stops playback while maintaining current position.
Forward to Section Start:
Forward to Section Start lets you navigate forward on the Timeline to the Start and End of regions.
Loop:
Loop allows you to continuously repeat a section of your project, letting you focus on specific areas without manually restarting playback.
To enable looping, select a section in the timeline and click Loop.
Follow Playhead:
Follow Playhead automatically scrolls the timeline to keep the playhead visible during playback, ensuring you can always see the current playback position as the project plays.
Clock:
The Clock by default shows the beat and count where the playhead is currently positioned on the Timeline.
Clicking on the Clock allows you to switch to the Time display in Minutes:Seconds:Milliseconds format to show the playhead's position in the Timeline.

Using Suno Android App:

Android Create: Simple Mode
(Edited 12.03.2024)

Making music in Suno is as easy as entering a simple text prompt:
Tap the round Create button at the bottom center of the homepage
Type what you want to hear!
Example: "A rap song about flying dinosaurs" will automatically generate lyrics and follow the style
Example: Toggle Instrumental and enter a style like "an ethereal electro hypnotic instrumental with sweeping pads"
Tap Create to generate two versions of your song. These will appear in your Library, and a message will appear when your songs are ready to play!

Android Create: Custom Mode
(Edited 12.03.2024)

Want to personalize your songs more than you can in Simple mode? Try using Custom mode to enter your own lyrics and take control of your songs!

To Access Custom Mode:
From the homepage, tap the Create button at the bottom center of the window
In the Create menu, toggle Custom at the top right
Enter your own lyrics, or choose Make Random Lyrics
Tip: Type what you want your song to be about in the Lyrics field, then tap Make Random Lyrics to generate music based on what you input
Enter your Styles and Title, then tap Create. The songs will automatically appear in your Library when they're ready!

Using the Suno iOS App:

What is “Suno Scenes”?
(Edited 12.03.2024)

“Suno Scenes” is a mobile-exclusive feature that brings your images or videos to life with music! Whether it's a stunning landscape, a funny meme, a candid selfie, or a quick video of your daily adventures, Suno Scenes helps you create unique songs from your favorite photos and videos—all from your phone. 

Create Music with Audio
(Edited 12.03.2024)

Sing a tune and let Suno do the rest!

Here's how to use Suno to make a song from an audio clip:
Open Suno, tap Create, then toggle Custom to On.
With Audio selected, tap the button to start recording!
Tap again to stop, and your audio will upload automatically (saving a copy in your Library, too!)
Add a description and click Create!

Suno will create two 30-second generations. The first will be in view—drag up to find the second song!

Create Music with an Image
(Edited 12.03.2024)

Feeling inspired by what you see? Take a picture or use a photo from your camera roll to create a 30-second song with Suno Scenes!

Here's how to use Suno Scenes in a few easy steps:
Open Suno, tap Create, then toggle Custom to On.
Select Camera, and get your subject in frame!
Take the photo, then add a description in the text box.
Tap Create!

Suno will create two 30-second generations. The first is in view—drag up to find the second song!

Create Music with Text
(Edited 12.03.2024)

Creating music with Suno is as easy as typing what you want to hear!

In Simple mode, provide a description that includes a style and what you'd like the song to be about.

If you want to add your own lyrics, try toggling to Custom mode.

Custom allows you to add a Style, Lyrics, and a Title. If you aren't sure what to say, try the Generate Lyrics button!

Any time you tap Create, you get two different generations so you can decide which you like the best.

Create Music with Video
(Edited 12.03.2024)
If a picture is worth a thousand words, what about a video? Using Suno Scenes, tap and hold to capture a video, or find one in your camera roll to create a 30-second song!
Here's how to use Suno Scenes with a video in a few easy steps:
Open Suno, tap Create, then toggle Custom to On.
With Camera selected, hold the button to record a video, or locate a video in your camera roll.
Crop the video duration if needed, then tap Save.
Add a description, then tap Create; Suno will let you know when your songs are ready!
Suno will create two 30-second generations. The first is in view; drag up to find the second song!

Rights and Ownership:

Can I distribute my songs to Spotify, etc?
(Edited 05.03.2025)
Yes! Well... let's talk about it.
If you made your songs while subscribed to a Pro or Premier plan, those songs are covered by a commercial use license. This allows you to distribute songs to Spotify, Apple Music, etc, using the distributor of your choice. This also allows you to use the songs in content you post to YouTube, TikTok, etc. You don't have to attribute the songs to Suno, but we wouldn't mind if you let your audience know we helped you create your masterpiece!
Songs made under the Basic (free) tier are only available for non-commercial use and cannot be monetized. These do not include the commercial use license, and starting a subscription after you made a great song will not give you a retroactive license for the song. If you plan on monetizing the music you make with Suno, check out our plan options here.
Pro Tip: As with any time you monetize your songs, you must be the exclusive rights holder of 100% of the material. Don't try to monetize a song if you're using someone else's lyrics! This can lead to your YouTube channel getting shut down, distributors blacklisting your future releases, etc.

Does Suno own the music I make?
(Edited 05.03.2025)
We know that ownership of your material is important, and it's helpful to know exactly where you stand before you take the next steps with your songs! The easiest way to know would be to ask yourself "was I subscribed when I made the song?"
If you were subscribed with a Pro or Premier plan when the song was created, you are considered the owner of the song. You also retain the rights to commercial use for the song, even if you end your subscription.
If you are using the free version of Suno (our Basic tier), we retain ownership of the songs you generate, but you are allowed to use those songs for non-commercial purposes, subject to your compliance with Suno’s Terms of Service.
It might not be the most thrilling to read, but you'll almost always find the answers you need in the Terms of Service. If there's something that isn't covered there, or here in this Help Center, give our team a shout at support@suno.com

Who owns my songs after I cancel my subscription?
(Edited 05.03.2025)
If you created the songs while subscribed, you retain the rights to the song after you cancel your subscription. This means you can distribute the song(s) after you end a subscription.
Pro tip: Keep a copy of your invoices as proof of ownership; for your own records, and just in case a distributor asks for more information before accepting your material!

What is commercial or non-commercial use?
(Edited 10.03.2024)
A Basic plan allows you to create songs for non-commercial use, while songs created with Pro and Premier plans include commercial use. Here's an easy way to break down the two categories:
Commercial Use
Distribution: Putting your music on Spotify, Apple Music, etc.
YouTube Content: Adding your songs to content on your monetizing channel
Direct Sales: Selling your songs, direct to consumers
Sync licensing: Getting your songs placed in tv, film, or video games
Non-Commercial Use
Listening to the songs on Suno
Downloading your songs to listen on any device
Sharing the link or a downloaded file with friends
Using your music on other non-monetizing platforms

If I subscribe, can I distribute songs from my free plan?
(Edited 08.03.2025)

Subscribing to a Pro or Premier plan does not give you retroactive commercial use licensing for the songs made with a free plan by default. Songs made with Suno's Basic plan can only be used for non-commercial purposes. We may offer retroactive rights in certain cases, but this is not guaranteed and applies only to specific songs.

Plan options start at just $10 per month, with a discount for annual subscribers. You can cancel your monthly plan at any time, so if you think you'll want to use your songs to earn money, learn more about your plan options!

Do I have the copyrights to songs I made?
(Edited 11.03.2024)
Copyrights are complex, and vary by region! To ensure you have the most up-to-date information, we suggest reaching your local copyright office before applying.
It is important to know there is a difference between ownership and copyrights. It is often said that if you come up with something on your own, you automatically assume the rights to it. In music, there are several other factors that help determine rights beyond ownership.
Relating to Suno:
If you make music with the Basic (free) plan, Suno is the owner of the songs. You are allowed to use the songs for non-commerical purposes.
If you make songs while subscribed to the Pro or Premier plan, you own the songs. Further, you are granted a commercial use license to monetize those songs.
In both cases, however, the material may not be eligible for copyright protection.
In the US, copyright laws protect material created by a human. Music made 100% with AI would not qualify for copyright protection because a human did not write the lyrics or the music. Writing the prompt does not constitute the creation of the song.
If you wrote the lyrics for your song(s), you own those lyrics. Most copyright offices will allow you to register those lyrics on their own, and you may be able to use those lyrics to register your whole song as well. Some regions/registrars may recognize you as the writer of the song and Suno as an instrument to help you create the song. If this happens, the song will likely be eligible for copyright protection.
In any case, if you made songs while subscribed to Pro or Premier, you should be the only person that is allowed to monetize those songs through distribution or other channels. Some distributors exclude songs that are not eligible for copyright protection, so it may be helpful to research several options, and as always, read the terms and conditions!

Can I register my songs with my region's copyright office?
(Edited 10.03.2024)
Copyright law can vary from region to region, and the rules are still being refined for copyrighting works that were created with AI.
As such, we recognize that the availability and scope of copyright protection for content generated (in whole or in part) using artificial intelligence is rapidly evolving and varies among countries. We encourage you to consult a qualified attorney to advise you about the latest development and the degree of copyright protection available for the output you generate using Suno.

What if I have a free plan but wrote my own lyrics?
(Edited 10.03.2024)
If you wrote the lyrics for the songs you've made in Suno, you own those lyrics. Regardless of which plan you're using, the lyrics are yours to use as you wish. You can even make different styles of songs in Suno using the same lyrics!

What if someone else wrote lyrics in my song?
(Edited 10.03.2024)
Suno is best suited for making new music with new lyrics. If you're working with another writer, you must obtain permission for any lyrics or other content you use in your songs.
In this case, the lyricist will own those lyrics, and you simply have permission to use the song. You own the song as a completed work, as you've obtained the rights to use the lyrics, but if you want to be the only one to use those lyrics in a song, you may consider asking for exclusivity when you acquire the rights to use the lyrics.
See our Terms of Service for more information about the ownership and usage rules for the content generated using Suno.

Can I use Reuse Prompt with someone else's song?
(Edited 10.03.2024)
If you're feeling inspired by a song you heard on Suno, you can try to capture the vibe in your own way by using Reuse Prompt!
To reuse a prompt from a song on the home page, locate the triple-dot icon to the right of the artist name, directly below the song title and style.

Tap the triple-dot icon, then tap Reuse Prompt

This example does not include lyrics. However, if the song you chose includes lyrics written by the artist, you must obtain permission to use those lyrics! Otherwise, you have the ability to enter your own lyrics, or generate new lyrics directly in the Custom view. You can keep the Style of Music prompts the same to help you capture a similar style to the original work.

Scroll down to enter a new Title, then tap Create to generate your new songs!
Reminder! We strongly suggest changing lyrics any time you use this feature with someone else's work. Songs are set to Private by default, but if you choose to make the song Public or monetize it, you must obtain permission to use lyrics by another creator. If lyrics were not AI generated, it would be a violation of our Terms of Service to use those lyrics without permission.

Who owns an extension?
(Edited 11.03.2024)
There are several factors when determining rights or ownership to an extension.
First, let's discuss the basics of ownership relating to songs made in Suno.
If you are a paying subscriber to Suno, then you own the songs you generate while subscribed to Pro or Premier, subject to your compliance with Suno’s Terms of Service.
If you are using the Basic (free) version of Suno, we retain ownership of the songs you generate, but you are allowed to use those songs for non-commercial purposes, subject to your compliance with Suno’s Terms of Service.
An extension, however, will have elements created by either yourself or another creator.
If you made the original work that you are now extending from, the above details apply.
If you did not make the original work, you should not assume rights of ownership to the material, as some elements may be protected.
Lyrics: If the original work contained lyrics written by the user, you should not use the work without crediting the original user.
Uploaded audio: If the original work contains uploaded audio, the original user has agreed that they have the exclusive right to the material before it was uploaded.
In the case of extending someone else's song, it may not be possible to detect if protected works have been used. As such, if you did not create the original work you are extending from, we advise against assuming ownership, attempting to monetize, etc. Similarly, if your extended song started while using the Basic plan, we would also advise against assuming ownership, as the original material was generated with the intention of personal, non-commercial use.
If you have any additional concerns about rights or ownership, we recommend seeking legal advice from a qualified attorney in your region specializing in music business.

Suno Blog

By Team Suno
September 25, 2025

Introducing Suno Studio

Introducing Suno Studio. Unlock creative possibilities with the first-ever generative audio workstation.

Announcements

We're thrilled to announce Suno Studio—the world's first generative audio workstation that fundamentally reimagines how music is created.

A New Creative Paradigm:

While traditional Digital Audio Workstations (DAWs) have served producers well, they've always had one limitation: you can only work with what already exists. Suno Studio changes everything by putting AI-powered generation at the heart of music creation, empowering artists to break through creative barriers and explore infinite musical possibilities.

What Makes Suno Studio Different:
Experiment seamlessly
Generate unlimited stem variations instantly—vocals, drums, synths, and more—that seamlessly flow with your existing audio.

Start Anywhere, Create Everywhere:
Whether you're uploading fresh samples, pulling from your Suno library, or starting with individual stems, Studio meets you wherever inspiration strikes. 

Professional control meets AI power:
Studio combines the precision you expect from professional tools—multitrack timeline editing, BPM control, volume, pitch adjustment—with the creative amplification of AI generation. It's not about replacing your workflow; it's about supercharging it.

Integration with your existing workflow:
Export stems as both audio and MIDI files to take your creations back into any DAW and keep on creating.
Multitrack editor
Generate stems
Start with any audio

Built for Every Creator:
Whether you're a hobbyist producer, a professional composer, or an artist exploring new sonic territories, Suno Studio adapts to your creative process. It's powerful enough for professionals yet intuitive enough for anyone with a musical vision.

Suno Studio is available on desktop for Premier users. Amplify your creativity and unlock musical possibilities you never knew existed.

By Team Suno
05.01.2025
Blog Post: Introducing v4.5

More expressive music, greater variety and accuracy in genres, and richer vocals.
 HYPERLINK "https://suno.com/blog?tag=announcements" 
To make your own music is to transform inspiration into reality—bringing to life what your mind has always heard. It's crafting how your song should feel, sound, and unfold, from genre to voice to melody. That moment when your musical ideas become sound is magic.This magic is now more accessible than ever with v4.5, our newest and most expressive model.v4.5 levels up creativity with more dynamic music, greater variety and accuracy in genres, and richer vocals.The experience is more intuitive, with creations that better match your vision. You can now use evocative descriptions while creating songs, and for more inspiration, you can use the new prompt enhancement helper to help transform your genre ideas into detailed instructions.With v4.5, we're also releasing tools to help you better express yourself: mix and match features like Personas, Covers, and Extend, make your favorite Covers longer, and much more.New model, new creativity unlocked. Try v4.5 and listen to your mind's music.

What's New in v4.5?
Expanded genres & genre mashups
Genre options have expanded significantly, and v4.5 follows genres more closely than ever. Try “punk rock,” “jazz house,” or "gregorian chant" and experience the difference. Genre combinations also work better. Combining styles like midwest emo with neosoul or EDM with folk creates more cohesive and creative music.
Enhanced voices
Vocals now have enhanced range and emotional depth. Create everything from delicate, intimate performances to powerful deliveries with vibrato.
More complex sounds
v4.5 captures subtle musical elements that add depth—from natural tone shifts to instrument layering to fine sound details. Descriptions like "uplifting nostalgic tones," "leaf textures," or “melodic whistling” can now directly shape your music.
Smarter prompt interpretations 
v4.5 better understands and translates your descriptions: capturing the details, moods, and instruments you specify. Now, both emotional nuances and technical music elements are better reflected in your song.
Prompt enhancement helper 
Make the most of v4.5’s new complexity with the prompt enhancement helper. See your genre ideas evolve into rich, detailed style descriptions that you can use as-is or tweak to your liking.
Upgraded cover & personas
Covers and Personas have received major enhancements. Covering songs should keep more melodic details. Genre switching has also been improved—turn your favorite rock song into a house remix to hear the transformation.
Combine covers and personas
Use Covers and Personas together to remix voice, style, and structure all at once. Together, they unlock infinite creative possibilities.
Faster creation
Generation speed has been substantially improved, giving you more time to experiment and refine. 
Extended song length
You can now make songs up to 8 minutes long while maintaining quality and coherence throughout.
Improved audio
v4.5 features more balanced, fuller mixes, and reduces both audio degradation and shimmer effects. Your songs better maintain consistent sound quality from beginning to end, even in longer compositions. 

By Team Suno
06.03.2025

Blog Post: A Whole New Level of Creative Control

A brand new editing interface. Enhanced audio uploads. Stem separation. Total creative control—for artists who want more.

Suno is all about empowering artists to realize their musical vision. Today, we are launching a new set of features that put creative control in your hands—where they belong.

Expanded audio upload (up to 8 mins) gives you more ways than ever to launch into your creative process. Drop in a work-in-progress track, hum a melody, or describe a sound, and start riffing instantly. 

Then, the real magic happens. Use the upgraded Song Editor to dial in your sound with industry-first editing tools: replace lyrics, rework sections, and remix ideas. Play with the creativity slider to amp up (or down) just how funky you want to get. You are in complete control of your music, down to each beat.

And when you’re done, use our cutting-edge technology to split and export stems. Continue editing in your favorite DAW, or finish your track in Suno. The choice is yours.

Join thousands of artists, including Diamond-certified and Grammy-winning musicians, who use Suno every day as a tool to enhance their workflows and supercharge their creativity.

This isn’t just a new feature drop. It’s a new chapter—and we are just getting started. What will you create?

What's New:
Upgraded Song Editor: Reorder, rewrite, and remake your track section by section—right from the waveform.
Stem Extraction: Split your track into 12 clean stems. Vocals, drums, bass, and more—ready to preview and download.
Extended Uploads: Upload full songs (up to 8 min) and start creating from your own sound, whether it’s a complete track or a guitar riff.
Creative Sliders: Choose how weird, structured, or reference-driven your generations get—with three new controls that shape output your way.

Suno Terms of Service
(Edited 06.30.2024)

Acceptance of These Terms of Service
Suno Inc. ("Suno," "we," "us," or "our") provides our services (described below) and related content to you through our website(s) located at https://suno.com/ (the "Site"), through any third-party social platforms such as Discord, and through our mobile applications and related technologies ("Mobile Apps", and collectively, such Mobile Apps and the Site, including any content, tools, features, functionality and technology offered on or through our Site or Mobile Apps, the "Service"). All access and use of the Service is subject to the terms and conditions contained in these Terms of Service (as amended from time to time, these "Terms of Service"). By accessing, browsing, or otherwise using the Site, Mobile Apps, or any other aspect of the Service, you acknowledge that you have read, understood, and agree to be bound by these Terms of Service. If you do not accept the terms and conditions of these Terms of Service, you will not access, browse, or otherwise use the Service.

We reserve the right, at our sole discretion, to change or modify portions of these Terms of Service at any time. If we do this, we will post the changes on this page and will indicate at the top of this page the date these Terms of Service were last revised. You may read a current, effective copy of these Terms of Service by visiting the "Terms of Service" link on the Site. We will also notify you of any material changes, either through the Service user interface, a pop-up notice, email, or through other reasonable means. Your continued use of the Service after the date any such changes become effective constitutes your acceptance of the new Terms of Service. You should periodically visit this page to review the current Terms of Service so you are aware of any revisions. If you do not agree to abide by these or any future Terms of Service, you will not access, browse, or use (or continue to access, browse, or use) the Service.

PLEASE READ THESE TERMS OF SERVICE CAREFULLY, AS THEY CONTAIN AN AGREEMENT TO ARBITRATE AND OTHER IMPORTANT INFORMATION REGARDING YOUR LEGAL RIGHTS, REMEDIES, AND OBLIGATIONS. THE AGREEMENT TO ARBITRATE REQUIRES (WITH LIMITED EXCEPTION) THAT YOU SUBMIT CLAIMS YOU HAVE AGAINST US TO BINDING AND FINAL ARBITRATION, AND FURTHER (1) YOU WILL ONLY BE PERMITTED TO PURSUE CLAIMS AGAINST SUNO ON AN INDIVIDUAL BASIS, NOT AS A PLAINTIFF OR CLASS MEMBER IN ANY CLASS OR REPRESENTATIVE ACTION OR PROCEEDING, (2) YOU WILL ONLY BE PERMITTED TO SEEK RELIEF (INCLUDING MONETARY, INJUNCTIVE, AND DECLARATORY RELIEF) ON AN INDIVIDUAL BASIS, AND (3) YOU MAY NOT BE ABLE TO HAVE ANY CLAIMS YOU HAVE AGAINST US RESOLVED BY A JURY OR IN A COURT OF LAW.

Your Privacy: At Suno, we respect the privacy of our users. For more information please see our Privacy Policy, located at https://www.suno.ai/privacy (the "Privacy Policy"). By using the Service, you consent to our collection, use and disclosure of personal data and other data as outlined therein.

Additional Terms: In addition, when using certain features through the Service, you will be subject to any additional terms applicable to such features that may be posted on or within the Service from time to time. All such terms are hereby incorporated by reference into these Terms of Service.

Access and Use of the Service
Service Description: The Service is designed to process input data, information, and content that you provide in the form of code, video, images, information, data, text, software, music, sound and other audio, photographs, graphics, messages, and other materials and mediums (collectively referred to as the "Submissions") and generate and return audio and visual output based on those Submissions ("Output", and together with the Submissions, "Content"). The Service may include a public forum where Content can be shared in a productive environment with other users.

It is very important that you only upload, post, publish, or display (hereinafter, "upload(ing)") Submissions that you have rights to use and provide hereunder. By uploading any Submission, you represent and warrant that:

you have, or have obtained, all rights, licenses, consents, permissions, power and/or authority necessary to submit and use (and allow us to use) such Submission in connection with the Service, including for the purpose of generating your Output.
your Submissions and the use thereof by the Service, including to generate Output, will not violate any law or any third party’s rights, terms and conditions associated with such Submission, and
no other licenses, permissions, consents or authorizations must be obtained from or payments made to any other person or entity by us (or any third party deriving any rights or obligations from us) arising out of or related to our use of your Submissions, including to create your Output and/or to train, develop, fine-tune or otherwise improve the Service and any related artificial intelligence or machine learning models.
Your Registration Obligations: You may be required to register with Suno or provide information about yourself (e.g., name and email address) in order to access and use certain features of the Service. If you choose to register for the Service, you agree to provide and maintain true, accurate, current, and complete information about yourself as prompted by the Service's registration form. Registration data and certain other information about you are governed by our Privacy Policy. You must be at least 13 years old to use the Service. In addition, if you are under 18 years old, you may use the Service only with the express consent of your parent or guardian, and you agree to provide true, accurate, current, and complete information as requested by Suno to confirm such express consent. We may, but are not obligated to, provide a free tier of the Service. You may not create more than one account to benefit from the free tier of the Service. If we believe you are not using the free tier in good faith, we may stop providing access to the Service. If we discontinue the Service, we will refund you any pre-paid fees on a pro rata basis, based upon the number of months left in the pre-payment period.

Member Account, Password and Security: You are responsible for maintaining the confidentiality of your password and account details, if any, and are fully responsible for any and all activities that occur under your password or account. You agree to (a) immediately notify Suno of any unauthorized use of your password or account or any other breach of security, and (b) ensure that you exit from your account at the end of each session when accessing the Service. Suno will not be liable for any loss or damage arising from your failure to comply with this paragraph.

Modifications to Service: Suno reserves the right to modify, suspend or discontinue, temporarily or permanently, the Service (or any part thereof) with or without notice. You agree that Suno will not be liable to you or to any third party for any modification, suspension or discontinuance of the Service.

General Practices Regarding Use and Storage: You acknowledge that Suno may establish general practices and limits concerning use of the Service, including the maximum period of time that data or other content will be retained by the Service and the maximum storage space that will be allotted on Suno's or its third-party service providers' servers on your behalf. You acknowledge that Suno reserves the right to terminate accounts (and all of their corresponding Submissions and Output) that are inactive for an extended period of time. You further acknowledge that Suno reserves the right to change these general practices and limits at any time, in its sole discretion, with or without notice.

Conditions of Access and Use
User Conduct: You are solely responsible for any use of the Service and all Submissions that you make available to Suno, including by uploading Submissions via the Service or by emailing or otherwise making available Submissions to other users of the Service, and for any Outputs that you generate via the Service. You assume all risk associated with Submissions, including the transmission thereof, and you have sole responsibility for the accuracy, quality, legality and appropriateness of Submissions. The posting of Content on the Service by users does not indicate any approval or endorsement by Suno of such Content. Suno is not responsible for, and disclaims, any and all liability in connection with Content or any act of accessing, browsing, contributing to or otherwise using the Service. In no event will you use the Output to compete with Suno, including to create a competing product or service. The list below provides examples of the kinds of Submissions or uses that are illegal or prohibited by Suno. Suno reserves the right to investigate and take appropriate legal action against anyone who, in Suno's sole discretion, violates this provision, including removing the offending content from the Service, suspending or terminating the account of such violators, and reporting the violator to law enforcement authorities. You agree to not use the Service to:

submit, upload, transmit or otherwise make available any Submissions or direct the Services to generate any Output that (i) infringes any intellectual property or other proprietary rights of any party; (ii) you do not have a right to upload and use under any law or under contractual or fiduciary relationships; (iii) contains software viruses or any other computer code, files or programs designed to interrupt, destroy, or limit the functionality of any computer software or hardware or telecommunications equipment; (iv) poses or creates a privacy or security risk to any person; (v) constitutes unsolicited or unauthorized advertising, promotional materials, commercial activities and/or sales, "junk mail," "spam," "chain letters," "pyramid schemes," "contests," "sweepstakes," or any other form of solicitation; (vi) is (or is used for or in connection with any purpose, initiative, activity, product or service that is) unlawful, harmful, threatening, abusive, harassing, tortious, excessively violent, defamatory, vulgar, obscene, pornographic, libelous, invasive of another's privacy, hateful, discriminatory, or otherwise objectionable; or (vii) in the sole judgment of Suno, is objectionable or which restricts or inhibits any other person from using or enjoying the Service, or which may expose Suno or its users to any harm or liability of any type;

interfere with or disrupt the Service or servers or networks connected to the Service, or disobey any requirements, procedures, policies, or regulations of networks connected to the Service;

violate any applicable local, state, national, or international law, or any regulations having the force of law;

impersonate any person or entity, or falsely state, imply or otherwise misrepresent your affiliation with any person or entity (including by generating, making available, promoting, labelling or otherwise using Output in a manner that suggests that such Output was created by or otherwise associated with an individual who was not the creator thereof);

solicit personal information from anyone under the age of 18;

post any private information, or otherwise harvest, collect or disclose email addresses or other information about another user or any other person without his or her express consent or for the purposes of sending unsolicited emails or other unsolicited communications;

advertise or offer to sell or buy any goods or services for any business purpose that is not specifically authorized;

imply that Suno endorses any of your Submissions, Output, statements or positions;

further or promote any criminal activity or enterprise or provide instructional information about illegal activities;

obtain or attempt to access or otherwise obtain any content or information through any means not intentionally made available or provided for through the Service;

use the Services (and any Output) to create, develop or improve any competing products or services or to power, enable or train other artificial intelligence and machine learning models, tools or technologies;

circumvent, remove, alter, deactivate, degrade, or thwart any of the content protections in or geographic restrictions on any content (including Service Content (as defined below)) available on or through the Service, including through the use of virtual private networks; or

engage in or use any data mining, robots, scraping, or similar data gathering or extraction methods.

If you are blocked by Suno from accessing the Service (including by blocking your IP address), you agree not to implement any measures to circumvent such blocking (e.g., by masking your IP address or using a proxy IP address or virtual private network).

Fees: To the extent the Service or any portion thereof is made available for any fee, you may be required to select a payment plan and provide information regarding your credit card or other payment instrument. You represent and warrant to Suno that such information is true and that you are authorized to use the payment instrument. You will promptly update your account information with Suno or the Payment Processor (as defined below), as applicable, of any changes (for example, a change in your billing address or credit card expiration date) that may occur. You agree to pay Suno the amount that is specified in the payment plan in accordance with the terms of such plan and these Terms of Service. If your payment plan includes an ongoing subscription that is automatically renewed periodically, you hereby authorize Suno (through the Payment Processor) to bill your payment instrument in advance on such periodic basis in accordance with the terms of the applicable payment plan until you terminate your account, and you further agree to pay any charges so incurred. If you dispute any charges you must let Suno know within sixty (60) days after the date that Suno charges you, or within such longer period of time as may be required under applicable law. Details on our free and paid subscription offerings, including prices for paid subscriptions, are listed at https://app.suno.ai/account. We reserve the right to change Suno's prices. If Suno does change prices, Suno will provide notice of the change through the Service user interface, a pop-up notice, email, or through other reasonable means, at Suno's option, at least fifteen (15) days before the change is to take effect. Your continued use of the Service after the price change becomes effective constitutes your agreement to pay the changed amount. You will be responsible for all taxes associated with the Service, other than taxes based on Suno's net income.

Subscription Renewals and Cancellations: You agree that if you purchase a subscription, your subscription will automatically renew at the subscription period frequency referenced on your subscription page (or if not designated, then monthly) and at the then-current rates, and your payment method will automatically be charged at the start of each new subscription period for the fees and taxes applicable to that period. To avoid future subscription charges, you must cancel your subscription seven (7) days before the subscription period renewal date by either cancelling your subscription within the account interface of the Site at https://app.suno.ai/account or by telling us via email at billing@suno.ai that you want to cancel your subscription. Following any cancellation by you, you will continue to have access to the paid Service through the end of the subscription period for which payment has already been made.

Free Trial: You can sign up for a trail for the paid portion of the Service and your trial period starts on the day you sign up for the trial and lasts for the duration indicated on your free trial confirmation email (or if not specified, then 7 days). If you are on a trial, you may cancel at any time until the last day of your trial by either cancelling your trial within the account interface of the Site at https://app.suno.ai/account or by telling us via email at billing@suno.ai that you want to cancel your subscription. If you do not cancel your trial at the end of your free trial period, and we have notified you that your account will be converted to a paid subscription at the end of the free trial period, you authorize us to charge your credit card or other designated billing method for continued use of the paid Service. You may, however, then cancel your subscription through the methods described above. If you cancel your trial account or decide not to purchase a paid version of the Service at the end of your trial period, your content or data associated with your trial account may no longer be available to you, and Suno may delete or remove any such content or data.

Payment Processing: Notwithstanding any amounts owed to Suno hereunder, SUNO DOES NOT PROCESS PAYMENT FOR ANY SERVICES. To facilitate payment for the Service via bank account, credit card, or debit card, we use Stripe, Inc. and its affiliates ("Stripe"), a third-party payment processor. These payment processing services are provided by Stripe and are subject to the Stripe terms and conditions and other policies available at https://stripe.com/legal and Stripe's Global Privacy Policy available at https://stripe.com/privacy (collectively, the "Stripe Agreements"). By agreeing to these Terms of Service, users that use the payment functions of the Service also agree to be bound by the Stripe Agreements, as the same may be modified by Stripe from time to time. You hereby authorize Stripe to store and continue billing your specified payment method even after such payment method has expired, to avoid interruptions in payment for your use of the Service. Please contact Stripe for more information. Suno assumes no liability or responsibility for any payments you make through the Service.

Refunds and Cancellations: Payments made by you hereunder are final and non-refundable, unless otherwise determined by Suno.

Commercial Use: Subject to the Content Section below, unless otherwise expressly authorized herein or in the Service, you agree not to display, distribute, license, perform, publish, reproduce, duplicate, copy, create derivative works from, modify, sell, resell, grant access to, transfer, or otherwise use or exploit any portion of the Service, and any Output, for any commercial purposes.

Use of the Mobile App: You are responsible for providing the mobile device, wireless service plan, software, Internet connections and/or other equipment or services that you need to download, install and use the Mobile App. We do not guarantee that the Mobile App can be accessed and used on any particular device or with any particular service plan. We do not guarantee that the Mobile App or will be available in, or that orders for our paid Services can be placed from, any particular geographic location. As part of the Services and to update you regarding the status of deliveries, you may receive push notifications, local client notifications, text messages, picture messages, alerts, emails or other types of messages directly sent to you in connection with the Mobile App (“Push Messages”). You acknowledge that, when you use the Mobile App, your wireless service provider may charge you fees for data, text messaging and/or other wireless access, including in connection with Push Messages. You have control over the Push Messages settings, and can opt in or out of these Push Messages through the Services or through your mobile device’s operating system (with the possible exception of infrequent, important service announcements and administrative messages). Please check with your wireless service provider to determine what fees apply to your access to and use of the Mobile App, including your receipt of Push Messages from Suno. You are solely responsible for any fee, cost or expense that you incur to download, install and/or use the Mobile App on your mobile device, including for your receipt of push messages from Suno.

Mobile Software from the Apple App Store: The following terms and conditions apply to you only if you are using the Mobile App from the Apple Inc.’s (“Apple”) App Store. To the extent the other terms and conditions of these Terms of Service are less restrictive than, or otherwise conflict with, the terms and conditions of this paragraph, the more restrictive or conflicting terms and conditions in this paragraph apply, but solely with respect to your use of the Mobile App from the Apple App Store. You acknowledge and agree that these Terms of Service are solely between you and Suno, not Apple, and that Apple has no responsibility for the Mobile App or content thereof. Your use of the Mobile App must comply with the App Store’s applicable terms of use. You acknowledge that Apple has no obligation whatsoever to furnish any maintenance and support services with respect to the Mobile App. In the event of any failure of the Mobile App to conform to any applicable warranty, you may notify Apple, and Apple will refund the purchase price, if any, for the Mobile App to you. To the maximum extent permitted by applicable law, Apple will have no other warranty obligation whatsoever with respect to the Mobile App, and any other claims, losses, liabilities, damages, costs or expenses attributable to any failure to conform to any warranty will be solely governed by these Terms of Service. You and Suno acknowledge that Apple is not responsible for addressing any claims of yours or any third party relating to the Mobile App or your possession and/or use of the Mobile App, including, but not limited to: (a) product liability claims, (b) any claim that the Mobile App fails to conform to any applicable legal or regulatory requirement, and (c) claims arising under consumer protection or similar legislation. You and Suno acknowledge that, in the event of any third party claim that the Mobile App or your possession and use of that Mobile App infringes that third party’s intellectual property rights, Suno, not Apple, will be solely responsible for the investigation, defense, settlement and discharge of any such intellectual property infringement claim to the extent required by these Terms of Service. You must comply with applicable third party terms of agreement when using the Mobile App. You and Suno acknowledge and agree that Apple, and Apple’s subsidiaries, are third party beneficiaries of these Terms of Service as they relate to your use of the Mobile App, and that, upon your acceptance of these Terms of Service, Apple will have the right (and will be deemed to have accepted the right) to enforce these Terms of Service against you as a third party beneficiary thereof.

Software
Ownership; Restrictions: The technology and software underlying the Service or distributed in connection therewith are the property of Suno, its affiliates, and its licensors (the "Software"). You agree not to copy, modify, create a derivative work of, reverse engineer, reverse assemble, or otherwise attempt to discover any source code, sell, assign, sublicense, or otherwise transfer any right in the Software. Any rights not expressly granted herein are reserved by Suno.

Special Notice for International Use; Export Controls: Suno is headquartered in the United States. Whether inside or outside of the United States, you are solely responsible for ensuring compliance with the laws of your specific jurisdiction. Software available in connection with the Service and the transmission of applicable data, if any, is subject to United States export controls. No Software may be downloaded from the Service or otherwise exported or re-exported in violation of U.S. export laws. Downloading, accessing or using the Software or the Service is at your sole risk.

Intellectual Property Rights
Service Content: You acknowledge and agree that the Service may contain content or features ("Service Content") that are protected by copyright, patent, trademark, trade secret, or other proprietary rights and laws. Except as expressly authorized by Suno or otherwise under these Terms of Service, you agree not to modify, copy, frame, scrape, rent, lease, loan, sell, distribute, or create derivative works based on the Service or the Service Content, in whole or in part, except that the foregoing does not apply to Content that you upload to or make available through the Service in accordance with these Terms of Service. Any use of the Service or the Service Content other than as specifically authorized herein is strictly prohibited.

Trademarks: The Suno name and logos are trademarks and service marks of Suno (collectively the "Suno Trademarks"). Other company, product, and service names and logos used and displayed via the Service may be trademarks or service marks of their respective owners who may or may not endorse or be affiliated with or connected to Suno. Nothing in these Terms of Service or the Service should be construed as granting, by implication, estoppel, or otherwise, any license or right to use any of Suno Trademarks displayed on the Service, without our prior written permission in each instance. All goodwill generated from the use of Suno Trademarks will inure to our exclusive benefit.

Third-Party Material: Under no circumstances will Suno be liable in any way for any content or materials of any third parties (including users), including for any errors or omissions in any content, or for any loss or damage of any kind incurred as a result of the use of any such content. You acknowledge that Suno does not pre-screen content, but that Suno and its designees will have the right (but not the obligation) in their sole discretion to refuse or remove any content that is available via the Service. Without limiting the foregoing, Suno and its designees will have the right to remove any content that violates these Terms of Service or is deemed by Suno, in its sole discretion, to be otherwise objectionable. You agree that you must evaluate, and bear all risks associated with, the use of any content, including any reliance on the accuracy, completeness, or usefulness of such content.

Content: You represent and warrant that you own all right, title and interest in and to Submissions, including all copyrights and rights of publicity contained therein, and that you possess all necessary rights or have obtained all consents necessary to grant Suno the rights and licenses herein. By using the Service or otherwise transmitting Submissions to us, you grant to Suno and our affiliates, successors, assigns, and designees a worldwide, non-exclusive, fully paid-up, sublicensable (directly and indirectly through multiple tiers), assignable, royalty-free, perpetual, irrevocable right and license to use, reproduce, store, modify, distribute, create derivative works based on, perform, display, communicate, transmit and otherwise make available any and all Content (in whole or in part) in any media now known or hereafter developed, in connection with the provision, use, monetization, promotion, marketing, and improvement of our products and services, including the Service and the artificial intelligence and machine learning models related to the Service. For the avoidance of doubt, this license authorizes us to make your Content available to and sublicense Content to other users of the Service as necessary to provide the Service, and you further grant to Suno the worldwide, fully paid-up, sublicensable, assignable, perpetual and irrevocable right to identify to the public (both on and off the Service) that Output (or any of it) was generated via the Service. Such additional uses by Suno and other users of the Service is made without compensation to you or any other provider of the Submissions with respect to the Content, as the use of the Service by you is hereby agreed as being sufficient compensation for the Content and grant of rights herein. Furthermore, and for the avoidance of doubt, you irrevocably waive any and all so-called "moral rights" or "droit moral" that may exist in or in connection with the Content. You acknowledge that to the extent that you include personally identifiable information in the Submissions, we may republish such information. Although Suno has no obligation to monitor the Content, you acknowledge and agree that we may do one or all of the following: (i) monitor the Content; (ii) alter, edit, or remove any Content in whole or in part; or (iii) disclose any Content.

Subject to your compliance with these Terms of Service , if you are a user who has subscribed to the Pro or Premier paid tier of the Service, Suno hereby assigns to you all of its right, title and interest in and to any Output owned by Suno and generated from Submissions made by you through the Service during the term of your paid-tier subscription. However, due to the nature of machine learning, Suno makes no representation or warranty to you that any copyright will vest in any Output.

If you are a user of the free or Basic tier of the Service then, you covenant and agree that you will only use Outputs generated from Submissions made by you through the Service solely for your lawful, internal, personal and non-commercial purposes, provided that you give attribution credit to Suno in each case.

If you are a user that activates features that permit other users of the Service (“Remixers”) to remix your Outputs (each, a “Remix”), then you agree that all Remixes shall be a joint work owned jointly and equally by you and the Remixer to the extent that copyright vests in any such Remix. Furthermore, if you are a joint owner of a Remix generated by these Service features, and regardless of whether you are a free Service tier user or a subscriber to a paid Service tier, you additionally covenant and agree that the Remix may only be used for lawful, internal, personal and non-commercial purposes, provided that you give attribution credit to Suno in each case.

For the avoidance of doubt, Output may be publicly available in a third party application such as Discord, where it may be viewable, downloadable, and modified by other users of that third party application. If the Output becomes publicly available in such third-party application, you agree that other users have a right to access, display, view, store, modify, and copy such Output; provided, however, that you may change your settings to bypass these public sharing default settings so that Output generated will remain private.

Due to the nature of machine learning, Output may not be unique across users and the Service may generate the same or similar output for a third party. Other users may provide similar submissions and receive the same output. Output that is requested by and generated for other users is not your Content.

You hereby authorize Suno and its third-party service providers to derive statistical and usage data relating to your use of the Service ("Usage Data"). We may use Usage Data for any purpose in accordance with applicable law and our Privacy Policy.

Any questions, comments, suggestions, ideas, feedback, reviews, or other information about the Service ("Feedback") provided by you to Suno are non-confidential, and Suno will be entitled to the unrestricted use and dissemination of Feedback for any purpose, commercial or otherwise, without acknowledgment, attribution, or compensation to you.

You acknowledge and agree that Suno may preserve Content and may also disclose Content if required to do so by law or in the good faith belief that such preservation or disclosure is reasonably necessary to: (a) comply with legal process, applicable laws, or government requests; (b) enforce these Terms of Service; (c) respond to claims that any content violates the rights of third parties; or (d) protect the rights, property, or personal safety of Suno, its users, or the public. You understand that the technical processing and transmission of the Service, including Content, may involve (i) transmissions over various networks; and (ii) changes to conform and adapt to technical requirements of connecting networks or devices.

Copyright Complaints: Suno respects the intellectual property of others, and we ask our users to do the same. If you believe that your work has been copied on the Services in a way that constitutes copyright infringement, or that your intellectual property rights have been otherwise violated, you should notify Suno of your infringement claim in accordance with the procedure set forth below.

Suno will process and investigate notices of alleged infringement and will take appropriate actions under the Digital Millennium Copyright Act ("DMCA") and other applicable intellectual property laws with respect to any alleged or actual infringement. A notification of claimed copyright infringement should be emailed to Suno's Copyright Agent at dmca@suno.ai (Subject line: "DMCA Takedown Request"). You may also contact the Copyright Agent by mail at:

Suno Legal, 17 Dunster Street, Floor 4, Cambridge, MA 02138

To be effective, the notification must be in writing and contain the following information:

a physical or electronic signature of a person authorized to act on behalf of the owner of the copyright or other intellectual property interest that is allegedly infringed;
identification of the copyrighted work or other intellectual property that you claim has been infringed, or, if multiple copyrighted works or other intellectual property are covered by a single notification, a representative list of such works or other intellectual property;
identification of the content that is claimed to be infringing or to be the subject of infringing activity, and where the content that you claim is infringing is located on the Service, with enough detail that we may find it on the Service;
your address, telephone number, and email address;
a statement by you that you have a good faith belief that the disputed use is not authorized by the copyright or intellectual property owner, its agent, or the law; and a statement by you that the information in your notice is accurate and, under penalty of perjury, that you are the copyright or intellectual property owner or are authorized to act on the behalf of the owner of the copyright or intellectual property that is allegedly infringed.
Counter-Notice: If you believe that your Content that was removed (or to which access was disabled) is not infringing, or that you have the authorization from the copyright owner, the copyright owner's agent, or pursuant to the law, to upload and use the content in Content, you may send a written counter-notice containing the following information to the Copyright Agent:

your physical or electronic signature;
identification of the content that has been removed or to which access has been disabled and the location at which the content appeared before it was removed or disabled;
a statement by you, made under penalty of perjury, that you have a good faith belief that the content was removed or disabled as a result of mistake or a misidentification of the content to be removed or disabled; and
your name, address, telephone number, and email address, a statement that you consent to the jurisdiction of the federal court located within Massachusetts and a statement that you will accept service of process from the person who provided notification of the alleged infringement.
If a counter-notice is received by the Copyright Agent, Suno will send a copy of the counter-notice to the original complaining party informing them that Suno may replace the removed content or cease disabling it within ten (10) business days. Unless the owner of the applicable copyrighted work or other intellectual property files an action seeking a court order against Suno or the user, the removed content may be replaced, or access to it restored, within ten (10) to fourteen (14) business days or more after receipt of the counter-notice, at our sole discretion.

Repeat Infringer Policy: In accordance with the DMCA and other applicable law, Suno has adopted a policy of terminating, in appropriate circumstances and at Suno's sole discretion, the accounts of users who are deemed to be repeat infringers. Suno may also at its sole discretion limit access to the Service and/or terminate the accounts of any users who infringe any intellectual property rights of others, whether or not there is any repeat infringement.

Third-Party Services and Websites
The Service may display, include, make available, or provide links or other access to services, sites, software, applications, content, data, technology, and resources that are provided or otherwise made available by third parties (the "Third-Party Services"). Additionally, you may enable or log in to the Service via various online Third-Party Services, such as social media and social networking services like Discord. Your access and use of the Third-Party Services may also be subject to additional terms and conditions, privacy policies, or other agreements with such third party, and you may be required to authenticate to or create separate accounts to use Third-Party Services on the websites or via the technology platforms of their respective providers. Some Third-Party Services will provide us with access to certain information that you have provided to third parties, including through such Third-Party Services, and we will use, store and disclose such information in accordance with our Privacy Policy. For more information about the implications of activating Third-Party Services and our use, storage and disclosure of information related to you and your use of such Third-Party Services within the Service, please see our Privacy Policy. Suno has no control over and is not responsible for such Third-Party Services, including for the accuracy, availability, reliability, or completeness of information shared by or available through Third-Party Services, or on the privacy practices of Third-Party Services. We encourage you to review the privacy policies of the third parties providing Third-Party Services prior to using such services. You, and not Suno, will be responsible for any and all costs and charges associated with your use of any Third-Party Services. Suno enables these Third-Party Services merely as a convenience and the integration or inclusion of such Third-Party Services does not imply an endorsement or recommendation. Any dealings you have with third parties while using the Service are between you and the third party. Suno will not be responsible or liable, directly or indirectly, for any damage or loss caused or alleged to be caused by or in connection with use of or reliance on any Third-Party Services.

Indemnification
To the extent permitted under applicable law, you agree to defend, indemnify, and hold harmless Suno, its affiliates, and its and their respective officers, employees, directors, service providers, licensors, and agents (collectively, the "Suno Parties") from any and all losses, damages, expenses, including reasonable attorneys' fees, rights, claims, actions of any kind, and injury (including death) arising out of or relating to your use of the Service, any Content or use thereof, your connection to the Service, your violation of these Terms of Service, or your violation of any rights of another, including through your generation or use of any Output. Suno will provide notice to you of any such claim, suit, or proceeding. Suno reserves the right to assume the exclusive defense and control of any matter which is subject to indemnification under this section, and you agree to cooperate with any reasonable requests assisting Suno's defense of such matter. You may not settle or compromise any claim against the Suno Parties without Suno's written consent.

Disclaimer of Warranties
YOUR USE OF THE SERVICE AND ANY OUTPUT IS AT YOUR SOLE RISK. THE SERVICE AND ANY OUTPUT IS PROVIDED ON AN "AS IS" AND "AS AVAILABLE" BASIS. THE SUNO PARTIES EXPRESSLY DISCLAIM ALL WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED OR STATUTORY, INCLUDING THE IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT.

THE SUNO PARTIES MAKE NO WARRANTY THAT (A) THE SERVICE WILL MEET YOUR REQUIREMENTS; (B) THE SERVICE WILL BE UNINTERRUPTED, TIMELY, SECURE, OR ERROR-FREE; (C) THE RESULTS THAT MAY BE OBTAINED FROM THE USE OF THE SERVICE WILL BE SUITABLE, ACCURATE OR RELIABLE; (D) YOUR USE OF ANY OUTPUT WILL NOT INFRINGE THE RIGHTS OF ANY THIRD PARTY; OR (D) THE QUALITY OF ANY PRODUCTS, SERVICES, INFORMATION, OR OTHER MATERIAL PURCHASED OR OBTAINED BY YOU THROUGH THE SERVICE WILL MEET YOUR EXPECTATIONS. YOU ACKNOWLEDGE THAT THE SERVICE USES EXPERIMENTAL TECHNOLOGY AND MAY SOMETIMES PROVIDE INACCURATE OR OFFENSIVE CONTENT THAT DOES NOT REPRESENT THE VIEWS OF THE SUNO PARTIES.

Due to the nature of artificial intelligence and machine learning, your Output may not be unique and the Service may generate the same or similar output for a third party. Other users may provide similar input to the Service and receive the same or similar output from the Service. An input that is submitted by other users is not your Submission, and an output that is requested by and generated for other users is not your Output.

Limitation of Liability
YOU EXPRESSLY UNDERSTAND AND AGREE THAT THE SUNO PARTIES WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY DAMAGES, OR DAMAGES FOR LOSS OF PROFITS INCLUDING DAMAGES FOR LOSS OF GOODWILL, USE, OR DATA OR OTHER INTANGIBLE LOSSES (EVEN IF THE SUNO PARTIES HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES), WHETHER BASED ON CONTRACT, TORT, NEGLIGENCE, STRICT LIABILITY, OR OTHERWISE, RESULTING FROM: (A) THE USE OR THE INABILITY TO USE THE SERVICE OR ANY OUTPUT; (B) THE COST OF PROCUREMENT OF SUBSTITUTE GOODS AND SERVICES RESULTING FROM ANY GOODS, DATA, INFORMATION, OR SERVICES PURCHASED OR OBTAINED OR MESSAGES RECEIVED OR TRANSACTIONS ENTERED INTO THROUGH OR FROM THE SERVICE; (C) UNAUTHORIZED ACCESS TO OR ALTERATION OF YOUR CONTENT, TRANSMISSIONS OR DATA; (D) STATEMENTS OR CONDUCT OF ANY THIRD PARTY ON THE SERVICE; OR (E) ANY OTHER MATTER RELATING TO THE SERVICE. IN NO EVENT WILL THE SUNO PARTIES' TOTAL LIABILITY TO YOU FOR ALL DAMAGES, LOSSES, OR CAUSES OF ACTION EXCEED THE AMOUNT YOU HAVE PAID SUNO IN THE LAST SIX (6) MONTHS, OR, IF GREATER, ONE HUNDRED DOLLARS ($100).

SOME JURISDICTIONS DO NOT ALLOW THE DISCLAIMER OR EXCLUSION OF CERTAIN WARRANTIES OR THE LIMITATION OR EXCLUSION OF LIABILITY FOR INCIDENTAL OR CONSEQUENTIAL DAMAGES. ACCORDINGLY, SOME OF THE ABOVE LIMITATIONS OR DISCLAIMERS SET FORTH ABOVE MAY NOT APPLY TO YOU OR BE ENFORCEABLE WITH RESPECT TO YOU. IF YOU ARE DISSATISFIED WITH ANY PORTION OF THE SERVICE OR WITH THESE TERMS OF SERVICE, YOUR SOLE AND EXCLUSIVE REMEDY IS TO DISCONTINUE USE OF THE SERVICE.

Dispute Resolution By Binding Arbitration
PLEASE READ THIS SECTION CAREFULLY AS IT AFFECTS YOUR RIGHTS.

Agreement to Arbitrate
This Dispute Resolution by Binding Arbitration section is referred to in these Terms of Service as the "Arbitration Agreement." You agree that any and all disputes or claims that have arisen or may arise between you and Suno, whether arising out of or relating to these Terms of Service (including any alleged breach thereof), the Service, any Content, any advertising, or any aspect of the relationship or transactions between us, will be resolved exclusively through final and binding arbitration, rather than a court, in accordance with the terms of this Arbitration Agreement, except that you may assert individual claims in small claims court, if your claims qualify. Further, this Arbitration Agreement does not preclude you from bringing issues to the attention of federal, state, or local agencies, and such agencies can, if the law allows, seek relief against us on your behalf. You agree that, by entering into these Terms of Service, you and Suno are each waiving the right to a trial by jury or to participate in a class action. Your rights will be determined by a neutral arbitrator, not a judge or jury. The Federal Arbitration Act governs the interpretation and enforcement of this Arbitration Agreement.

Prohibition of Class and Representative Actions and Non-Individualized Relief
YOU AND SUNO AGREE THAT EACH OF US MAY BRING CLAIMS AGAINST THE OTHER ONLY ON AN INDIVIDUAL BASIS AND NOT AS A PLAINTIFF OR CLASS MEMBER IN ANY PURPORTED CLASS OR REPRESENTATIVE ACTION OR PROCEEDING. UNLESS BOTH YOU AND SUNO AGREE OTHERWISE, THE ARBITRATOR MAY NOT CONSOLIDATE OR JOIN MORE THAN ONE PERSON'S OR PARTY'S CLAIMS AND MAY NOT OTHERWISE PRESIDE OVER ANY FORM OF A CONSOLIDATED, REPRESENTATIVE, OR CLASS PROCEEDING. ALSO, THE ARBITRATOR MAY AWARD RELIEF (INCLUDING MONETARY, INJUNCTIVE, AND DECLARATORY RELIEF) ONLY IN FAVOR OF THE INDIVIDUAL PARTY SEEKING RELIEF AND ONLY TO THE EXTENT NECESSARY TO PROVIDE RELIEF NECESSITATED BY THAT PARTY'S INDIVIDUAL CLAIM(S), EXCEPT THAT YOU MAY PURSUE A CLAIM FOR AND THE ARBITRATOR MAY AWARD PUBLIC INJUNCTIVE RELIEF UNDER APPLICABLE LAW TO THE EXTENT REQUIRED FOR THE ENFORCEABILITY OF THIS PROVISION.

Pre-Arbitration Dispute Resolution
Suno is always interested in resolving disputes amicably and efficiently, and most customer concerns can be resolved quickly and to the customer's satisfaction by emailing customer support at support@suno.ai. If such efforts prove unsuccessful, a party who intends to seek arbitration must first send to the other, by certified mail, a written Notice of Dispute ("Notice"). The Notice to Suno should be sent to 17 Dunster Street, Floor 4, Cambridge, MA 02138 ("Notice Address"). The Notice must (i) describe the nature and basis of the claim or dispute and (ii) set forth the specific relief sought. If Suno and you do not resolve the claim within sixty (60) calendar days after the Notice is received, you or Suno may commence an arbitration proceeding. During the arbitration, the amount of any settlement offer made by Suno or you will not be disclosed to the arbitrator until after the arbitrator determines the amount, if any, to which you or Suno is entitled.

Arbitration Procedures
Arbitration will be conducted by a neutral arbitrator in accordance with the American Arbitration Association's ("AAA") rules and procedures, including the AAA's Consumer Arbitration Rules (collectively, the "AAA Rules"), as modified by this Arbitration Agreement. For information on the AAA, please visit its website, https://www.adr.org. Information about the AAA Rules and fees for consumer disputes can be found at the AAA's consumer arbitration page, https://www.adr.org/consumer. If there is any inconsistency between any term of the AAA Rules and any term of this Arbitration Agreement, the applicable terms of this Arbitration Agreement will control unless the arbitrator determines that the application of the inconsistent Arbitration Agreement terms would not result in a fundamentally fair arbitration. The arbitrator must also follow the provisions of these Terms of Service as a court would. All issues are for the arbitrator to decide, including issues relating to the scope, enforceability, and arbitrability of this Arbitration Agreement. Although arbitration proceedings are usually simpler and more streamlined than trials and other judicial proceedings, the arbitrator can award the same damages and relief on an individual basis that a court can award to an individual under these Terms of Service and applicable law. Decisions by the arbitrator are enforceable in court and may be overturned by a court only for very limited reasons.

Unless Suno and you agree otherwise, any arbitration hearings will take place in a reasonably convenient location for both parties with due consideration of their ability to travel and other pertinent circumstances. If the parties are unable to agree on a location, the determination will be made by AAA. If your claim is for $10,000 or less, Suno agrees that you may choose whether the arbitration will be conducted solely on the basis of documents submitted to the arbitrator, through a telephonic hearing, or by an in-person hearing as established by the AAA Rules. If your claim exceeds $10,000, the right to a hearing will be determined by the AAA Rules. Regardless of the manner in which the arbitration is conducted, the arbitrator will issue a reasoned written decision sufficient to explain the essential findings and conclusions on which the award is based.

Costs of Arbitration
Payment of all filing, administration, and arbitrator fees (collectively, the "Arbitration Fees") will be governed by the AAA Rules, unless otherwise provided in this Arbitration Agreement. To the extent any Arbitration Fees are not specifically allocated to either Suno or you under the AAA Rules, Suno and you shall split them equally; provided that if you are able to demonstrate to the arbitrator that you are economically unable to pay your portion of such Arbitration Fees or if the arbitrator otherwise determines for any reason that you should not be required to pay your portion of any Arbitration Fees, Suno will pay your portion of such fees. In addition, if you demonstrate to the arbitrator that the costs of arbitration will be prohibitive as compared to the costs of litigation, Suno will pay as much of the Arbitration Fees as the arbitrator deems necessary to prevent the arbitration from being cost-prohibitive. Any payment of attorneys' fees will be governed by the AAA Rules.

Confidentiality
All aspects of the arbitration proceeding, and any ruling, decision, or award by the arbitrator, will be strictly confidential for the benefit of all parties.

Severability
If a court or the arbitrator decides that any term or provision of this Arbitration Agreement (other than the subsection (b) above titled "Prohibition of Class and Representative Actions and Non-Individualized Relief" above) is invalid or unenforceable, the parties agree to replace such term or provision with a term or provision that is valid and enforceable and that comes closest to expressing the intention of the invalid or unenforceable term or provision, and this Arbitration Agreement will be enforceable as so modified. If a court or the arbitrator decides that any of the provisions of subsection (b) above titled "Prohibition of Class and Representative Actions and Non-Individualized Relief" are invalid or unenforceable, then the entirety of this Arbitration Agreement will be null and void, unless such provisions are deemed to be invalid or unenforceable solely with respect to claims for public injunctive relief. The remainder of these Terms of Service will continue to apply.

Future Changes to Arbitration Agreement
Notwithstanding any provision in these Terms of Service to the contrary, Suno agrees that if it makes any future change to this Arbitration Agreement (other than a change to the Notice Address) while you are a user of the Service, you may reject any such change by sending Suno written notice within thirty (30) calendar days of the change to the Notice Address provided above. By rejecting any future change, you are agreeing that you will arbitrate any dispute between us in accordance with the language of this Arbitration Agreement as of the date you first accepted these Terms of Service (or accepted any subsequent changes to these Terms of Service).

Termination
You agree that Suno, in its sole discretion, may suspend or terminate your account (or any part thereof) or use of the Service and remove and discard any content (including your Content) within the Service, for any reason in Suno’s sole discretion, including for lack of use or if Suno believes that you have violated or acted inconsistently with the letter or spirit of these Terms of Service. Any suspected fraudulent, abusive, or illegal activity that may be grounds for termination of your use of the Service, may be referred to appropriate law enforcement authorities. Suno may also in its sole discretion and at any time discontinue or suspend providing the Service, or any part thereof, with or without notice. You agree that any termination of your access to the Service under any provision of these Terms of Service may be effected without prior notice, and acknowledge and agree that Suno may immediately deactivate or delete your account and all related information and files in your account and/or bar any further access to such files or the Service. Further, you agree that Suno will not be liable to you or any third party for any termination of your access to the Service.

SMS Messaging
Certain portions of the Service may allow us to contact you via telephone or text messages. You agree that we may contact you via telephone or text messages (including by an automatic telephone dialing system) at any of the phone numbers provided by you or on your behalf in connection with your use of the Service, including for marketing purposes. You understand that you are not required to provide this consent as a condition of purchasing any paid Service. You also understand that you may opt out of receiving text messages from us at any time, either by texting a reply with the word “STOP” using the mobile device that is receiving the messages, or by contacting legal@suno.ai. If you do not choose to opt out, we may contact you as outlined in our Privacy Policy.

User Disputes
You agree that you are solely responsible for your interactions with any other user in connection with the Service, and Suno will have no liability or responsibility with respect thereto. Suno reserves the right, but has no obligation, to become involved in any way with disputes between you and any other user of the Service.

General
These Terms of Service (together with the terms incorporated by reference herein) constitute the entire agreement between you and Suno governing your access and use of the Service, and supersede any prior agreements between you and Suno with respect to the Service. You also may be subject to additional terms and conditions that may apply when you use Third-Party Services, third-party content or third-party software. These Terms of Service will be governed by the laws of the Commonwealth of Massachusetts without regard to its conflict of law provisions. With respect to any disputes or claims not subject to arbitration, as set forth above, you and Suno submit to the personal and exclusive jurisdiction of the state and federal courts located within Massachusetts. The failure of Suno to exercise or enforce any right or provision of these Terms of Service will not constitute a waiver of such right or provision. If any provision of these Terms of Service is found by a court of competent jurisdiction to be invalid, the parties nevertheless agree that the court should endeavor to give effect to the parties' intentions as reflected in the provision, and the other provisions of these Terms of Service remain in full force and effect. You agree that regardless of any statute or law to the contrary, any claim or cause of action arising out of or related to use of the Service or these Terms of Service must be filed within one (1) year after such claim or cause of action arose or be forever barred. A printed version of these Terms of Service and of any notice given in electronic form will be admissible in judicial or administrative proceedings based upon or relating to these Terms of Service to the same extent and subject to the same conditions as other business documents and records originally generated and maintained in printed form. You may not assign these Terms of Service without the prior written consent of Suno, but Suno may assign or transfer these Terms of Service, in whole or in part, without restriction. The section titles in these Terms of Service are for convenience only and have no legal or contractual effect. As used in these Terms of Service, the words "include" and "including," and variations thereof, will not be deemed to be terms of limitation, but rather will be deemed to be followed by the words "without limitation." Notices to you may be made via either email or regular mail. The Service may also provide notices to you of changes to these Terms of Service or other matters by displaying notices or links to notices generally on the Service. Suno will not be in default hereunder by reason of any failure or delay in the performance of its obligations where such failure or delay is due to civil disturbances, riot, epidemic, hostilities, war, terrorist attack, embargo, natural disaster, acts of God, flood, fire, sabotage, fluctuations or unavailability of electrical power, network access or equipment, or any other circumstances or causes beyond Suno's reasonable control.

Questions? Concerns? Suggestions?
Please contact us at legal@suno.ai or 17 Dunster Street, Floor 4, Cambridge, MA 02138 to report any violations of these Terms of Service or to pose any questions regarding these Terms of Service or the Service.

Suno Privacy Policy:
(Edited 09.18.2025)

This Privacy Notice explains how information about you is collected, used, shared, stored and secured by Suno, Inc. and our affiliates and subsidiaries (collectively referred to as "Suno," "we," "our" and "us") when you use our websites, mobile applications, products, services and/or datasets (collectively, the "Services") or when you otherwise interact with us. This Privacy Notice also explains your choices regarding your information.

Overview:

Suno is committed to protecting your privacy and complying with all applicable laws in collecting and processing personal information.

This Privacy Notice provides information regarding the following:
What information we collect
How we use your information
How we use cookies and similar technologies
How we share your information
How we store and secure your information
How long we retain your information
How you can opt out from receiving communications, or change or request deletion of your information
Payment processing
Rights of California residents
Rights of EEA residents
Other important privacy information

Our Services contain links to other websites operated by third parties as well as certain features that allow you to initiate interactions between the Services and third-party services or platforms, such as social networks through “liking” or “sharing” our content. Information collected by such third parties is governed by their privacy policies which we encourage you to review to learn about the privacy practices of those third parties. We are not responsible for the privacy or security of, or information found on, these sites or platforms. Information you provide on public or semi-public venues, such as third-party social networking platforms, may also be viewable by other users of the Services and/or users of those third-party platforms without limitation as to its use. Our inclusion of such links or features does not, by itself, imply any endorsement of the content on such platforms or of their owners or operators.

What Information We Collect:

We collect information about you when you provide it to us, when you use the Services, and/or when other sources provide it to us. We collect Contact Information, User Account Information, User Activity Information, and Content, as such terms are defined below. The specific types of information included in each of these categories are described in more detail below.
Information You Provide to Us, including through the Services. We collect information about you when you input it into the Services (such as completing a web form, creating or accessing your account, or using our chat function) or otherwise provide it directly to us. For example, we collect information when you submit a request for a demonstration or customer support or otherwise communicate with us, or when we establish an account for you. The types of information we collect may include but are not limited to your contact information or your billing contact information (such as your name, physical addresses or geographic location, email addresses and phone numbers), your employer or other company affiliation, your business title, your birthday, and any other information you choose to provide (collectively, "Contact Information"). If we establish an account for you for use of paid and/or secured access portions of the Services, such as an account established in connection with a license to use software platforms and applications (collectively, the "Platform"), we also collect your username and password for said account, and information about your subscription tier and transactions (collectively, "User Account Information"). Our payment processors also collect payment information to provide paid access to the Services, as described further under the heading "Payment Processing" below. Finally, if you use our Services to record or upload data, music, sound, photographs or other Submissions, including to generate and return Output (as such terms are defined in our Terms of Service, and collectively, "Content"), we collect the data contained and associated with such Content. Content may constitute or contain personal information, depending on the substance and how it is associated with you and your account. Contact Information and User Account Information may be associated with User Activity Information that we collect as described below.
Information We Collect Automatically When You Use the Services. We collect information about you when you use our Services, including establishing a new account, visiting and browsing our websites, installing and using our mobile applications, and taking certain actions within the Services. For example, we collect and log information about the features you use, your access times, pages viewed, browser type, IP address, Internet service provider and/or mobile carrier, how you found our Services, subscription activity, and information about the computer, phone, tablet or other devices you use to access the Services, including hardware model and operating system and version. In connection with your use of the Services, we log information related to your creation, upload, download, processing, access and playback of media and the associated results generated by the Platform, frequently used search terms, creation of Collections and Watchlists, social interactions such as your “likes” and comments, and other actions taken. We collect the information about you when you use the Services as described in this section above (collectively, "User Activity Information") using various technologies, including cookies, as described under the heading "How We Use Cookies" below. Please be advised that such tracking will apply across your use of our Services, whether accessed through web, mobile app, or otherwise.
Information We Collect From Other Sources. If you use the Services on behalf of a company or other organization (such as your employer), we may collect information about you from such company or organization in order to establish an account for you and/or provide support or other Services to you. We may obtain information about you from third-party partners that market and promote our Services, generate leads for us, resell our Services, or provide other services to us. We also receive information about you from login integration partners when you access the Services through a third party account such as Apple, Discord, Microsoft, or Google. We may also obtain information about you from other sources, including information from publicly and commercially available sources and other third parties, as permitted by law. The information we collect from any of these other sources is generally Contact Information.

How We Use Your Information

We use information about you to provide the Services to you, to communicate with you in connection with your use of the Services and/or requests for information, to market and promote products, services and other offerings, to maintain, monitor and secure the Services, for legal and compliance purposes, and to develop and improve our products and services, as follows:
To Provide Services to You. We use your information, including Contact Information, User Account Information, User Activity Information, and Content, in order to perform our contract with you, such as to provide Services to you, including to authenticate you when you log in to the Platform (or other Services with secured access), to configure features of the Services for you, and to operate the Services.
To Communicate with You. In order to provide effective Services to you as a matter of our legitimate interests, we use your Contact Information and User Account Information to communicate with you, including in providing support through our telephone, email and chat support channels, and in responding to your requests for information, questions and comments related to Suno’s business, products and/or services. From time to time, and in pursuit of the same legitimate interests, we may also send you technical notices, updates, service notifications, security alerts, support, billing and administrative messages in connection with your use of the Services.
To Inform You of Offerings. In order to maintain our business relationship as a matter of our legitimate interests, or where required with your consent, we use your Contact Information and User Activity Information to communicate with you about products, services, offers, promotions, rewards, and events offered by Suno and to provide news and information that we think will be of interest to you, and to understand how you interact with or respond to such communications and advertisements. You can opt out from receiving these types of communications at any time, as discussed under the heading "Opt Out From Receiving Communications" below, and you can restrict some of the User Activity Information we may collect by changing the settings on your browser, as discussed under the heading "Disabling Cookies and Similar Technologies" below.
To Maintain, Monitor and Secure the Services. We use certain User Account Information, User Activity Information, and Content to monitor and analyze trends, usage and activities in connection with our Services; to monitor, detect, investigate and/or prevent suspicious, fraudulent, unauthorized or illegal activity; and to secure the Services and communicate with you regarding any security incidents. We process your information for these purposes in order to protect or defend the Services, our rights, the rights of our users, or others, as a matter of our legitimate interests to protect our Services or to comply with any applicable legal obligations.
For Legal and Compliance Purposes. We use Contact Information, User Account Information, User Activity Information, and Content as reasonably necessary to (a) comply with any applicable legal obligation, including any applicable law, regulation, legal process or governmental request, and (b) enforce our agreements, policies and terms of service, to exercise or defend any legal claims, protect us against legal liability, or otherwise protect or defend our rights or property.
To Develop and Improve our Products and Services. We use certain User Activity Information, Submissions and other Content to improve our Services, product offerings, promotional activity, and business, including to train and enhance the models that power our Services as it is in our legitimate interests to improve our Services and provide effective Services to you.

How We Use Cookies and Similar Technologies

We use cookies and similar technologies such as pixels, web beacons, and software development kits to collect User Activity Information, including your browsing activities and preferences, to improve and customize your user experience and interactions with us. We or third parties use cookies and similar technologies on the Services for the following purposes:
Necessary purposes. These are cookies and similar technologies that are required for the operation of certain Services, including, for example, cookies that enable you to log in to secure areas of the Services.
Functionality. These cookies and similar technologies remember choices you make and are used to recognize you when you log in to the Services. This enables us to personalize the Services for you, greet you by name and remember your preferences (for example, your choice of language or region).
Analytics. These cookies and similar technologies collect information about how you use the Services. They allow us to recognize and count the number of visitors and to see how visitors move around within the Services.
Targeting or Advertising. These cookies and similar technologies collect information about your browsing activities in order to understand your interests for marketing purposes. We or third parties may place or recognize these on your browser when you visit certain websites for the purpose of serving you with advertisements regarding our products and services that may be of interest to you. These may also be used for frequency capping purposes (e.g., to ensure we do not display the same advertisement to you repeatedly) and to help us regulate the advertisements you receive and measure their effectiveness. We also use these technologies in our advertisements, email newsletters and/or other communications to collect information such as whether you clicked on an advertisement, opened our communication or clicked on any of the content contained therein. Analytical, targeting and advertising cookies, and the User Activity Information generated from these cookies, are created, stored and/or managed by third-party service providers that provide us with web traffic analytics, sales engagement and marketing automation services, such as Google Analytics.

Analytical, targeting and advertising cookies, and the User Activity Information generated from these cookies, are created, stored and/or managed by third-party service providers that provide us with web traffic analytics, sales engagement and marketing automation services, such as Google Analytics.

Disabling Cookies and Similar Technologies:
By using the Services and allowing cookies and similar technologies to be placed by us, you consent to our use of these technologies and the User Activity Information generated from them. You can withdraw or modify your consent by changing the settings on your browser. However, if you choose to disable this function, your experience using the Services may be diminished and some features may not work as intended. Although your browser may allow you to transmit a “Do Not Track” or “opt-out preference” signal, like many websites, our website is not designed to respond to such signals, and we do not use or disclose your information in any way that would legally require us to recognize opt-out preference signals.

How We Share Your Information

We may share information about you as discussed below. We do not sell your information to third parties.
With Other Users. In connection with your use of certain features of the Services, such as certain sharing and/or collaboration features, we may share information about you (such as your name and email address) and your Content with such other persons, as part of your use of the Services or as otherwise directed by you through your use of relevant features.
With Service Providers. We work with third parties that provide to us engine or application development and/or processing services; information systems hosting, infrastructure, maintenance, backup, storage, security, support and other information technology-related services; advertising, marketing and related analytics services; promotion, distribution, resale and support services related to our products and services; consulting and other technical and/or business services, which may require access to information about you to perform such services on our behalf. We share your information with these service providers only for our business purposes pursuant to written contracts. Our contracts with these third-party service providers require protection of your information consistent with this Privacy Notice, and require that they retain, use and disclose your information only as necessary to provide the services in accordance with such contracts.
With Your Consent. We share information about you with third parties when you give us consent or direct us to do so – for example, if you have agreed to be a reference for Suno or have provided a testimonial regarding our Services, or use login integrations provided by third parties such as Discord and Google.
For Legal and Compliance Purposes. We may share information about you with a third party if we believe that sharing such information is reasonably necessary to (a) comply with any applicable legal obligation, including applicable law, regulation, legal process or governmental request, including to meet national security requirements, (b) enforce our agreements, policies and terms of service, or to exercise or defend any legal claims, (c) protect the security or integrity of our products and services, and (d) protect Suno, our customers, employees or other persons from harm, legal liability or illegal activities.
**In connection with, or during negotiations of, any merger, sale of all or a portion of our business or assets, bankruptcy, or similar business transaction.We may, in our legitimate interests or as required by law, share your personal data with a prospective buyer, seller, new owner, or other relevant third party as necessary while negotiating or in relation to a change of corporate control such as restructuring, merger, or sale of our assets.

How We Store and Secure Your Information:
Suno is based in the United States, and we generally store your information on servers located in the United States. We also conduct business in other countries, directly or through one of our subsidiaries or partners, and may transfer your information to and/or store it in such other locations as reasonably necessary to provide the Services or for other legitimate business purposes, in accordance with this Privacy Notice.

If you are a resident in the EEA and / or UK, in order to perform our contract with you and provide our Services to you, your data will be transferred to and processed in the United States. To the extent we further transfer, store or otherwise process your personal data in countries outside the EEA/UK, we will only transfer personal data outside the EEA and/or UK to countries which have been found to have an adequate level of protection for personal data for the purposes of the European and/or United Kingdom General Data Protection Regulation (together, the “GDPR”) or where such transfers are subject to appropriate safeguards. For more information about data transfers, you can contact us at privacy@suno.com.

While we have implemented commercially reasonable security measures and safeguards intended to protect your personal information, no measures are impenetrable and we cannot guarantee “perfect security”. Any information you send to use electronically, while using the Services or otherwise interacting with us, may not be secure while in transit. You are solely responsible for protecting your password, limiting access to your devices and signing out of websites after your sessions, and we recommend that you do not use insecure channels to send us information you consider to be sensitive or confidential.

How Long We Retain Your Information:
We retain your information for as long as is reasonably necessary for the purposes specified in this Privacy Notice. When determining the length of time to retain information, we consider various criteria, including whether we need the information to continue to administer your account, provide the Services, resolve a dispute, enforce our contractual agreements, prevent harm, promote safety, security and integrity, or protect ourselves, including our rights, property or products.

How You Can Opt Out From Receiving Communications, Change Or Request Deletion Of Your Information

You can choose the types of communications you wish to receive from us, change your information or request that we delete certain information at any time, as follows:
Opt Out From Receiving Communications. If you do not wish to receive communications from Suno that do not relate directly to your use of the Services (such as newsletters, event notifications or other marketing communications), you can opt out from receiving such communications at any time. We provide a link in all of our electronic marketing communications to allow you to easily "unsubscribe" to these communications. You can also notify us that you do not wish to receive further communications by contacting us at privacy@suno.com. Please note that, in connection with your use of certain Services, including the Platform, we will still need to send you certain notifications that relate directly to your use of the Services, such as technical notices, updates, service notifications, security alerts, billing and administrative messages, and will need to communicate with you to provide you with support.
Change Your Information. You can change or update your information with us at any time. To change or update your information, please contact us at support@suno.ai, or contact your primary Suno support representative. However, if your information has been provided to us by your employer or other company for which we have provisioned your account, updates to certain information on your account must be requested by such company.
Delete Your Information. You can request that we delete your information at any time, subject to certain exceptions as discussed below. You can request to have your information deleted by contacting us by email at privacy@suno.com. We will comply with your request within a reasonable period of time; however, in certain circumstances, we may not be able or required to delete all of your information. For example, if we have provisioned a user account for you and you intend to continue to use portions of the Services requiring access through said account, we must retain certain information in order to maintain your account and your access to the Services. We also retain certain information if required in connection with our performance of a contract (such as a license agreement between us and your employer), if required by law or relevant to a legal proceeding, or for other compliance or auditing purposes, as permitted by law. Please note that we may obtain information about you in the future, as discussed under the heading "Information We Collect From Other Sources," and we may not be able to recognize it as your information due to complying with a previous deletion request from you. In this case, you will need to submit a new request if you wish to have your re-added information deleted. In addition, if we have deidentified, anonymized or aggregated data such that it no longer identifies or relates to you, we may retain and use that information for any lawful purpose.

Payment Processing:
We utilize third-party service providers that act as resellers of, and/or payment processors for the fees payable for, licenses to certain of our Services and/or content that may be purchased through our Services (each, a "Payment Processor"). In order to purchase such Services through our Services, you will be required to provide credit/debit card and/or financial institution account information directly to the Payment Processor. Such information is not collected or stored by us.

Rights of U.S. Residents:
This section applies if you are a resident of the State of California, Colorado or another U.S. state that has passed a privacy law similar to the California Consumer Privacy Act (“CCPA”) and requires specific privacy notice disclosures. For purposes of this section, references to “personal information” shall also include “sensitive personal information” as those terms are defined under the CCPA.

Depending on where you live, you may have certain other rights regarding your personal information (in addition to those discussed elsewhere in this Privacy Notice), including:
Notice of Information Collected and Used. We collect, use and disclose, and over the past 12 months have collected, used and disclosed the following categories of personal information as described further in this Privacy Notice under the headings "What Information We Collect", "How We Use Your Information" and "How we Share Your Information:" identifiers, personal information listed in the California Customer Records statute, commercial information, Internet and similar network activity information, geolocation information, visual and audio information that you upload to the Services, professional or employment-related information, and account access credentials.* We only use and disclose sensitive personal information for the purposes specified in the CCPA or otherwise in line with your consent. We may disclose your personal information as described in this Privacy Notice under the heading "How We Share Your Information," but we do not "sell" or "share" your personal information, as those terms are defined in the CCPA and similar U.S. state privacy laws, nor have we done so in the preceding 12 months. Further, we do not have actual knowledge that we sell or share personal information of California residents under 16 years of age.
Right to Know Requests. You may have a right to request (i) the categories and specific pieces of personal information about you that we have collected, (ii) the categories of sources from which such information was collected, (iii) the business or commercial purposes for which such information was collected and (iv) the categories of third parties with which such information is disclosed and the business purposes for such disclosure.
Right to Delete Requests. You may have a right to request that we delete personal information we maintain about you.
Right to Correct Requests. You may have a right to request that we correct inaccurate personal information we maintain about you.
Right to Request Deletion of Visible Content. California residents under the age of 18 who have registered to use the Services and who posted Content that is visible to other users can request that such Content be removed from the Services. Such request must state that they personally made such Content available to other users and detail where such Content is posted. We will make reasonable good faith efforts to remove the Content from prospective public view or anonymize it so the minor cannot be individually identified in relation to such Content. This removal process cannot ensure complete or comprehensive removal. For instance, third parties may have republished the Content and archived copies of it may be stored by search engines and others that we do not control.

You may submit a request to exercise any of these rights by contacting us by email at privacy@suno.com. We will not discriminate against you for exercising these rights. However, we will need to verify your request by asking you to provide at least two pieces of personal information (e.g., full name and email address) as reasonably necessary to properly identify you. You may also designate, in writing or through a power of attorney document, an authorized agent to make requests on your behalf to exercise your rights. Before accepting such a request from an agent, we will require that the agent provide proof you have authorized them to act on your behalf, and we may need you to verify your identity directly with us. Upon receipt of a verifiable request, we will respond to such request as required by, and subject to certain restrictions and exemptions under, applicable laws. If we deny your request, you may appeal our decision by contacting us by email at privacy@suno.com.

Rights of EEA Residents:
If you are a resident of the European Economic Area (EEA) and/or UK, you have certain rights regarding our processing of your personal data (in addition to those discussed elsewhere in this Privacy Notice):
Access: You have the right to receive a copy of your information that we process.
Portability: You have the right to request that we transfer your data in an easily readable format to another company.
Restriction of processing to storage only: You have the right to require us to stop processing the personal information we hold about you, other than for storage purposes, in certain circumstances.
Objection: You have the right to object to our processing of your personal information in certain circumstances.
Withdrawal of consent: Where we rely on consent to process your personal information, you have the right to withdraw this consent.
Complaints: If you have complaints about how we process your personal data, please contact us and we will respond to your request as soon as possible. If you think we have infringed data protection laws, you have the right to file a complaint with the data protection supervisory authority in the EEA country in which you live or work or where you think we have infringed data protection laws, or with the UK Information Commissioner’s Office, as applicable to you.

Please note that a number of these rights only apply in certain circumstances, and all of these rights may be limited by law. For example, where fulfilling your request would adversely affect other individuals or our trade secrets or intellectual property, where there are overriding public interests or where we are required by law to retain your personal information.

To exercise any of these rights, you can contact us online by email at privacy@suno.com. We will respond to requests to exercise these rights without undue delay and at least within one month (though this may be extended by a further two months in certain circumstances).

Other Important Privacy Information

Suno Acting as a Data Processor:
In connection with the use of certain Services by our customers or other parties, such as under license agreements pertaining to use of our Platform and related Services, our customers or other parties and their designated end users may upload, process, store and/or share data through the Services (or may provide data to us through other means for processing), the contents of which are generally not known to us but may contain personal information. In these circumstances, we are acting as a "data processor" or "service provider". We process such data in accordance with the terms and conditions of our written agreements with, and any related instructions received from, such customers and other parties. This Privacy Notice does not apply to our processing of information as a data processor/service provider.

Use by Children:
Our Services are not intended to be used by individuals under the age of 13, and we do not knowingly collect personal information from children under 13. If we become aware that a child under 13 has provided us with personal information, we will take steps to delete such information. If you become aware that a child has provided us with personal information, please contact us at privacy@suno.com.

Changes to our Privacy Notice:
We may change this Privacy Notice from time to time. We will post any Privacy Notice changes on this page, with a revised date at the top of this page. If the changes are material, we will provide a more prominent notice by adding a notice on the homepages of our websites or login screens for the Services, or by sending you an email notification. We encourage you to review the Privacy Notice whenever you access the Services to stay informed about our data privacy practices and your choices regarding your information.

If you disagree with this Privacy Notice and/or any changes hereto, you will need to stop using the Services.

Contact:
If you have any questions or concerns regarding this Privacy Notice, please email us at privacy@suno.com.

Suno Community Guidelines
(Edited 01.29.2025)

Thanks for making music with us! Before you dive into the creative community, we’re sharing some important guidelines to help ensure Suno remains a positive, respectful, and inspiring place for everyone. Please take a moment to read through these guidelines carefully, and know we’re here to answer any questions you may have. Check out our Terms of Use and Knowledge Base, and reach us at support@suno.com if you need help along the way.

Respect and Community
Suno is a global, open platform with a diverse group of people. We expect everyone to treat each other with respect:

Be kind: Harassment, bullying, or abusive behavior will not be tolerated. If we find you're engaging in harmful activity, your account may be at risk of temporary suspension, permanent suspension, or deletion.
Constructive feedback: We love honest opinions, but always focus on the content, not the person behind it. Feedback should be helpful, respectful, and kind.
Respect privacy: Don’t share others’ private information (e.g., personal details, photos, health info) without their consent. Always respect others' privacy.
No impersonation: Be yourself! While we support the use of stage names or professional identities, don’t pretend to be someone else. Misleading others is against the rules.
Intellectual Property
We respect the importance of intellectual property and copyright. Here’s what you need to know:

Your generated content will be seen:
If your material is set to Public, it will be visible on your page, and potentially featured on the Suno homepage.
If your material is set to Link-Only, it is not private. If you share the link, there’s no way to take it back.
Features like Reuse Prompt are available to any user who has access to your song. If you don’t want someone to potentially reuse your prompts, lyrics, etc, please consider this before sharing your links!
Ownership vs Use Rights vs Copyright Protection:
Songs generated with a Basic plan are only available for personal, non-commercial use.
Songs generated with a Pro or Premier plan include commercial use rights. These songs can be uploaded to monetizing services, etc.
Suno cannot guarantee your local copyright office will protect your work. Currently, the US copyright office often chooses not to protect works made primarily with AI. You may still have protection over lyrics you wrote, but we encourage you to take precaution before assuming ownership and protections.
Self-Promotion & Building Your Audience
We encourage creators to connect with their fans, but meaningful interactions are the key to success. Here's how you can promote yourself:

Engage with your audience: Build genuine relationships, not just a following. Interact thoughtfully with fans and fellow creators.
No spamming: Repetitive comments, aggressive following, or spamming behavior will result in warnings, suspension, or potentially account termination.
Forbidden Content
While freedom of expression is important, there are certain types of content that shouldn’t be part of the conversation. Please avoid posting:

Sexual content: This includes explicit images or descriptions, and anything inappropriate for younger audiences (13+). We have a zero-tolerance policy for sexually explicit content targeting minors.
Violence: Don’t post content promoting violence, terrorism, or hate, including threatening behavior or glorifying harm.
Hate speech: We won’t tolerate content that promotes discrimination, hate, or violence based on race, religion, gender, sexuality, or other protected characteristics.
False information: Misinformation, hoaxes, or fake content is prohibited.
Illegal activities: Do not attempt to sell or promote illegal goods, services, or activities—this includes drugs, firearms, scams, or anything that violates the law.
Spam and Prohibited Services
To keep Suno free of spam, here’s what we don’t condone:

Commercial spam: Don’t post content that’s purely designed to drive traffic to external sites or promote a commercial service.
Fake engagement: Don’t create fake profiles, buy followers, or use bots to manipulate interactions on the platform.
Malicious content: Posting content that could harm another person’s device, privacy, or reputation is strictly prohibited.
Reporting Violations
If you come across content that violates these guidelines, please report it to us. Here’s how:

Report content: If you spot something that breaks these rules, such as abuse or inappropriate content, use the report function directly on a comment or post. You can also bring this to the attention of our Discord help team, or write to support@Suno.com.
Fair process: We’ll review all reports fairly and take action if necessary. Please note, some content you might find disagreeable may not necessarily violate our rules.
Consequences of Violating the Rules
If you break the rules, we have the right to take action, which may include:

Warnings: In the case of a first offense, we may send a warning rather than take action.
Temporary suspension: In some cases, we may issue a warning or temporarily suspend your access to Suno before taking further action.
Account termination: Repeated violations of these guidelines can lead to your account being permanently banned.
Please Remember!
Be respectful: Always consider the community before posting. We strive for a healthy and ever-growing community. Treat others the way you would want to be treated.
Review the guidelines: We may update these guidelines from time to time, so check back regularly. This page will have an updated date any time a change is made.`,
  },
  {
    title: "Example Prompts and Genre, Style & Tempo Keywords",
    filename: "example-prompts-keywords.txt",
    content: `Example Prompts and Genre, Style, & Tempo Keywords for AI Music Generation

Genre Tags:

Acapella
Acid Jazz
Acid Rock
Acoustic Guitar
Adagio
Adjan
Adjunct
Adult Contemporary
Afro-Cuban
Afrobeat
Aggressive
Allegro
Ambient
Americana
Andante
Anthemic
Arabian
Arabian Ornamental
Art
Atmospheric
Atmospheric Black Metal
Audiobook Background
Avant-garde
Avant-garde Jazz
Avant-garde Metal
Background
Banger
Bangra
Barbershop
Bass
Bass House
Beatboxing
Bebop
Bedroom
Big Band
Black Metal
Bluegrass
Blues
Blues Rock
Bolero
Bossa Nova
Broadway
Brostep
Butoh
Cabaret
Calypso
Call to Prayer
Calming
Carnival
Carnatic
Celtic
Chaotic
Chalga
Chamber Music
Chanson
Chillhop
Chillout
Chillwave
Chiptune
Choir
Christmas Carol
Cinematic
Classic
Classic Rock
Classical Crossover
Club
Comedy Rock
Composer
Contemporary Classical
Contemporary R&B
Cool Jazz
Country
Country Blues
Country Rock
Cowboy
Crunk
Cyberpunk
Dance
Dance Pop
Dancehall
Dark
Dark Ambient
Dark Cabaret
Dark Electro
Dark Folk
Dark Jazz
Dark Pop
Darkwave
Death Metal
Deathcore
Deep House
Deep Techno
Delta Blues
Desert Rock
Disco
Disco Funk
Distorted
Doom
Doom Metal
Doo Wop
Downtempo
Dream Pop
Drone
Drum and Bass
Dub
Dub Techno
Dubstep
Dungeon Synth
EDM
Electro
Electro Swing
Electroacoustic
Electronic
Electronic Rock
Electropop
Emo
Emotional
Enka
Epic
Ethereal
Ethnic
Eurodance
Europop
Experimental
Experimental Rock
Experimental Metal
Fado
Festive
Fingerstyle Guitar
Flamenco
Folk
Folk Metal
Folk Punk
Folk Rock
Forró
Freak Folk
Freestyle
French House
Funk
Funk Metal
Funk Rock
Future Bass
Future Garage
Future House
Gabber
Garage Rock
Glam Rock
Glitch
Glitch Hop
Glitch Pop
Goa Trance
Gospel
Gothic Metal
Gothic Rock
Gregorian Chant
Groove Metal
Groovy
Grunge
Guajira
Gypsy Jazz
Happy Hardcore
Hard Bop
Hard Rock
Hardcore Punk
Hardstyle
Harsh Noise
Haunted
Hawaiian
Heat
Heavy Metal
Heavy Metal Trap
High-NRG
Hindustani
Hip Hop
Honky Tonk
House
Hyperpop
IDM (Intelligent Dance Music)
Indie
Indie Folk
Indie Pop
Indie Rock
Industrial
Industrial Metal
Industrial Rock
Instrumental
Instrumental Rock
Intimate
Irish Folk
Islamic Call to Prayer
Italian Opera
Jazz
Jazz Fusion
Jazz Rap
Jingle
Jpop
Jug Band
Juke
Jump Blues
Jungle
K-pop
Kabuki
Kawaii Metal
Kayōkyoku
Klezmer
Koto
Latin
Latin Jazz
Latin Pop
Latin Rock
Lo-ﬁ
Lounge
Lounge Singer
Love Song
Lullaby
Lyric Opera
Mambo
March
Mariachi
Martial Industrial
Mashup
Math Rock
Melancholy
Melismatic
Melliﬂuous
Melodic Death Metal
Melodic Metalcore
Metal
Metalcore
Military
Minimal
Minimal Techno
Minimalism
Mod
Modal Jazz
Modern Classical
Moombahton
Motown
Movie Soundtrack
Mumble Rap
Music Box
Musical Theatre
Musique Concrète
Muzak
Narodna
Narrative
Native American
Neoclassical
Neofolk
Neon Pop
Neurofunk
New Age
New Jack Swing
New Orleans Jazz
New Wave
New York Hardcore
No Wave
Noise
Noise Pop
Noise Rock
Nordic Folk
Nostalgic
Nu Disco
Nu Jazz
Nu Metal
Ode
Opera
Operatic Pop
Orchestral
Organum
Oriental Metal
Outlaw Country
Pagan Metal
Pagode
Parody
Partita
Party
Philadelphia Soul
Piano Blues
Piano Rock
Piedmont Blues
Pipe Band
Plena
Polka
Pop
Pop Punk
Pop Rap
Pop Rock
Post-Bop
Post-Disco
Post-Dubstep
Post-Grunge
Post-Hardcore
Post-Metal
Post-Punk
Post-Rock
Power Electronics
Power Metal
Power Pop
Progressive
Progressive House
Progressive Metal
Progressive Rock
Psybient
Psychedelic
Psychedelic Folk
Psychedelic Pop
Psychedelic Rock
Psychedelic Trance
Psychobilly
Punk
Punk Blues
Punk Jazz
Qawwali
Quebecois Traditional
Quiet Storm
Quintet
Ragga
Ragtime
Rai
Ranchera
Rap
Rap Metal
Rap Rock
Rave
Reggae
Reggaeton
Requiem
Rhapsody
Rhythm and Blues (R&B)
Rock
Rock and Roll
Rock Opera
Rockabilly
Rocksteady
Romantic
Roots Reggae
Roots Rock
Rumba
Russian Folk
Salsa
Samba
Samba Rock
Satire
Scandinavian Metal
Schlager
Schoenberg
Score
Screamo
Sea Shanties
Sega
Semba
Sensitive
Sephardic
Serialism
Shamisen
Shoegaze
Sideshow
Sighing
Singer-Songwriter
Ska
Ska Punk
Skate Punk
Skate Rock
Skiﬄe
Slow Core
Slow Motion
Sludge Metal
Smooth Jazz
Snap
Soca
Soft Rock
Sonata
Songhai
Sonic Texture
Soul
Soul Jazz
Sound Art
Sound Collage
Soundtrack
Southern Gospel
Southern Rock
Space Disco
Space Rock
Spaghetti Western
Spanish Folk
Spectralism
Speed Metal
Spiritual
Spoken Word
Staccato
Stadium Rock
Steelpan
Stoner Rock
Stride
String Quartet
Suﬁ Music
Surf Rock
Swamp Pop
Swamp Rock
Swing
Symphonic
Symphonic Black Metal
Symphonic Metal
Symphonic Pop
Symphonic Rock
Symphony
Synth-pop
Synthwave
Taarab
Tango
Tape Music
Tech House
Techno
Tejano
Texas Blues
Thai Pop
Thrash Metal
Throat Singing
Timba
Traditional
Traditional Folk
Trance
Trap
Tribal
Trip Hop
Tropical House
Tropicália
Trot
Troubadour
Truck Driving Country
Turbofolk
Turntablism
TV Themes
Twee Pop
Twelve-tone
Twist
UK Drill
UK Funky
UK Garage
Uplifting
Urban Contemporary
Urban Folk
Usul
Vallenato
Vaporwave
Vaudeville
Vegas
Venetian Snares
Video Game Music
Viennese Waltz
Viking Metal
Villancicos
Villain Theme
Vintage
Visual Kei
Vocal
Vocal House
Vocal Jazz
Vocal Trance
Vocaloid
Volksmusik
Waltz
War Metal
West Coast Rap
Western
Western Swing
Witch House
World
World Beat
World Fusion
Worship
Xhosa Traditional
Xoomii (Overtone Singing)
Yacht Rock
Yakshagana
Yé-yé
Zamba
Zeuhl
Ziglibithy
Zouglou
Zouk
Zydeco
Tempo Tags:

Here is an organized list with BPM ranges, which are broadly accepted in classical and contemporary music. Keep in mind that these are general guidelines, and actual performance tempos can vary.

Lento to Largo (Very Slow):
Grave: 20-40 BPM.
Largo: 40-60 BPM.
Larghetto: 60-66 BPM.

Adagio (Slow):
Lento: 45-60 BPM.
Adagissimo: Very slow.
Adagio: 66-76 BPM.

Andante (Walking Pace):
Largamente: Broadly.
Andante: 76-108 BPM.
Andantino: Slightly faster than Andante (but sometimes interpreted as slightly slower than Andante).

Moderato (Moderate):
Andante moderato: Between Andante and Moderato.
Moderato: 108-120 BPM.
Allegretto: 112-120 BPM.
Tempo comodo: At a comfortable pace.

Allegro (Fast):
Allegro moderato: 116-120 BPM.
Allegro: 120-168 BPM.
Allegro vivace: 132-140 BPM.
Vivace: 140-176 BPM.
Allegro assai: Very fast.
Molto allegro: Very fast.
Vivacissimo: Very lively and fast.

Presto to Prestissimo (Very Fast):
Allegrissimo or Allegro vivace: 172-176 BPM
Presto: 168-200 BPM
Prestissimo: 200+ BPM

Additional Terms Reﬂecting Change or Character:
Accelerando: Gradually accelerating or speeding up.
Ritardando: Gradually slowing down.
Rallentando: Broadening, often implying a decrease in tempo.
Rubato: Flexible tempo for expressive purposes.
Mosso: Movement, livelier.
Con moto: With motion.
Tempo primo: Return to the ﬁrst tempo.
Doppio movimento: Double the speed.
Sostenuto: Sustained, can imply a slower tempo.
Allargando: Broadening, usually slowing down.
Stringendo: Pressing on faster.
Tranquillo: Tranquilly, can imply a slower tempo.
Con brio: With vigor, implies a lively tempo.
Cantabile: In a singing style, the tempo can vary.
Scherzando: Playful or joking.
Tempo di marcia: March tempo, variable.
Tempo giusto: Strict, exact tempo.
Animato: Animated or lively.

Note: These BPMs are not absolutes, but rather guidelines to help musicians interpret the tempo markings composers use in their scores. The context of the piece, the composer’s era, and stylistic preferences can all inﬂuence the chosen tempo.
Style Keywords:

Ableton
Acid
Acoustic
Aerial
Aesthetic
Aﬄuent
Affordable
Aggressive
Airy
Aleatory
Ambient
Ambulatory
Amp
Ampliﬁed
Analog
Analogous
Angular
Animated
Anodic
Anticipative
Apathy
Apocalyptic
Ardent
Arhythmic
Arrest
Ascending
Aspirational
Assonant
Astonishing
Atmospheric
Attributive
Audacious
Audiophilic
Augmented
Austere
Authentic
Automated Articulation
Avant-garde
Awakening
Aware
Awash
Axial
Backbeat
Balancing
Balladic
Banging
Bark
Baroque
Barrage
Basal
Bass-driven
Bassy
Beaming
Beatiﬁc
Bedazzling
Bellicose
Bending
Bioluminescent
Bipartisan
Biting
Blaring
Blasting
Blended
Blissful
Blooming
Blurred
Booming
Bouncing
Boundless
Bountiful
Brazen
Breathy
Breezy
Brightness
Brisk
Brooding
Bubbling
Buoyant
Burgeoning
Bursting
Buzzing
Cacophony
Cadenced
Calibrated
Call-and-response
Calming
Cambrian
Candid
Cantabile
Capacitive
Captivating
Carbonated
Cascading
Catalytic
Categorical
Cathartic
Cavernous
Celestial Navigation
Cerebral
Chameleonic
Channelized
Chaotic
Characteristic
Charged
Chasing
Chicago
Chilling
Chimerical
Chopped
Chromatic
Cinematic
Circular
Clacking
Clairvoyant
Clamorous
Clarion
Classicalinﬂuence
Clean-cut
Clearheaded
Climactic
Close-knit
Clustered
Coalescent
Cognizant
Coherent
Collapsing
Colossal
Colourful
Combustive
Comforting
Communal
Compact
Compassionate
Compelling
Complete
Complex
Complimentary
Composite
Comprehensive
Concentrated
Conceptual
Conclusive
Concordant
Conducive
Conﬁdent
Conﬂuent
Congenial
Consequential
Considerate
Consistent
Consonant
Constitutive
Contagious
Contemporary
Contemplative
Contextual
Continual
Contrapuntal
Contrasting
Contributory
Convivial
Cool
Copious
Core
Cornerstone
Corporeal
Corrective
Corrosive
Cosmic
Counterpoint
Courageous
Courteous
Covering
Cozy
Cracking
Crackling
Crashing
Creamy
Creative
Crescendoing
Crisp
Critical
Crooning
Cross-rhythmic
Crowning
Crystalline
Cubist
Culminating
Cultural
Cumulative
Curative
Curious
Curling
Current
Cursive
Curt
Cushioned
Customary
Cutting-edge
Cyclic
Dancing
Daring
Darkening
Dazzling
Deafening
Debilitating
Decadent
Decisive
Declamatory
Decomposed
Deconstructed
Deep-rooted
Deﬁant
Deﬁnitive
Deft
Deliberate
Delicate
Delicious
Delirious
Densely
Dependable
Depth
Derivative
Descending
Descriptive
Designative
Desirous
Destined
Detached
Determined
Detroit
Developing
Devotional
Dexterous
Diagonal
Dialogic
Diaphanous
Differing
Diffuse
Digitalized
Dilated
Diminishing
Direct
Dirty
Disappearing
Disarming
Discerning
Discordant
Discrete
Disjunct
Disparate
Dispersed
Displaying
Disruptive
Dissimilar
Distal
Distinct
Distracting
Distributed
Diverse
Divergent
Diverting
Divine
Dizzying
Docking
Dominant
Dotted
Double-time
Downbeat
Downcast
Downward
Dramatic
Dreaming
Drifting
Driving
Dropping
Drowsy
Drumming
Dual
Ductile
Dull
Dynamic
Eager
Early
Earthy
Easing
Ebullient
Eclectic
Economic
Ecstatic
Edifying
Editorial
Educated
Effective
Effervescent
Effortless
Elaborate
Elastic
Electrifying
Elegant
Elemental
Elevated
Eliciting
Elusive
Emancipated
Embellished
Emblematic
Embodied
Emboldened
Embryonic
Emetic
Eminent
Emotional
Empathetic
Emphatic
Empirical
Enamored
Encapsulated
Enchanted
Encompassing
Encouraging
Endearing
Endemic
Endless
Endorsing
Energetic
Energizing
Enforced
Engaged
Engaging
Enigmatic
Enjoyable
Enlightened
Enlivening
Enormous
Enrapturing
Enriching
Ensuing
Entangled
Enterprising
Entertaining
Enthralling
Enthusiastic
Entire
Entropic
Environmental
Envisioned
Episodic
Equalized
Equanimous
Equitable
Equivalent
Erudite
Escalating
Esoteric
Essential
Established
Esteemed
Eternal
Ethereal
Euphonic
Euphoric
Evanescent
Evocative
Evolving
Exact
Exalted
Exceeding
Excellent
Exceptional
Excessive
Excitable
Exciting
Exclusive
Exemplary
Exhaustive
Existential
Exotic
Expanding
Expansive
Expectant
Experimental
Explorative
Explosive
Expressive
Exquisite
Extended
Extensive
External
Extraordinary
Extravagant
Extreme
Exuberant
Fabulous
Faceted
Fading
Fanciful
Fantastic
Far-reaching
Fascinating
Fashionable
Fast
Fast-paced
Fathomless
Favorable
Fearless
Feathery
Feline
Fervent
Festive
Fiery
Filigreed
Filtered
Final
Fine-tuned
Finest
Fire
Firebrand
First-rate
Fitting
Flammable
Flawless
Flickering
Floating
Flowing
Fluid
Fluttering
Flying
Focused
Foreshadowing
Formative
Formidable
Forsaking
Forward-thinking
Foundational
Fragrant
Free-ﬂowing
Freestyle
Fresh
Frenetic
Frequent
Friendly
Frightening
Frisky
Frolicking
Frontline
Frosty
Fruitful
Full-bodied
Full-scale
Functional
Fundamental
Funky
Furious
Furtive
Futuristic
Galactic
Galvanizing
Game-changing
Gapless
Garrulous
Gathering
Gaunt
Gay
Generative
Generous
Genial
Gentle
Genuine
Geometric
Giddy
Gigantic
Gilded
Glimmering
Glistening
Glittering
Global
Glorious
Glossy
Glowing
Graceful
Gracious
Gradual
Grand
Grandiose
Graphic
Grateful
Grave
Grazing
Great
Greedy
Gripping
Groundbreaking
Growing
Grumbling
Guarded
Guiding
Gushing
Gustatory
Gusty
Halcyon
Hammering
Handcrafted
Hands-on
Handy
Happening
Harmonious
Haunting
Head-turning
Heartfelt
Heart-pounding
Heart-stopping
Heartwarming
Heavy
Heedful
Heightened
Heirloom
Helical
Helpful
Hermetic
Heroic
Heterogeneous
Hidden
High-deﬁnition
High-ﬁdelity
High-level
High-quality
High-speed
High-spirited
Highly-effective
Highly-responsive
Hilarious
Hip
Historic
Holistic
Homage
Homegrown
Homely
Honest
Honorable
Hopeful
Horizon
Horrifying
Hospitable
Hot
Huge
Human
Humble
Humid
Humorous
Hypnotic
Iconic
Ideal
Identical
Idiosyncratic
Idolized
Illuminated
Illuminating
Illusive
Imaginative
Immaculate
Immense
Immersive
Immediate
Immortal
Immutable
Impacted
Impassioned
Impelling
Imperative
Imperceptible
Impressive
Improved
Improvisational
Incessant
Incisive
Inclusive
Incomparable
Inconceivable
Incredible
Incremental
Indefatigable
Indelible
Independent
Indestructible
Indicative
Indispensable
Individual
Indomitable
Indulgent
Industrious
Ineffable
Inescapable
Inevitable
Inexhaustible
Infamous
Infectious
Infernal
Inﬁnite
Inﬂuential
Informative
Ingenious
Inherent
Inimitable
Inner
Innocent
Innovative
Inquisitive
Insightful
Inspirational
Inspired
Instantaneous
Instinctive
Instructive
Instrumental
Integral
Integrated
Intellectual
Intelligent
Intense
Intensive
Intent
Interactive
Intercontinental
Interesting
Internal
International
Interpretative
Interstellar
Intertwined
Intimate
Intoxicating
Intricate
Intriguing
Intrinsic
Introspective
Intuitive
Inventive
Invigorating
Invincible
Inviting
Invulnerable
Iridescent
Irreplaceable
Irresistible
Isolated
Iterative
Jacking
Jagged
Jarring
Jaunty
Jazzy
Jealous
Jittery
Jovial
Joyful
Joyous
Jubilant
Judicious
Juggernaut
Jumbled
Jumping
Juncture
Justiﬁable
Justiﬁed
Juvenile
Kaleidoscopic
Keen
Key
Kickstarting
Kind
Kind-hearted
Kinetic
Kinetically
King-sized
Kinky
Kissable
Knack
Knockout
Knowable
Knowledgeable
Known
Kooky
Labyrinthine
Laced
Lachrymose
Lacking
Laconic
Laid-back
Lambent
Laminar
Landmark
Languid
Lapping
Large
Larger-than-life
Lasting
Lateral
Laughing
Lavish
Layered
Leading
Lean
Leaping
Learnable
Learned
Leery
Legendary
Legible
Legit
Legitimate
Lengthy
Lenticular
Lethal
Level-headed
Liberating
Liberal
Liberated
Libidinous
Licking
Lifelike
Lighthearted
Lightning-fast
Likable
Limber
Liminal
Limitless
Lingering
Liquid
Lissome
Literary
Lively
Loaded
Lofty
Logarithmic
Logical
Long-lasting
Loquacious
Lovable
Lovely
Low-end
Lucid
Lucrative
Luminous
Lush
Luxuriant
Luxurious
Lyrical
Magnetic
Magniﬁcent
Majestic
Major
Malleable
Manic
Manifest
Manifold
Mapped
Marbled
Marginal
Marked
Marvelous
Masculine
Massive
Masterful
Masterly
Matchless
Material
Maternal
Mathematical
Matted
Mature
Maverick
Maximum
Meandering
Meaningful
Measured
Mechanical
Meditative
Melancholy
Mellow
Melodic
Melodious
Memorable
Menacing
Mental
Meow
Merciful
Mercurial
Merging
Mesmeric
Mesmerizing
Metabolic
Metamorphic
Meteoric
Methodical
Metric
Miami
Microscopic
Middle
Mighty
Milder
Milestone
Military
Milky
Mimetic
Mind-bending
Mind-blowing
Mindful
Minimal
Minor
Miraculous
Mirthful
Mischievous
Mission-critical
Misty
Mixed
Mobile
Modal
Modern
Modest
Modulated
Moist
Molecular
Momentary
Momentous
Monolithic
Monotonic
Monumental
Moody
Morphing
Motional
Motivated
Motivating
Motivational
Motoric
Mountainous
Moving
Multichannel
Multicolored
Multidimensional
Multifaceted
Multifarious
Multilayered
Multiphonic
Multiplicative
Multitimbral
Mundane
Musical
Musky
Musing
Mutable
Mutual
Mysterious
Mystic
Mystical
Narrative
Nascent
Nasty
National
Native
Natural
Nautical
Navigable
Near
Nebulous
Necessary
Neck-breaking
Nectarous
Needy
Negative
Neglected
Negotiable
Neighborly
Nervous
Nestled
Networked
Neural
Neutral
New
New-age
NewYork
Next-level
Nice
Nifty
Nimble
Nippy
Noble
Nocturnal
Noiseless
Noisy
Nonchalant
Nondescript
Nonlinear
Nonstop
Normal
Notable
Noted
Noteworthy
Novel
Nuanced
Nuclear
Numinous
Nurturing
Obedient
Objective
Obliging
Obscure
Observant
Obsessed
Obsessional
Obsolete
Obstinate
Obtuse
Obvious
Occasional
Occupational
Oceanic
Odd
Offbeat
Oﬃcial
Oily
Ominous
Omnipotent
Omniscient
On-point
Ongoing
Onset
Open
Open-ended
Operatic
Opportune
Opposite
Optimal
Optimistic
Optional
Opulent
Oracular
Orbital
Orchestrated
Orderly
Organic
Organizational
Oriented
Original
Ornamental
Oscillating
Otherworldly
Outgoing
Outlandish
Outlined
Outrageous
Outstanding
Oval
Overarching
Overdriven
Overﬂowing
Overjoyed
Overlapping
Overloaded
Overlooked
Overpowering
Overwhelming
Paced
Paciﬁc
Painstaking
Palatial
Palpable
Panoramic
Parabolic
Parallel
Paramount
Parched
Particular
Passionate
Passive
Pastoral
Patched
Path-breaking
Patient
Patriotic
Patterned
Peaceful
Peak
Pearly
Peppy
Perceptive
Percussive
Perfect
Perforated
Perilous
Perky
Permanent
Permeable
Permissive
Perpetual
Persistent
Persuasive
Pertinent
Pervasive
Pessimistic
Petite
Phantasmagoric
Phenomenal
Philosophical
Phonic
Photogenic
Physical
Picky
Picturesque
Piercing
Pilgrim
Pioneering
Piquant
Pitch-perfect
Pivotal
Placid
Plain
Planar
Plangent
Plastic
Platonic
Plausible
Playful
Pleading
Pleasing
Plentiful
Pliable
Poetic
Poignant
Pointed
Polished
Polite
Political
Polychromatic
Polyphonic
Ponderous
Poofy
Pop
Popping
Popular
Poreless
Portentous
Positive
Possessive
Possible
Post-modern
Potent
Powerful
Practical
Pragmatic
Pragmatical
Praiseworthy
Prancing
Precarious
Precise
Predatory
Predominant
Preferable
Pregnant
Prehistoric
Preliminary
Premier
Premium
Preoccupied
Preparatory
Prepared
Preponderant
Prepossessing
Prerequisite
Prescient
Present
Presidential
Pressing
Prestigious
Pretty
Prevailing
Prevalent
Priceless
Prickly
Primary
Prime
Princely
Principal
Pristine
Private
Pro
Proactive
Probable
Procedural
Processional
Prodigious
Productive
Professional
Proﬁcient
Profound
Progressive
Proliﬁc
Prominent
Promising
Prompt
Proper
Prophetic
Propitious
Proportional
Proprietary
Prospective
Prosperous
Protective
Proud
Proven
Provocative
Prudent
Psychedelic
Psychological
Public
Pulsating
Pulsing
Punchy
Punctual
Pungent
Pure
Purposeful
Pushing
Quaint
Qualiﬁed
Qualitative
Quality
Quantitative
Quantum
Quarrelsome
Quartered
Quasi
Queasy
Querulous
Questioning
Quick
Quicksilver
Quiet
Quintessential
Quirky
Quixotic
Quotable
Radiant
Radical
Radioactive
Raging
Rainy
Rampant
Rapid
Rapturous
Rational
Raw
Razor-sharp
Reaching
Reactive
Readable
Ready
Real
Realistic
Rear
Reasonable
Reassuring
Rebel
Rebellious
Rebirth
Receding
Reciprocal
Reckless
Recognizable
Recommended
Reconciling
Recondite
Record-breaking
Recovering
Recurring
Red
Redeﬁning
Redemptive
Redolent
Reduced
Redundant
Reﬂective
Reformative
Refreshing
Regal
Regional
Registered
Regressive
Regular
Rehabilitative
Reimagined
Reinforced
Reinvigorated
Reiterative
Rejecting
Relatable
Relaxed
Relentless
Relevant
Reliable
Relieved
Remarkable
Reminiscent
Remissive
Remote
Renegade
Renewed
Renowned
Reparative
Repetitive
Replenished
Reported
Representative
Repressed
Reproductive
Reputable
Required
Rescued
Research
Resilient
Resolute
Resonant
Resounding
Resourceful
Respectable
Respected
Responsive
Restful
Restless
Restorative
Restrained
Resultant
Resurgent
Retail
Retained
Retentive
Retrospective
Revelatory
Reverberant
Revered
Reverent
Reversible
Revitalizing
Revolutionary
Rewarding
Rhapsodic
Rhythmic
Rich
Righteous
Rigid
Ringing
Rippling
Risky
Ritualistic
Riveting
Roaring
Robotic
Robust
Rocking
Rollicking
Romantic
Room-ﬁlling
Rooted
Rosy
Rotating
Rough
Rounded
Rousing
Routine
Royal
Rugged
Ruling
Rumbling
Running
Rushing
Rustic
Ruthless
Sacred
Sacriﬁcial
Sad
Safe
Sagacious
Sailing
Saintly
Salient
Salty
Salubrious
Salutary
Salvaged
Sampladelic
Sanctiﬁed
Sanguine
Sapid
Sappy
Sarcastic
Sassy
Satiated
Satisfactory
Satisﬁed
Saturating
Saucy
Savory
Scalding
Scaling
Scandalous
Scant
Scenic
Schematic
Scholarly
Scientiﬁc
Scintillating
Scoﬃng
Scorching
Scornful
Scouting
Scrappy
Screened
Scribbled
Scripted
Scrutinized
Sculptural
Sealed
Seamless
Searching
Seasonal
Secluded
Second
Secret
Sectarian
Secular
Secure
Sedate
Seductive
Seeming
Segmented
Selective
Self-assured
Self-evident
Self-explanatory
Self-reliant
Self-suﬃcient
Selling
Semantic
Seminal
Sensational
Senseless
Sensible
Sensitive
Sensual
Sentimental
Separate
Serene
Serial
Serious
Serpentine
Servile
Settled
Severed
Sexy
Shading
Shady
Shallow
Shaping
Shared
Sharp-witted
Sharpened
Shattering
Sheen
Shifting
Shimmering
Shiny
Shocking
Shooting
Short
Shouting
Showy
Shrewd
Shrill
Shrouded
Shuﬄing
Shy
Sibilant
Sick
Side-splitting
Signiﬁcant
Silent
Silken
Silky
Silly
Silver
Silver-tongued
Simplistic
Sincere
Sinewy
Singable
Singular
Sinister
Sinking
Siren
Sizable
Skeletal
Skeptical
Skillful
Skimpy
Skinny
Sky-high
Slamming
Slanderous
Slapstick
Sleek
Sleepy
Slick
Slight
Slim
Slipping
Sloppy
Sloshing
Slow
Sluggish
Sly
Smacking
Small
Smart
Smashing
Smoggy
Smooth
Smothering
Smoldering
Snaking
Snappy
Sneaky
Snug
Soaring
Social
Societal
Soft
Softened
Soiled
Solar
Solemn
Solid
Solitary
Somatic
Somber
Sonant
Sonic
Sonorous
Soothing
Sophisticated
Sordid
Sore
Sorrowful
Soulful
Sound
Sounding
Sour
Sovereign
Spacious
Spangled
Spanning
Sparkling
Sparse
Spatial
Speaking
Special
Specialized
Speciﬁc
Speciﬁed
Spectacular
Spectral
Speculative
Speechless
Speedy
Spellbinding
Spicy
Spiky
Spinal
Spinning
Spiraled
Spirited
Spiritual
Splendid
Splintered
Split
Spoken
Spontaneous
Sportive
Spotless
Spotlighted
Sprawling
Sprightly
Springy
Sprinkled
Sprinting
Spry
Spunky
Square
Squeaky
Squealing
Squirmy
Stabilized
Staccato
Stacked
Staggering
Stagnant
Stained
Stalwart
Staminal
Standardized
Standing
Stark
Startling
Statuesque
Staunch
Steady
Stealthy
Steamy
Steely
Stellar
Stemming
Stentorian
Stepwise
Stereophonic
Sterling
Sticking
Sticky
Stiff
Stimulating
Stingy
Stippled
Stirring
Stocky
Stony
Stopping
Stormy
Straightforward
Strained
Strategic
Stratospheric
Streetwise
Strength
Stressful
Stretching
Striated
Strident
Striking
Stringent
Stripped
Strong
Structural
Studied
Stuffy
Stumbling
Stunned
Stunning
Stupendous
Sturdy
Stylish
Subdued
Subjective
Sublime
Subliminal
Submerged
Subsequent
Subsidiary
Substantial
Substantive
Subtle
Successful
Successive
Succinct
Succulent
Sudden
Suffering
Suﬃcient
Sugary
Suggestive
Suitable
Sultry
Summative
Sumptuous
Sunny
Super
Superb
Supercilious
Superﬂuous
Superior
Supernatural
Supple
Supportive
Supreme
Sure
Surging
Surly
Surpassing
Surprising
Surreal
Surrounding
Surveying
Survival
Sustained
Svelte
Swaggering
Swarming
Sweeping
Sweet
Swelling
Swift
Swirling
Swooning
Syllabic
Symbiotic
Symbolic
Symmetrical
Sympathetic
Symphonic
Synchronous
Synoptic
Syntactic
Synthetic
Systematic
Systemic
Tactful
Tactile
Tailored
Tainted
Talented
Tame
Tangible
Tangy
Tantalizing
Tapered
Tardy
Targeted
Tasteful
Tasty
Taut
Teasing
Technical
Technological
Tectonic
Tedious
Teen
Telling
Tempered
Tempestuous
Temporal
Temporary
Tempting
Tenacious
Tending
Tender
Tense
Tentative
Tepid
Terminal
Terriﬁc
Territorial
Tertiary
Testing
Textural
Thankful
Thematic
Theoretical
Therapeutic
Thick
Thieving
Thin
Thinking
Thorny
Thoughtful
Thrashing
Threadbare
Threatening
Thrifty
Thrilling
Thriving
Throbbing
Thronging
Through
Throwing
Thrustful
Thudding
Thunderous
Tidy
Tight
Timeless
Timely
Timid
Tingling
Tinkling
Tinted
Tiny
Tired
Titillating
Titular
Toasty
Tolerant
Tonal
Tongue-in-cheek
Tonic
Top-notch
Topical
Topping
Torrid
Total
Touching
Tough
Tractable
Traditional
Tragic
Trailblazing
Tranquil
Transcendent
Transcendental
Transient
Translucent
Transparent
Transversal
Trapped
Travelling
Treacherous
Trembling
Tremendous
Trending
Trendy
Triangular
Tricky
Triggered
Trim
Trippy
Triumphant
Trivial
Trodden
Tropical
Troubling
True
Trusting
Trustworthy
Truthful
Tumultuous
Tuneful
Turbulent
Turgid
Turning
Tutelary
Twinkling
Twirling
Twisted
Twitchy
Typical
Ubiquitous
Ugly
Ultimate
Ultra
Ultra-modern
Unabashed
Unadulterated
Unaffected
Unanimous
Unassuming
Unattainable
Unavoidable
Unaware
Unbearable
Unbeatable
Unbelievable
Unbiased
Unbound
Unbreakable
Uncanny
Unceasing
Uncertain
Unchanged
Uncharted
Uncluttered
Uncomfortable
Uncommon
Uncomplicated
Uncompromising
Unconcerned
Unconditional
Unconventional
Uncovered
Undeniable
Underestimated
Underlying
Understated
Understandable
Understood
Undervalued
Undeterred
Undeveloped
Undisputed
Undisturbed
Undivided
Undulating
Unearthly
Uneasy
Unequaled
Unequivocal
Unerring
Unethical
Uneven
Unexpected
Unfailing
Unfaltering
Unfamiliar
Unfathomable
Unfavorable
Unfeeling
Unfettered
Unﬁlled
Unﬁnished
Unﬂappable
Unﬂinching
Unfocused
Unforgettable
Unforgiving
Unformed
Unfounded
Unfurling
Unguarded
Unhindered
Unholy
Unifying
Unilateral
Unique
United
Universal
Unjust
Unkempt
Unknowable
Unknown
Unlawful
Unleashed
Unlikely
Unlimited
Unlined
Unmistakable
Unmitigated
Unmoved
Unnatural
Unnecessary
Unnerving
Unnoticed
UnobtrusiveUnoﬃcial
Unparalleled
Unplanned
Unpleasant
Unpolished
Unpredictable
Unpretentious
Unprincipled
Unproductive
Unprofessional
Unproﬁtable
Unqualiﬁed
Unquestionable
Unquestioned
Unquiet
Unraveling
Unreal
Unrealistic
Unrehearsed
Unrelenting
Unreliable
Unreserved
Unresolved
Unrest
Unrestrained
Unrivaled
Unruﬄed
Unsaid
Unscathed
Unseen
Unsettled
Unshakable
Unshaped
Unsigned
Unsophisticated
Unspeakable
Unspoken
Unstable
Unstoppable
Unstructured
Unsubstantiated
Unsuccessful
Unsuitable
Unsung
Unsupported
Unsure
Unsuspecting
Untainted
Untamed
Untapped
Untested
Unthinkable
Unthreatening
Untidy
Untimely
Untouched
Untrained
Untreated
Untried
Untrue
Untrusted
Unusual
Unveiled
Unwavering
Unwieldy
Unwilling
Unwise
Unwitting
Unworldly
Unworthy
Upbeat
Upcoming
Updated
Upfront
Uphill
Upholding
Uplifting
Upper
Upright
Upset
Upstanding
Upstream
Upward
Urban
Urgent
Usable
Used
Useful
Useless
Ushered
Usual
Utilitarian
Utilized
Utmost
Utter
Uttermost
Vacant
Vacuous
Vague
Valiant
Valid
Valorous
Valuable
Vanishing
Vapid
Variable
Varied
Variegated
Various
Vast
Vaulting
Veiled
Venerable
Venerated
Venturesome
Veracious
Verbal
Verdant
Veriﬁable
Veriﬁed
Veritable
Vernacular
Versatile
Versed
Vested
Vexing
Vibrant
Vicarious
Vicious
Victorious
Vigilant
Vigorous
Vile
Vindicated
Vindictive
Vintage
Violent
Viral
Virtuous
Virulent
Visible
Visionary
Vital
Vivacious
Vivid
Vocal
Vociferous
Vogue
Voiceless
Volatile
Voluminous
Volunteer
Voracious
Vortex
Vulnerable
Wacky
Wailing
Wakeful
Wandering
Wan
Wanting
Warlike
Warm
Warm-hearted
Warming
Warped
Wary
Wasteful
Watchful
Watered-down
Watery
Wavering
Waxing
Weak
Wealthy
Wearable
Wearisome
Weary
Weightless
Weird
Welcome
Well-advised
Well-appointed
Well-balanced
Well-behaved
Well-bred
Well-built
Well-conceived
Well-considered
Well-crafted
Well-deﬁned
Well-deserved
Well-developed
Well-disposed
Well-documented
Well-done
Well-earned
Well-educated
Well-established
Well-expressed
Well-founded
Well-groomed
Well-grounded
Well-informed
Well-intentioned
Well-known
Well-liked
Well-made
Well-managed
Well-mannered
Well-meaning
Well-measured
Well-off
Well-ordered
Well-planned
Well-played
Well-prepared
Well-preserved
Well-produced
Well-read
Well-received
Well-regarded
Well-rounded
Well-spoken
Well-suited
Well-supported
Well-thought-of
Well-thought-out
Well-timed
Well-to-do
Well-traveled
Well-used
Well-versed
Well-wishing
Well-worn
Welcoming
Western
Wet
Whimsical
Whirling
Whispered
White
Whole
Wholesome
Wicked
Wide
Wide-eyed
Wide-ranging
Widespread
Wild
Willful
Willing
Willow
Wily
Winding
Windy
Winged
Winning
Winsome
Wise
Wishful
Wistful
Witty
Wizardly
Wobbly
Woeful
Wonderful
Wondrous
Wooing
Wordless
Workable
World-class
Worldly
Worn
Worried
Worrying
Worse
Worshipful
Worst
Worthless
Worthwhile
Worthy
Wounding
Wrangling
Wrathful
Wreaking
Wreathed
Wrenching
Wriggling
Wrinkled
Writhe
Writing
Wrong
Wrought
Wry
Xenial
Xenophobic
Xeric
Xylographic
Yawning
Yearning
Yeasty
Yelling
Yellow
Yielding
Yoga
Yonder
Young
Youthful
Yummy
Zealous
Zenith
Zero
Zigzag
Zippy
Zonal
Zoological
Zooming

108 Example Prompts for AI Music:

Here is a list of concise prompts for generating AI music (particularly dance music), each fitting within 117 to 120 characters for optimal character use and clarity. These prompts cover a range of music sub-genres.

Punchy 4/4 beats, electro bass, catchy synths, pop vocals, bright pads, club-ready mixes, energetic drops
Driving basslines, crisp snares, layered leads, vocal hooks, uplifting melodies, progressive build-ups
Groovy disco beats, funky bass, retro synths, soulful vocals, smooth transitions, feel-good vibes
Hard-hitting drums, trance synths, euphoric rises, massive drops, crowd chants, festival anthems
Minimal techno rhythms, deep bass, ambient pads, sparse vocals, hypnotic loops, dark club sounds
Tropical house vibes, steel drums, catchy melodies, relaxed beats, sun-kissed chords, beach party
Dubstep wobbles, heavy drops, gritty basslines, syncopated rhythms, dark atmospheres, intense energy
Classic house 4/4 beats, piano stabs, soulful vocals, high energy builds, hands-in-the-air moments
Future bass chords, snappy snares, vocal chops, lush synths, dreamy bridges, pop crossover hits
Tech house grooves, percussive bass, robotic vocals, funky elements, deep drops, rhythmic energy
Chillwave textures, slow beats, synth pads, nostalgic melodies, dreamy vocals, relaxed moods
Bouncy electro beats, distorted bass, digital synths, dynamic drops, high octane sounds, club bangers
Acid house squelches, 303 bass, trippy layers, rave stabs, underground tones, warehouse vibes
Synthwave retro futures, neon pads, driving basslines, arpeggiated melodies, cinematic ﬂair
Drum and bass breaks, fast tempo, heavy bass, intricate rhythms, energetic patterns, jungle roots
Afrobeat rhythms, jazzy horns, deep percussion, vibrant vocals, infectious beats, sunny grooves
Ambient techno landscapes, subtle kicks, deep space pads, minimalist vibes, introspective sound
Moombahton rhythms, reggaeton beats, horn blasts, dancehall vibes, energetic vocals, party hits
Big room anthems, epic leads, thunderous drops, crowd hyping builds, festival mainstage hits
Liquid funk smoothness, melodic basslines, rolling drums, soulful vocals, airy pads, ﬂowing rhythms
Psytrance journeys, fast beats, psychedelic layers, alien synths, trance leads, spiritual dance
Swing house grooves, brass sections, swing rhythms, dance beats, vintage feels, electro-swing
Hardstyle energy, distorted kicks, aggressive synths, raw leads, climactic builds, intense drops
Deep dubstep bass, spaced-out synths, slow tempos, sub-bass weights, dark vibes, gritty textures
Garage house shuﬄes, skippy beats, bass stabs, chopped vocals, UK vibes, club classics
Vocal trance harmonies, uplifting melodies, huge synths, emotional builds, peak time anthems
Industrial techno power, mechanical beats, noise elements, dark atmospheres, underground strength
Balkan beats mix, gypsy brass, energetic drums, folk melodies, cultural fusion, dance celebrations
Latin house ﬂavors, percussion rolls, vibrant beats, salsa hooks, sunlit vibes, danceﬂoor ﬁllers
Ghetto house funk, juke beats, rapid-ﬁre snares, vocal loops, Chicago roots, dance battles
Electro swing modernity, catchy brass, old-school mix, upbeat rhythms, nostalgic yet fresh
Trap beats, hip-hop inﬂuences, sub-bass layers, snappy snares, catchy hooks, urban dance
Deep progressive ﬂows, long builds, complex layers, emotional moments, hypnotic vibes
Breakbeat energy, funky breaks, old school samples, rave signals, dynamic beats, break dancing
Nu-disco delights, modern funk, smooth basslines, glittering synths, danceﬂoor grooves
Ambient house blends, slow beats, spacey synths, meditative states, deep thoughts, chill zones
Speed garage bass, chopped vocals, fast beats, UK underground, gritty basslines, club nostalgia
Melodic techno depth, progressive synths, emotional rises, deep bass, contemplative moments
Reggaeton rhythms, Latin drums, catchy choruses, party vibes, urban beats, dance moves
French house ﬁlters, disco samples, smooth cuts, groovy bass, stylish beats, chic sounds
Jumpstyle kicks, hard beats, energetic rhythms, dance competitions, Euro vibes, crowd jumpers
Electro house drops, synth leads, dynamic beats, club energy, peak moments, high excitement
Glitch hop bounces, syncopated beats, digital glitches, funky breaks, innovative sounds
Lo-ﬁ house moods, vinyl textures, smooth loops, laid-back vibes, nostalgic beats, chill dance
Future house basslines, bouncy drops, harmonic synths, pop elements, festival favorites
Bass house wobbles, dirty bass, rhythmic drops, energy spikes, club hits, danceﬂoor shake-ups
Scandinavian disco, smooth synths, melodic lines, laid-back rhythms, cool elegance, dance chill
Downtempo grooves, slow beats, thick bass, atmospheric layers, introspective vibes, lounge sounds
Goa trance trips, Eastern melodies, fast tempos, psychedelic experiences, spiritual dances
Eurodance classics, catchy hooks, upbeat tempos, synth melodies, 90s nostalgia, party starters
Trance anthems, big leads, dreamy vocals, vast builds, emotional climaxes, dance epics
Dance-pop catchy melodies, upbeat rhythms, pop vocals, radio-friendly hooks, chart-toppers
Electroclash grit, punk inﬂuences, synthetic beats, rebellious tones, club rawness
UK funky rolls, Afro-beats, snappy percussion, vocal cuts, rhythmic hooks, dance delights
Futurepop synths, catchy choruses, upbeat tempos, electronic layers, pop crossover, radio hits
Space disco grooves, funky rhythms, electronic beats, cosmic vibes, dance adventures
Grime beats, UK street styles, heavy bass, rapid ﬂows, urban narratives, dance grime
Kuduro rhythms, Angola beats, energetic dances, cultural drums, vibrant scenes, festive spirits
Footwork jitter, rapid beats, looping samples, Chicago roots, dance duels, quick moves
2-step UK beats, skippy rhythms, bass underlines, garage vocals, smooth transitions, club staples
IDM experiments, complex rhythms, electronic textures, cerebral sounds, dance intellect
Hard dance thumps, high energy, fast beats, uplifting synths, stamina tests, rave scenes
Soca rhythms, Caribbean beats, joyful dances, steel drums, festive moods, carnival spirits
Minimal house subtlety, deep beats, micro melodies, sparse arrangements, club minimalism
Italo disco heritage, synth melodies, dance beats, nostalgic vibes, European ﬂair, retro dance
Hard trance synths, rapid beats, intense builds, emotional releases, dance power
Seapunk digital waves, aquatic synths, vibrant beats, internet roots, oceanic dance
Bubblegum bass, hyper pop elements, catchy lyrics, vibrant beats, playful sounds, dance pop
Electroneuro beats, cybernetic rhythms, electronic pulses, futuristic sounds, digital dances
Amapiano smooth jazz, deep house elements, African rhythms, soulful vocals, dance vibes
Highlife grooves, Ghana rhythms, guitar bands, joyful beats, cultural dance, festive vibes
Bounce music, New Orleans roots, call-and-response vocals, energetic beats, community dance
Witch house spells, dark synths, occult themes, eerie sounds, mystical dance, shadowy beats
Vaporwave aesthetics, retro samples, chopped beats, nostalgic moods, slow dance, dreamy vibes
Jersey club kicks, rapid chops, bass bumps, vocal loops, East Coast style, dance battles
Changa tuki beats, Venezuelan rhythms, hard percussion, energetic dances, cultural explosions
Drill bass heavy, street tales, dark synths, UK grime inﬂuences, urban beats, dance drill
Digital cumbia rhythms, Latin beats, electronic mixes, cultural fusion, vibrant dances
Hard bass Russian style, aggressive synths, rhythmic beats, dance battles, cultural moves
Turbofolk energy, Balkan beats, cultural melodies, vibrant synths, party dance, regional hits
Pumping house beats, energetic basslines, vocal hooks, dance rhythms, club nights, groove sessions
Bassline drives, heavy drops, UK bass culture, catchy melodies, night energy, dance moves
Melbourne bounce offbeats, hyped drops, energetic beats, party anthems, Aussie vibes
Detroit techno roots, mechanical synths, repetitive beats, urban stories, dance innovations
Gqom beats, Durban rhythms, minimalistic layers, raw percussions, cultural dance, South African
Synthpop melodies, electronic beats, catchy hooks, 80s vibes, dance nostalgia, pop inﬂuences
New rave ﬂashes, bright synths, energetic beats, indie dance, modern grooves, youthful energy
Crunk beats, Southern rhymes, heavy bass, hype vocals, urban dance, energetic moves
Shuﬄe dance beats, quick steps, rhythmic energy, footwork focus, Melbourne roots
Balearic beats, Mediterranean rhythms, chill vibes, sunset dances, island sounds
Dark electro shadows, intense synths, brooding atmospheres, club darkness, dance mystery
Cumbia digital, South American beats, electronic fusion, cultural dance, vibrant party
Riddim dubstep, heavy bass drops, syncopated beats, intense energy, dance battles
Trapstep blends, trap rhythms, dubstep bass, heavy drops, hybrid energy, intense dance
Eurobeat fast tempos, intense synths, high energy, dance competitions, driving beats
Azonto beats, Ghanaian dance moves, afro rhythms, catchy hooks, vibrant scenes
Footwork fast beats, complex rhythms, juke inﬂuence, dance competition, Chicago style
Grindie UK indie, grime beats, rock elements, cultural blend, energetic dances, urban crossover
Disco polo vibes, Eastern European roots, catchy choruses, dance beats, regional pop
Hardcore techno, rapid beats, distorted bass, rave energy, dance endurance, intense scenes
Juke footwork, fast tempo, rhythmic complexity, dance duels, Chicago energy, beat experiments
Fidget house wobbles, quirky bass, fun beats, dance energy, playful sounds, club nights
Dancehall beats, Caribbean ﬂows, rhythmic hooks, party moods, island vibes, ﬂoor ﬁllers
Folktronica blends, organic sounds, electronic beats, cultural fusion, rhythmic dances
Hyperpop glitches, vibrant synths, catchy melodies, pop energy, futuristic sounds, dance hits
Makina rapid beats, Spanish energy, hard dance, rhythmic bass, cultural vibes, intense sessions
Tribal house drums, ethnic beats, deep grooves, cultural rhythms, dance rituals
Glitchcore digital errors, intense beats, chaotic synths, avant-garde dance, disruptive rhythms

Techno-Specific Keywords:

Acid techno
Alien
Ambient techno
Analog synths
Animated
Arpeggiated patterns
Atmospheric textures
Bass-heavy
Beat-driven
Berlin techno
Bleep techno
Breakbeat inﬂuences
Bounce
Chicago roots
Chopped vocals
Club anthems
Colombian
Complex layering
Computer-generated sounds
Cosmic soundscapes
Culturally reﬂective
Danceﬂoor ﬁllers
Dark techno
Detroit techno origins
Digital effects
Distinctive basslines
Drum machines
Dub techno
Eclectic samples
Electronic body music (EBM) inﬂuences
Emotional builds
Energetic rhythms
Evolving soundscapes
Experimental sounds
Fast-paced
Festival favorites
Filter sweeps
Futuristic themes
German techno
Glitch elements
Groove-oriented
Hard techno
Harmonic mixing
High BPM
Hypnotic loops
Iconic 303 basslines
Immersive experiences
Industrial techno
Innovative production techniques
Intense energy
Jacking beats
Juxtaposition of organic and synthetic sounds
Kicks and snares
Kraftwerk inﬂuences
Layered textures
LFO modulation
Lo-ﬁ techno
Loop creation
Lush pads
Machine funk
Melodic techno
Minimal techno
Modular synths
Moody atmospheres
Multi-layered rhythms
Nostalgic samples
Nuanced sound design
Off-kilter rhythms
Organic
Ominous vibes
Open-air festival sounds
Percussive patterns
Pioneering artists
Pitch-bending
Plastikman inﬂuence
Polyphonic synths
Progressive techno
Pulsating bass
Quirky effects
Quixotic melodies
Rave culture
Raw energy
Reverb-drenched
Rhythmic complexity
Robotic vocals
Roland TR-808 and TR-909
Romanian
Russian
Sampling innovation
Sci-ﬁ inﬂuences
Sequential drum patterns
Sidechain compression
Sonic experimentation
Spatial effects
Spectral manipulation
Staccato synths
Sub-bass frequencies
Synchronized light shows
Tape loops
Tech
Techno futurism
Tek
Tekno
Textural contrasts
Throbbing bass
Time-stretched vocals
Trance-like states
Tribal rhythms
Trippy visuals
UK techno
Underground
Underground resistance
Unpredictable drops
Upfront rhythm sections
Vangelis-inspired ambience
Vinyl crackle
Vocoder use
Voluminous soundscapes
Warehouse parties
Warm analog warmth
Waveform manipulation
Whirring machinery sounds
Xylophonic sounds
Youth culture reﬂection
Zeitgeist of digital age
Zenith-reaching builds

Bonus Lyrical Keywords:

303 acid bassline
808 beats
909 beats
A cappella
Acoustic breakdown
Ambient interlude
Arpeggiated intro
Autotune
Autotune effect
Backing vocals
Ballad
Ballad tempo
Baroque
Baroque pop texture
Bass drop
Beat switch
Beatboxing
Bluesy
Bluesy guitar solo
Brass stab
Brass melody
Brass harmonies
Breakdown
Bridge
Celtic
Celtic melody
Chamber music section
Chant
Chillwave synth
Chiptune effects
Chorus
Climactic crescendo
Club
Club beat
Counterpoint
Counterpoint harmony
Disco
Disco funk
Distorted
Distorted vocals
Drone
Drone note ambience
Drum ﬁll
Dubstep
Dubstep wobble
Eastern scale
Echoing harmonies
Electric organ solo
Energetic outro
Electronic
Electronic riff
Ethereal
Ethereal voices
Emotive solo
End
Fade out
Falsetto
Falsetto hook
Fiddle
Fiddle solo
Finger snapping
Flamenco
Flamenco guitar
Folk
Folk strumming
Funk
Funk groove
Glitch
Glitch effect
Gospel
Gospel choir
Grunge
Grunge distortion
Guitar solo
Harmonic
Harmonic modulation
Harp
Harp glissando
Heavy metal riff
Hip-hop break
Improvisation
Indie
Indie pop chorus
Industrial noise
Instrumental
Instrumental intro
Interlude
Jazz
Jazz fusion solo
Jazz improvisation
Key
Key change
Laid-back verse
Latin percussion
Lo-ﬁ
Lo-ﬁ crackle
Lyrical
Lyrical rap
Marching band snippet
Melancholic
Melancholic melody
Middle eight
Minimalist
Minimalist beat
Modal
Modal interplay
Neo-soul vibe
Noise
Noise rock feedback
Operatic
Operatic climax
Orchestral
Orchestral swell
Outro
Percussive
Percussive buildup
Piano intermission
Polyphonic
Polyphonic texture
Pop
Pop hook
Pre-chorus
Progressive
Progressive rock complexity
Psychedelic
Psychedelic outro
Punk
Punk energy
Quartet harmony
R&B groove
Rap verse
Reggae
Reggae rhythm
Rhythmic
Rhythmic chanting
Rock
Rock solo
Salsa
Salsa ﬂair
Sampling
Scat
Scat singing
Scream
Seamless transition
Shoegaze
Shoegaze fuzz
Sitar
Sitar infusion
Ska
Ska upbeat
Slide
Slide guitar
Soft acoustic intro
Soulful
Soulful bridge
Spoken
Spoken word
Staccato
Staccato riff
Steel
Steel drum melody
String
String quartet interlude
Surf
Surf rock twang
Swing
Swing rhythm
Synth
Synth arpeggio
Synth solo
Tango
Tango accordion
Tech
Techno
Techno pulse
Tekno
Trance
Trance build
Trip-hop
Tripping
Ukulele
Ukulele strumming
Vibrato
Vocoder
Vocoder vocals
Versatile vocal styles
Vocal harmony
West coast hip-hop vibe
Whistling
Whistling melody
World music inﬂuence
Xylophone
Xylophone sparkle
Yearning lyric theme
Yodeling
Zither
Zither moments
Zydeco

Musical Structure and Composition Keywords:

Ascending progression
Anticipatory lyrics
Atmospheric shift
Bridge modulation
Brightening harmonies
Build-up dynamics
Climactic theme
Circle of ﬁfths
Chromatic transition
Diatonic pivot
Dramatic twist
Descending melody
Emotional climax
Enharmonic modulation
Evocative cue
Falling tension
Flattened tone
Fluid movement
Gradual swell
Guitar solo
Guided imagery
Harmonic surprise
Heightened emotion
Half-step change
Introspective moment
Increasing tempo
Implicit suggestion
Juxtaposition
Joyful transition
Jazz turn
Key shift cue
Kinetic ascent
Knockout transition
Lyrical foreshadowing
Leading alteration
Lush layers
Modulatory sequence
Musical tension
Motif transformation
Narrative build-up
Neapolitan chord
Natural ﬂow
Orchestral swell
Ominous uplift
Outward expansion
Pivot technique
Progressive storytelling
Phrase modulation
Quiet arrangement
Quixotic imagery
Quasi-subdominant
Rising lyrics
Relative switch
Rhythmic build-up
Sudden shift
Storytelling arc
Secondary dominant
Thematic transformation
Tonal resolution
Textural contrast
Unresolved tension
Uplifting message
Unexpected shift
Vocal expansion
Varied repetition
Voice leading
Whispered lyrics
Whole-tone step
Wistful hopeful
eXpansive horizon
Xylophonic texture
Yearning climax
Yielding resolution
Zenith intensity`,
  },
];

const LEGACY_PLACEHOLDER_FILENAMES = [
  "suno-prompting-guide.md",
  "song-structure-reference.md",
  "genre-mood-style-guide.md",
  "suno-meta-tags-reference.md",
];

export async function applyCustomMigrations(): Promise<void> {
  await db
    .delete(knowledgeDocs)
    .where(
      and(
        inArray(knowledgeDocs.filename, LEGACY_PLACEHOLDER_FILENAMES),
        eq(knowledgeDocs.isSystem, true),
        isNull(knowledgeDocs.userId),
      ),
    );

  await db.execute(sql`
      CREATE INDEX IF NOT EXISTS terms_fts_idx
      ON terms
      USING gin(
        to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
      )
    `);

  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS tier integer`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS element_type text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS sub_element text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS verified text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS characterized_by text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS dynamic_combo text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS source text`);
  await db.execute(sql`ALTER TABLE terms ADD COLUMN IF NOT EXISTS notes text`);

  await db.execute(sql`
    DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'terms_keyword_unique' AND conrelid = 'terms'::regclass
      ) THEN
        ALTER TABLE terms DROP CONSTRAINT terms_keyword_unique;
      END IF;
    END $$
  `);

  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE tablename = 'terms' AND indexname = 'terms_keyword_tier_element_type_unique'
      ) THEN
        ALTER TABLE terms ADD CONSTRAINT terms_keyword_tier_element_type_unique
          UNIQUE (keyword, tier, element_type);
      END IF;
    END $$
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_keyword_trgm_idx
    ON terms USING gin(keyword gin_trgm_ops)
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_tier_idx ON terms (tier)
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_element_type_idx ON terms (element_type)
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_tier_element_type_idx ON terms (tier, element_type)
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

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS user_verified_terms (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT user_verified_terms_user_term_unique UNIQUE (user_id, term_id)
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS user_verified_terms_user_id_idx
    ON user_verified_terms (user_id)
  `);

  // ───────────────────── Billing tables (Task #354) ─────────────────────
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      tier text NOT NULL DEFAULT 'free',
      status text NOT NULL DEFAULT 'active',
      interval text,
      stripe_customer_id text,
      stripe_subscription_id text,
      stripe_price_id text,
      current_period_start timestamp with time zone,
      current_period_end timestamp with time zone,
      cancel_at_period_end boolean NOT NULL DEFAULT false,
      canceled_at timestamp with time zone,
      byok_discount boolean NOT NULL DEFAULT false,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      updated_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT subscriptions_user_id_unique UNIQUE (user_id)
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS subscriptions_stripe_customer_idx
    ON subscriptions (stripe_customer_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS subscriptions_stripe_subscription_idx
    ON subscriptions (stripe_subscription_id)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS usage_counters (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      period_key text NOT NULL,
      counter_type text NOT NULL,
      count integer NOT NULL DEFAULT 0,
      updated_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT usage_counters_user_period_type_unique UNIQUE (user_id, period_key, counter_type)
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS usage_counters_user_period_idx
    ON usage_counters (user_id, period_key)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS add_on_credits (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      credit_type text NOT NULL,
      remaining integer NOT NULL DEFAULT 0,
      granted integer NOT NULL DEFAULT 0,
      expires_at timestamp with time zone,
      stripe_payment_intent_id text,
      stripe_checkout_session_id text,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT add_on_credits_session_unique UNIQUE (stripe_checkout_session_id)
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS add_on_credits_user_type_idx
    ON add_on_credits (user_id, credit_type)
  `);
  // Partial unique index — guarantees that the same Stripe payment_intent can
  // never grant credits twice, even under concurrent webhook deliveries from
  // checkout.session.completed and payment_intent.succeeded racing each other.
  // Partial (WHERE NOT NULL) so legacy rows with no PI are excluded.
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS add_on_credits_payment_intent_unique
    ON add_on_credits (stripe_payment_intent_id)
    WHERE stripe_payment_intent_id IS NOT NULL
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS byok_keys (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      provider text NOT NULL,
      encrypted_key text NOT NULL,
      key_hint text NOT NULL,
      validated_at timestamp with time zone,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      updated_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT byok_keys_user_provider_unique UNIQUE (user_id, provider)
    )
  `);
  // Task #355: cache the last validation error and the list of model IDs the
  // provider reported as available for this key, so the UI can render
  // per-row badges without re-hitting the provider on every page load.
  await db.execute(sql`
    ALTER TABLE byok_keys
    ADD COLUMN IF NOT EXISTS validation_error text
  `);
  await db.execute(sql`
    ALTER TABLE byok_keys
    ADD COLUMN IF NOT EXISTS models_available text
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS billing_events (
      id serial PRIMARY KEY,
      stripe_event_id text NOT NULL,
      event_type text NOT NULL,
      processed_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT billing_events_stripe_event_unique UNIQUE (stripe_event_id)
    )
  `);

  // Backfill: every existing user who has touched the app (and therefore has a
  // user_settings row, knowledge doc, song, etc.) gets a synthetic 'free'
  // subscription row. This means /billing/me works immediately after sign-in
  // without relying on lazy ensureSubscriptionRow.
  await db.execute(sql`
    INSERT INTO subscriptions (user_id, tier, status)
    SELECT DISTINCT user_id, 'free', 'active'
    FROM (
      SELECT user_id FROM user_settings WHERE user_id IS NOT NULL
      UNION
      SELECT user_id FROM knowledge_docs WHERE user_id IS NOT NULL
      UNION
      SELECT user_id FROM saved_songs WHERE user_id IS NOT NULL
    ) u
    WHERE user_id NOT IN (SELECT user_id FROM subscriptions)
    ON CONFLICT (user_id) DO NOTHING
  `);

  // ───────────────────── Lyric Explainer (Task #356) ─────────────────────
  // Persist plain-English explainers (whole song / per-section / per-line)
  // alongside the saved song record so the Lyric Lens and Song Overview
  // pages can read the same data without re-running the AI on every load.
  await db.execute(sql`
    ALTER TABLE saved_songs
    ADD COLUMN IF NOT EXISTS explainer jsonb,
    ADD COLUMN IF NOT EXISTS explainer_generated_at timestamp with time zone
  `);

  // ───────── Explicit parent snapshot on branches (Task #377) ─────────
  // Records the exact snapshot a non-main branch was forked from, so the
  // lineage view does not need to infer the fork point from timestamps.
  // Main branches stay NULL.
  await db.execute(sql`
    ALTER TABLE song_branches
    ADD COLUMN IF NOT EXISTS parent_snapshot_id integer
  `);
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'song_branches_parent_snapshot_id_song_snapshots_id_fk'
      ) THEN
        ALTER TABLE song_branches
        ADD CONSTRAINT song_branches_parent_snapshot_id_song_snapshots_id_fk
        FOREIGN KEY (parent_snapshot_id)
        REFERENCES song_snapshots(id) ON DELETE SET NULL;
      END IF;
    END $$
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS song_branches_parent_snapshot_id_idx
    ON song_branches (parent_snapshot_id)
  `);
  // Backfill: for legacy non-main branches with no recorded parent, pick the
  // most recent snapshot of any other branch of the same song whose
  // created_at is at or before the branch's created_at. Idempotent — only
  // touches rows where parent_snapshot_id is still NULL.
  await db.execute(sql`
    UPDATE song_branches b
    SET parent_snapshot_id = (
      SELECT s.id FROM song_snapshots s
      JOIN song_branches b2 ON s.branch_id = b2.id
      WHERE b2.song_id = b.song_id
        AND b2.id <> b.id
        AND s.created_at <= b.created_at
      ORDER BY s.created_at DESC
      LIMIT 1
    )
    WHERE b.is_main = false AND b.parent_snapshot_id IS NULL
  `);

  // ───────── Server-side Library search/pagination (Task #369) ─────────
  // A generated tsvector column over song_title + lyrics + keyword_styles +
  // style_description, with a GIN index. Lets the slim Library list endpoint
  // serve sub-100ms full-text search even with thousands of songs per user.
  await db.execute(sql`
    ALTER TABLE saved_songs
    ADD COLUMN IF NOT EXISTS search_vector tsvector
      GENERATED ALWAYS AS (
        setweight(to_tsvector('english', coalesce(song_title, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(keyword_styles, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(style_description, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(lyrics, '')), 'C')
      ) STORED
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS saved_songs_search_vector_idx
    ON saved_songs USING gin(search_vector)
  `);
  // Keyset pagination needs a stable composite ordering. (created_at desc, id desc)
  // is what the slim list endpoint orders by; this composite index makes both
  // the seek and the cursor comparison cheap even for users with many songs.
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS saved_songs_user_created_id_idx
    ON saved_songs (user_id, created_at DESC, id DESC)
  `);

  // ───────── Cover Art Studio (Task #374 / #410) ─────────
  // The cover-art schema (lib/db/src/schema/cover_art.ts) was introduced with
  // a drizzle-kit generated migration (drizzle/0011_cheerful_karma.sql), but
  // this project does not run drizzle migrations at boot — the api-server
  // only runs applyCustomMigrations(). Without these statements the cover-art
  // route fails in production with `relation "cover_art_assets" does not
  // exist`. Statements are idempotent so reruns and dev (where the tables
  // already exist) are safe.
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS cover_art_assets (
      id serial PRIMARY KEY,
      user_id text NOT NULL,
      storage_key text NOT NULL,
      thumb_storage_key text,
      mime_type text NOT NULL DEFAULT 'image/png',
      width integer,
      height integer,
      source_type text NOT NULL,
      parent_asset_id integer,
      model_id text,
      prompt text,
      cost_credits integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS cover_art_assets_user_id_idx
    ON cover_art_assets (user_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS cover_art_assets_user_created_idx
    ON cover_art_assets (user_id, created_at)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS branch_covers (
      branch_id integer PRIMARY KEY
        REFERENCES song_branches(id) ON DELETE CASCADE,
      asset_id integer NOT NULL
        REFERENCES cover_art_assets(id) ON DELETE CASCADE,
      attached_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS branch_covers_asset_id_idx
    ON branch_covers (asset_id)
  `);

  // ───────────── Search Telemetry (Task #470) ─────────────────────────
  // Captures every song-library search and subsequent result interactions
  // so ranking changes introduced in later stages can be evaluated against
  // real click data.  Both tables use bigserial so the volume can be high.
  //
  // Down migration (NOT run automatically — keep for reference):
  //   DROP TABLE IF EXISTS search_event_click;
  //   DROP TABLE IF EXISTS search_event;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS search_event (
      id          bigserial PRIMARY KEY,
      user_id     text        NOT NULL,
      raw_query   text        NOT NULL DEFAULT '',
      normalized_query text   NOT NULL DEFAULT '',
      result_count integer    NOT NULL DEFAULT 0
        CONSTRAINT search_event_result_count_nneg CHECK (result_count >= 0),
      latency_ms  integer     NOT NULL DEFAULT 0
        CONSTRAINT search_event_latency_ms_nneg  CHECK (latency_ms  >= 0),
      layers_hit  text[]      NOT NULL DEFAULT '{}',
      created_at  timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_event_user_id_idx
    ON search_event (user_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_event_created_at_idx
    ON search_event (created_at)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_event_normalized_query_idx
    ON search_event (normalized_query)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS search_event_click (
      id              bigserial PRIMARY KEY,
      search_event_id bigint      NOT NULL
        REFERENCES search_event(id) ON DELETE CASCADE,
      song_id         integer     NOT NULL,
      action          text        NOT NULL
        CONSTRAINT search_event_click_action_check
          CHECK (action IN ('open', 'star', 'branch', 'export')),
      position        integer,
      created_at      timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_event_click_search_event_id_idx
    ON search_event_click (search_event_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_event_click_song_id_idx
    ON search_event_click (song_id)
  `);

  // ───────── FTS + Tag Search Columns (Task #471 / Stage 2) ─────────────
  // Adds fts_vector, search_tags, last_indexed_at, and indexer_version to
  // saved_songs.  These back the full-text and tag-based search layers.
  // Corresponds to drizzle/0014_search_columns.sql — reproduced here because
  // this project does not run drizzle migrations at boot.
  //
  // Down migration (NOT run automatically — keep for reference):
  //   See lib/db/drizzle/0014_search_columns.down.sql
  await db.execute(sql`
    ALTER TABLE saved_songs
      ADD COLUMN IF NOT EXISTS fts_vector      tsvector,
      ADD COLUMN IF NOT EXISTS search_tags     text[],
      ADD COLUMN IF NOT EXISTS last_indexed_at timestamptz,
      ADD COLUMN IF NOT EXISTS indexer_version smallint
  `);
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION songs_fts_update() RETURNS trigger AS $$
    BEGIN
      NEW.fts_vector :=
        setweight(to_tsvector('simple',   coalesce(NEW.song_title,        '')), 'A') ||
        setweight(to_tsvector('simple',   coalesce(NEW.keyword_styles,    '')), 'B') ||
        setweight(to_tsvector('english',  coalesce(NEW.style_description, '')), 'C') ||
        setweight(to_tsvector('english',  coalesce(NEW.lyrics,            '')), 'D');
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'songs_fts_trigger'
          AND tgrelid = 'saved_songs'::regclass
      ) THEN
        CREATE TRIGGER songs_fts_trigger
          BEFORE INSERT OR UPDATE OF song_title, keyword_styles, style_description, lyrics
          ON saved_songs
          FOR EACH ROW EXECUTE FUNCTION songs_fts_update();
      END IF;
    END $$
  `);
  // Backfill fts_vector for rows inserted before the trigger was created.
  await db.execute(sql`
    UPDATE saved_songs
       SET fts_vector =
         setweight(to_tsvector('simple',   coalesce(song_title,        '')), 'A') ||
         setweight(to_tsvector('simple',   coalesce(keyword_styles,    '')), 'B') ||
         setweight(to_tsvector('english',  coalesce(style_description, '')), 'C') ||
         setweight(to_tsvector('english',  coalesce(lyrics,            '')), 'D')
     WHERE fts_vector IS NULL
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_fts
      ON saved_songs USING gin (fts_vector)
      WHERE is_deleted = false
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_user_updated
      ON saved_songs (user_id, last_opened_at DESC NULLS LAST)
      WHERE is_deleted = false
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_user_starred
      ON saved_songs (user_id)
      WHERE is_deleted = false AND is_starred = true
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_user_folder
      ON saved_songs (user_id, folder_id)
      WHERE is_deleted = false
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_user_unfinished
      ON saved_songs (user_id)
      WHERE is_deleted = false AND lyrics = ''
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_search_tags
      ON saved_songs USING gin (search_tags)
      WHERE search_tags IS NOT NULL
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_songs_stale
      ON saved_songs (id)
      WHERE is_deleted = false AND last_indexed_at IS NULL
  `);

  // ───────── Terms Vocabulary (Task #472 / Stage 3) ─────────────────────
  // Materialises the music-tag vocabulary as DB data.  The `term` table is
  // a separate vocabulary store for the search system — NOT the `terms`
  // table used by the Knowledge Base feature.
  //
  // Down migration (NOT run automatically — keep for reference):
  //   DROP TRIGGER IF EXISTS term_lookup_refresh ON term;
  //   DROP FUNCTION IF EXISTS refresh_term_lookup();
  //   DROP MATERIALIZED VIEW IF EXISTS term_lookup;
  //   DROP TABLE IF EXISTS term;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS term (
      id          serial       PRIMARY KEY,
      canonical   text         NOT NULL,
      category    text         NOT NULL
        CONSTRAINT term_category_check
          CHECK (category IN (
            'genre', 'mood', 'tempo', 'theme', 'vocal',
            'production', 'key', 'suno_structural'
          )),
      parent_id   integer      REFERENCES term(id) ON DELETE SET NULL,
      aliases     text[]       NOT NULL DEFAULT '{}',
      created_at  timestamptz  NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS term_canonical_category_unique
    ON term (canonical, category)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS term_aliases_gin_idx
    ON term USING gin (aliases)
  `);
  // Materialized view: one row per (surface, category) pair.
  // We use CREATE MATERIALIZED VIEW only if it does not yet exist.
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_matviews WHERE matviewname = 'term_lookup'
      ) THEN
        CREATE MATERIALIZED VIEW term_lookup AS
          SELECT canonical AS surface, canonical, category, id AS term_id
            FROM term
          UNION ALL
          SELECT unnest(aliases) AS surface, canonical, category, id AS term_id
            FROM term
           WHERE cardinality(aliases) > 0;
      END IF;
    END $$
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS term_lookup_surface_category_unique
    ON term_lookup (lower(surface), category)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS term_lookup_surface_idx
    ON term_lookup (lower(surface))
  `);
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION refresh_term_lookup() RETURNS trigger
      LANGUAGE plpgsql AS $$
    BEGIN
      REFRESH MATERIALIZED VIEW term_lookup;
      RETURN NULL;
    END;
    $$
  `);
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'term_lookup_refresh'
          AND tgrelid = 'term'::regclass
      ) THEN
        CREATE TRIGGER term_lookup_refresh
          AFTER INSERT OR UPDATE OR DELETE ON term
          FOR EACH STATEMENT
          EXECUTE FUNCTION refresh_term_lookup();
      END IF;
    END $$
  `);

  // ───────── Tag Prompt Version (Task #473 / Stage 4) ────────────────────
  // Tracks which LLM prompt version last produced search_tags for each song.
  // Down migration (NOT run automatically — keep for reference):
  //   ALTER TABLE saved_songs DROP COLUMN IF EXISTS tag_prompt_version;
  await db.execute(sql`
    ALTER TABLE saved_songs
      ADD COLUMN IF NOT EXISTS tag_prompt_version smallint NOT NULL DEFAULT 0
  `);

  // ───────── Song Embeddings (Task #474 / Stage 5) ─────────────────────────
  // Adds pgvector embedding columns and HNSW indexes to saved_songs, plus the
  // indexer_cost_log table.  Wrapped in try/catch so that a missing pgvector
  // extension does not crash the server — Stages 1–4 and 6 (FTS + tag layers)
  // remain fully operational even when this block is skipped.
  //
  // Down migration (NOT run automatically — keep for reference):
  //   See lib/db/drizzle/0017_song_embeddings.down.sql
  //   See lib/db/drizzle/0018_indexer_cost_log.down.sql
  try {
    await db.execute(sql`CREATE EXTENSION IF NOT EXISTS vector`);

    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS lyric_embedding   vector(1536)
    `);
    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS style_embedding   vector(1536)
    `);
    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS embedding_model   text
    `);
    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS embedding_version smallint
    `);
    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS indexed_lyric_hash text
    `);
    await db.execute(sql`
      ALTER TABLE saved_songs
        ADD COLUMN IF NOT EXISTS indexed_style_hash text
    `);

    // HNSW indexes — vector_cosine_ops because text-embedding-3-small outputs
    // unit vectors; cosine distance equals angular distance for unit vectors.
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS saved_songs_lyric_embedding_hnsw_idx
      ON saved_songs
      USING hnsw (lyric_embedding vector_cosine_ops)
      WITH (m = 16, ef_construction = 64)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS saved_songs_style_embedding_hnsw_idx
      ON saved_songs
      USING hnsw (style_embedding vector_cosine_ops)
      WITH (m = 16, ef_construction = 64)
    `);

    // Indexer cost log — one row per LLM tag call and per embedding call.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS indexer_cost_log (
        id            bigserial    PRIMARY KEY,
        song_id       integer      NOT NULL,
        call_type     text         NOT NULL
          CONSTRAINT indexer_cost_log_call_type_check
            CHECK (call_type IN ('tag_extraction', 'lyric_embedding', 'style_embedding')),
        provider      text         NOT NULL DEFAULT 'openai',
        model         text         NOT NULL,
        input_tokens  integer      NOT NULL DEFAULT 0,
        output_tokens integer      NOT NULL DEFAULT 0,
        billed_to     text         NOT NULL DEFAULT 'platform'
          CONSTRAINT indexer_cost_log_billed_to_check
            CHECK (billed_to IN ('platform', 'byok')),
        created_at    timestamptz  NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS indexer_cost_log_song_id_idx
      ON indexer_cost_log (song_id)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS indexer_cost_log_created_at_idx
      ON indexer_cost_log (created_at)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS indexer_cost_log_call_type_idx
      ON indexer_cost_log (call_type)
    `);
  } catch (err) {
    // pgvector is unavailable or Stage 5 DDL failed.
    // Log and continue — Stages 1–4 (FTS, tag layers) remain fully operational.
    console.warn(
      "[migrations] Stage 5 (vector embeddings) skipped — pgvector may be unavailable:",
      err instanceof Error ? err.message : String(err),
    );
  }

  // ───────────── Stage 7: More Like This — search_event columns ────────────
  // Adds query_mode and seed_song_id to the search_event table so MLT queries
  // are distinguishable from free-text searches in analytics.
  await db.execute(sql`
    ALTER TABLE search_event
      ADD COLUMN IF NOT EXISTS query_mode  text NOT NULL DEFAULT 'search'
        CONSTRAINT search_event_query_mode_check
          CHECK (query_mode IN ('search', 'more_like_this')),
      ADD COLUMN IF NOT EXISTS seed_song_id integer
  `);

  // ───────────── Stage 9: Calibration — search_event ab_bucket column ──────
  // Adds ab_bucket to search_event so weight-adjustment A/B experiments can
  // tag each search event with which configuration bucket it belonged to.
  // NULL means no experiment is active (the common case).
  // Example values: 'control', 'treatment_v1'.
  await db.execute(sql`
    ALTER TABLE search_event
      ADD COLUMN IF NOT EXISTS ab_bucket text
  `);

  // ───────────── Stage 10: Cover Art Folders ──────────────────────────────
  // Adds the cover_art_folders and cover_art_asset_folder tables that back
  // the folder-organisation feature in Cover Art Studio.
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS cover_art_folders (
      id         serial      PRIMARY KEY,
      user_id    text        NOT NULL,
      name       text        NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS cover_art_folders_user_id_idx
    ON cover_art_folders (user_id)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS cover_art_asset_folder (
      asset_id   integer PRIMARY KEY
        REFERENCES cover_art_assets(id) ON DELETE CASCADE,
      folder_id  integer NOT NULL
        REFERENCES cover_art_folders(id) ON DELETE CASCADE
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS cover_art_asset_folder_folder_id_idx
    ON cover_art_asset_folder (folder_id)
  `);

  // ───────────── Stage 11: suno_urls — replace single suno_url with array ────
  // Adds the suno_urls text[] column, migrates any existing suno_url value into
  // the first element of the new array, and drops the old suno_url column.
  // All statements are fully idempotent: ADD COLUMN IF NOT EXISTS / DROP COLUMN
  // IF EXISTS / a PL/pgSQL guard that checks for the source column before reading.
  await db.execute(sql`
    ALTER TABLE saved_songs
      ADD COLUMN IF NOT EXISTS suno_urls text[] NOT NULL DEFAULT '{}'
  `);
  await db.execute(sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'saved_songs' AND column_name = 'suno_url'
      ) THEN
        UPDATE saved_songs
           SET suno_urls = ARRAY[suno_url]
         WHERE suno_url IS NOT NULL
           AND suno_url != ''
           AND (suno_urls IS NULL OR array_length(suno_urls, 1) IS NULL);
      END IF;
    END $$
  `);
  await db.execute(sql`
    ALTER TABLE saved_songs
      DROP COLUMN IF EXISTS suno_url
  `);

  // ───────────── Stage 12: Song Ideas ─────────────────────────────────────────
  // Guard: run the entire Stage 12 block only once — when is_idea does not yet
  // exist. This prevents repeated DROP/CREATE/UPDATE on every server startup.
  await db.execute(sql`
    DO $stage12$
    BEGIN
      -- Check whether Stage 12 has already been applied.
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'saved_songs' AND column_name = 'is_idea'
      ) THEN
        RETURN;
      END IF;

      -- 1. Add is_idea column. When true, the row is a lightweight idea note
      --    (title + notes only) rather than a full song.
      ALTER TABLE saved_songs
        ADD COLUMN is_idea boolean NOT NULL DEFAULT false;

      -- 2. Rebuild search_vector (GET /songs?q=) to include notes so idea notes
      --    are discoverable via Library search. GENERATED ALWAYS AS expressions
      --    cannot be altered in-place — drop and recreate.
      DROP INDEX IF EXISTS saved_songs_search_vector_idx;
      ALTER TABLE saved_songs DROP COLUMN IF EXISTS search_vector;
      ALTER TABLE saved_songs
        ADD COLUMN search_vector tsvector
          GENERATED ALWAYS AS (
            setweight(to_tsvector('english', coalesce(song_title, '')), 'A') ||
            setweight(to_tsvector('english', coalesce(keyword_styles, '')), 'B') ||
            setweight(to_tsvector('english', coalesce(style_description, '')), 'B') ||
            setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
            setweight(to_tsvector('english', coalesce(lyrics, '')), 'C')
          ) STORED;
      CREATE INDEX saved_songs_search_vector_idx
        ON saved_songs USING gin(search_vector);

      -- 3. Update fts_vector trigger (POST /search) to also index notes, so
      --    idea notes are found by the semantic/FTS search route.
      CREATE OR REPLACE FUNCTION songs_fts_update() RETURNS trigger AS $fn$
      BEGIN
        NEW.fts_vector :=
          setweight(to_tsvector('simple',   coalesce(NEW.song_title,        '')), 'A') ||
          setweight(to_tsvector('simple',   coalesce(NEW.keyword_styles,    '')), 'B') ||
          setweight(to_tsvector('english',  coalesce(NEW.style_description, '')), 'C') ||
          setweight(to_tsvector('english',  coalesce(NEW.notes,             '')), 'C') ||
          setweight(to_tsvector('english',  coalesce(NEW.lyrics,            '')), 'D');
        RETURN NEW;
      END;
      $fn$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS songs_fts_trigger ON saved_songs;
      CREATE TRIGGER songs_fts_trigger
        BEFORE INSERT OR UPDATE OF song_title, keyword_styles, style_description, notes, lyrics
        ON saved_songs
        FOR EACH ROW EXECUTE FUNCTION songs_fts_update();

      -- 4. One-time backfill: rebuild fts_vector for all existing rows so that
      --    note content is immediately searchable.
      UPDATE saved_songs
         SET fts_vector =
           setweight(to_tsvector('simple',   coalesce(song_title,        '')), 'A') ||
           setweight(to_tsvector('simple',   coalesce(keyword_styles,    '')), 'B') ||
           setweight(to_tsvector('english',  coalesce(style_description, '')), 'C') ||
           setweight(to_tsvector('english',  coalesce(notes,             '')), 'C') ||
           setweight(to_tsvector('english',  coalesce(lyrics,            '')), 'D');
    END;
    $stage12$
  `);

  await db.execute(sql`
    DO $stage13$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'user_settings' AND column_name = 'lineage_view_mode'
      ) THEN
        ALTER TABLE user_settings
          ADD COLUMN lineage_view_mode text NOT NULL DEFAULT 'snapshot';
      END IF;
    END;
    $stage13$
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS injection_hits (
      key         TEXT   NOT NULL,
      hit_time_ms BIGINT NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS injection_hits_key_time_idx
      ON injection_hits (key, hit_time_ms)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS injection_offenders (
      key              TEXT   PRIMARY KEY,
      delayed_until_ms BIGINT NOT NULL DEFAULT 0
    )
  `);

  await db.execute(sql`
    DO $stage14$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'user_settings' AND column_name = 'quick_answer'
      ) THEN
        ALTER TABLE user_settings
          ADD COLUMN quick_answer boolean NOT NULL DEFAULT false;
      END IF;
    END;
    $stage14$
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS indexer_pass_log (
      id                bigserial    PRIMARY KEY,
      recorded_at       timestamptz  NOT NULL DEFAULT now(),
      duration_ms       integer      NOT NULL,
      stale_song_count  integer      NOT NULL,
      ticks_skipped     integer      NOT NULL DEFAULT 0
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS indexer_pass_log_recorded_at_idx
      ON indexer_pass_log (recorded_at)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS bracket_templates (
      id         serial      PRIMARY KEY,
      user_id    text        NOT NULL,
      name       text        NOT NULL,
      content    text        NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS bracket_templates_user_id_idx
      ON bracket_templates (user_id)
  `);

  await db.execute(sql`
    DO $stage15$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'user_settings' AND column_name = 'bookmarked_styles'
      ) THEN
        ALTER TABLE user_settings
          ADD COLUMN bookmarked_styles text;
      END IF;
    END;
    $stage15$
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS offender_cleanup_log (
      id            bigserial    PRIMARY KEY,
      recorded_at   timestamptz  NOT NULL DEFAULT now(),
      deleted_count integer      NOT NULL,
      duration_ms   integer      NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS offender_cleanup_log_recorded_at_idx
      ON offender_cleanup_log (recorded_at)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS hits_cleanup_log (
      id            bigserial    PRIMARY KEY,
      recorded_at   timestamptz  NOT NULL DEFAULT now(),
      deleted_count integer      NOT NULL,
      duration_ms   integer      NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS hits_cleanup_log_recorded_at_idx
      ON hits_cleanup_log (recorded_at)
  `);

  // ───────── Search Feedback (Task #932) ─────────────────────────────────
  // Captures explicit "user opened this result at this rank" signals
  // emitted by the frontend when a user navigates to a song from a search
  // result page.  Unlike search_event_click (which records every action
  // type), search_feedback is dedicated to the relevance signal:
  //   rank 0 = top result, rank 1 = second result, etc.
  //
  // This table is the input for real-feedback-eval.ts which computes
  // Precision@1 and MRR from real user behaviour to guide weight tuning.
  //
  // Down migration (NOT run automatically — keep for reference):
  //   DROP TABLE IF EXISTS search_feedback;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS search_feedback (
      id              bigserial    PRIMARY KEY,
      search_event_id bigint       NOT NULL
        REFERENCES search_event(id) ON DELETE CASCADE,
      clicked_song_id integer      NOT NULL,
      rank            integer      NOT NULL
        CONSTRAINT search_feedback_rank_nneg CHECK (rank >= 0),
      recorded_at     timestamptz  NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_feedback_search_event_id_idx
      ON search_feedback (search_event_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS search_feedback_recorded_at_idx
      ON search_feedback (recorded_at)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS hits_pass_log_cleanup_log (
      id            bigserial    PRIMARY KEY,
      recorded_at   timestamptz  NOT NULL DEFAULT now(),
      deleted_count integer      NOT NULL,
      duration_ms   integer      NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS hits_pass_log_cleanup_log_recorded_at_idx
      ON hits_pass_log_cleanup_log (recorded_at)
  `);
}
