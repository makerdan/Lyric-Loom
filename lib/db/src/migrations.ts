import { sql } from "drizzle-orm";
import { db } from "./index";
import { knowledgeDocs } from "./schema";
import { eq } from "drizzle-orm";

const SYSTEM_DOCS = [
  {
    title: "Suno Prompting Guide",
    filename: "suno-prompting-guide.md",
    content: `# Suno Prompting Guide

## Overview
Suno AI generates music from text prompts. Crafting good prompts is key to getting high-quality, on-target results.

## Style Prompt Tips
- Be specific about genre, sub-genre, and era: "90s grunge rock", "lo-fi jazz", "baroque pop"
- Describe instrumentation: "acoustic guitar, violin, soft drums"
- Describe mood and energy: "melancholic and introspective", "upbeat and euphoric"
- Describe production style: "raw bedroom recording", "polished studio pop", "lo-fi tape warmth"
- Keep style prompts to 120 characters or fewer for best results

## Lyrics Structure Tags
Use these tags in square brackets to define song structure:
- [Verse] — main storytelling sections
- [Chorus] — repeated hook/refrain
- [Pre-Chorus] — build-up before the chorus
- [Bridge] — contrasting section, usually appears once
- [Intro] — opening instrumental or vocal passage
- [Outro] — closing section
- [Hook] — short repeated melodic or lyrical phrase
- [Instrumental Break] — purely instrumental section

## Meta-Tags
Embed these inside brackets in the lyrics field to guide vocals and arrangement:
- [Spoken Word] — recited, not sung
- [Whispered] — hushed, intimate delivery
- [Falsetto] — high, airy vocal register
- [Male Vocals] / [Female Vocals] / [Duet] — vocal type
- [Slow] / [Fast] / [Tempo: 90 BPM] — tempo hints
- [Key: C minor] — key signature hint
- [Fade Out] — ending style

## Best Practices
- Write complete lyrics rather than relying on Suno to fill gaps
- Use concrete imagery in lyrics for more evocative output
- Match lyric tone to style descriptors (e.g. dark lyrics + "gothic metal")
- Avoid overly long prompts — prioritize quality keywords over quantity`,
  },
  {
    title: "Song Structure Reference",
    filename: "song-structure-reference.md",
    content: `# Song Structure Reference

## Common Song Structures

### Verse-Chorus (Most Popular)
[Verse 1] → [Chorus] → [Verse 2] → [Chorus] → [Bridge] → [Chorus] → [Outro]
Best for: pop, rock, country, R&B

### AAA (Strophic)
[Verse 1] → [Verse 2] → [Verse 3]
Best for: folk, blues, traditional ballads

### AABA (Tin Pan Alley)
[Verse] → [Verse] → [Bridge] → [Verse]
Best for: jazz standards, classic pop, showtunes

### Through-Composed
No repeated sections — music evolves linearly
Best for: art songs, progressive rock, experimental

## Section Lengths (General Guidance)
- Intro: 4–8 bars
- Verse: 8–16 bars
- Pre-Chorus: 4–8 bars
- Chorus: 8–16 bars (punchier = fewer bars)
- Bridge: 8–12 bars
- Outro: 4–8 bars (or fade)

## Hook Writing Tips
- Hooks should be 1–4 lines, memorable and singable
- Use repetition, rhyme, and strong imagery
- The title of the song often appears in the hook
- Strong vowel sounds (long A, O, I) carry well in vocals

## Lyric Syllable Matching
- Match syllable count across verses for consistent meter
- Use stress patterns that fit the musical rhythm
- Count syllables per line: aim for consistency within sections

## Rhyme Schemes
- AABB (couplet): simple, folk, country
- ABAB (alternating): ballads, pop
- ABCB (common meter): classic rock, hymns
- Free verse: hip-hop, spoken word, experimental`,
  },
  {
    title: "Genre & Mood Style Guide",
    filename: "genre-mood-style-guide.md",
    content: `# Genre & Mood Style Guide for Suno

## Pop Genres
- **Synth-pop**: synthesizer-driven, 80s influence, catchy hooks, electronic drums
- **Indie pop**: jangly guitars, bedroom production, introspective lyrics
- **Dream pop**: reverb-heavy, ethereal vocals, lush textures, hazy atmosphere
- **Chamber pop**: orchestral arrangements, piano, strings, sophisticated songwriting
- **Electropop**: electronic beats, processed vocals, modern production

## Rock Genres
- **Alternative rock**: distorted guitars, raw emotion, 90s influence
- **Indie rock**: lo-fi tendencies, guitar-driven, authentic feel
- **Post-rock**: instrumental, dynamic builds, cinematic scope
- **Shoegaze**: walls of distorted guitar, buried vocals, reverb-drenched
- **Grunge**: heavy, angst-ridden, Seattle sound, flannel aesthetic

## Electronic Genres
- **Ambient**: atmospheric, textural, minimal beat, meditative
- **Lo-fi hip-hop**: dusty samples, mellow beats, study music vibes
- **House**: four-on-the-floor kick, soulful vocals, Chicago/Detroit roots
- **Synthwave**: 80s retro-futurism, neon aesthetic, driving synth basslines
- **Chillwave**: hazy, warm synths, nostalgia, summer feeling

## Folk & Acoustic
- **Folk**: acoustic guitar, storytelling, organic sound
- **Americana**: roots music blend of folk, country, blues, rock
- **Bluegrass**: banjo, mandolin, fiddle, tight vocal harmonies
- **Singer-songwriter**: intimate, confessional, guitar or piano centered

## Mood Descriptors & Matching Styles
| Mood | Suggested Styles |
|------|-----------------|
| Melancholic | slowcore, sad indie, minor key ballad |
| Euphoric | big room EDM, anthemic rock, gospel-influenced pop |
| Nostalgic | synthwave, 80s pop, lo-fi hip-hop |
| Mysterious | dark ambient, noir jazz, gothic folk |
| Energetic | punk, drum and bass, upbeat pop-punk |
| Romantic | soft R&B, bossa nova, French chanson |
| Triumphant | orchestral rock, stadium anthems, epic cinematic |
| Contemplative | post-rock, ambient, acoustic folk |

## Production Keywords for Suno
- Warmth: "tape warmth", "vintage analog", "lo-fi"
- Clarity: "studio quality", "clean mix", "hi-fi"
- Space: "reverb-heavy", "spacious", "cavernous"
- Intimacy: "close-miked", "bedroom", "raw"
- Energy: "distorted", "punchy", "driving"`,
  },
  {
    title: "Suno Meta-Tags Reference",
    filename: "suno-meta-tags-reference.md",
    content: `# Suno Meta-Tags Reference

Meta-tags are special instructions placed in square brackets within the lyrics or style field to guide Suno's AI output.

## Structural Tags (Lyrics Field)
| Tag | Effect |
|-----|--------|
| [Verse] | Marks the start of a verse section |
| [Verse 1], [Verse 2] | Numbered verses for distinction |
| [Chorus] | Marks the repeated chorus/hook |
| [Pre-Chorus] | Buildup section before chorus |
| [Bridge] | Contrasting middle section |
| [Intro] | Opening section |
| [Outro] | Closing section |
| [Hook] | Short repeated melodic phrase |
| [Refrain] | Recurring lyric (lighter than a chorus) |
| [Interlude] | Transitional instrumental passage |
| [Breakdown] | Stripped-back section |
| [Drop] | EDM-style energy drop |
| [Instrumental] | Pure instrumental section, no vocals |
| [Solo] | Instrumental solo section |
| [Fade Out] | Gradual volume reduction at end |
| [End] | Hard stop ending |

## Vocal Style Tags
| Tag | Effect |
|-----|--------|
| [Male Vocals] | Requests male singer |
| [Female Vocals] | Requests female singer |
| [Duet] | Two-voice arrangement |
| [Choir] | Group vocal sound |
| [Falsetto] | High, airy head-voice register |
| [Whispered] | Hushed, intimate delivery |
| [Spoken Word] | Recited, not sung |
| [Rap] | Hip-hop vocal delivery |
| [Harmonies] | Adds backing vocal harmonies |
| [Ad Libs] | Freestyle vocal embellishments |

## Tempo & Feel Tags
| Tag | Effect |
|-----|--------|
| [Slow] | Slower tempo |
| [Fast] | Faster tempo |
| [Uptempo] | High energy, fast pace |
| [Rubato] | Free, fluid tempo |

## Instrumental & Arrangement Tags
| Tag | Effect |
|-----|--------|
| [Acoustic] | Acoustic instruments emphasis |
| [Electric] | Electric instruments |
| [Orchestral] | Full orchestra sound |
| [A Cappella] | Vocals only, no instruments |

## Tips for Using Meta-Tags
1. Place structural tags on their own line before the section lyrics
2. Vocal style tags can be placed inline with lyrics for specific moments
3. Don't overload — use 2–4 meta-tags maximum per section
4. Combine tags sparingly: [Whispered] works well before [Chorus] builds
5. [Instrumental] sections give the AI room to compose without lyric constraints
6. Use [Fade Out] at the very end of your lyrics for a natural song ending

## Example Usage
\`\`\`
[Intro]
[Acoustic Guitar]

[Verse 1]
Walking through the quiet streets alone
Every shadow feels like home

[Pre-Chorus]
[Whispered]
Can you hear me calling out

[Chorus]
[Full Band]
Echo in the dark, echo in the dark
Finding light within a broken heart
\`\`\``,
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

  const existingSystem = await db
    .select({ id: knowledgeDocs.id })
    .from(knowledgeDocs)
    .where(eq(knowledgeDocs.isSystem, true));

  if (existingSystem.length === 0) {
    for (const doc of SYSTEM_DOCS) {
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
