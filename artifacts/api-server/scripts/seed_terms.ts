/**
 * Seed the `term` vocabulary table for the search system (Stage 3).
 * This is separate from the `terms` table used by the Knowledge Base feature.
 *
 * Usage:
 *   npx tsx artifacts/api-server/scripts/seed_terms.ts
 *   (DATABASE_URL must be set in the environment)
 */

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

interface SeedTerm {
  canonical: string;
  category: string;
  aliases?: string[];
  parentCanonical?: string;
}

const TERMS: SeedTerm[] = [
  // ── GENRE — parent terms ────────────────────────────────────────────────
  { canonical: "pop", category: "genre", aliases: ["popular", "pop music"] },
  { canonical: "rock", category: "genre", aliases: ["rock music", "rock and roll"] },
  {
    canonical: "hip-hop",
    category: "genre",
    aliases: ["hip hop", "hiphop", "rap", "rap music"],
  },
  {
    canonical: "r&b",
    category: "genre",
    aliases: ["rnb", "r and b", "rhythm and blues", "rhythm & blues"],
  },
  { canonical: "country", category: "genre", aliases: ["country music"] },
  { canonical: "jazz", category: "genre", aliases: ["jazz music"] },
  { canonical: "blues", category: "genre", aliases: ["blues music", "the blues"] },
  {
    canonical: "classical",
    category: "genre",
    aliases: ["classical music", "orchestral music"],
  },
  {
    canonical: "electronic",
    category: "genre",
    aliases: ["electronic music", "electronica"],
  },
  { canonical: "folk", category: "genre", aliases: ["folk music"] },
  { canonical: "metal", category: "genre", aliases: ["heavy metal", "metal music"] },
  { canonical: "punk", category: "genre", aliases: ["punk rock", "punk music"] },
  { canonical: "reggae", category: "genre", aliases: ["reggae music"] },
  { canonical: "latin", category: "genre", aliases: ["latin music"] },
  { canonical: "soul", category: "genre", aliases: ["soul music"] },
  { canonical: "funk", category: "genre", aliases: ["funk music", "funky"] },
  {
    canonical: "gospel",
    category: "genre",
    aliases: ["gospel music", "christian music"],
  },
  {
    canonical: "indie",
    category: "genre",
    aliases: ["independent music", "indie music"],
  },
  {
    canonical: "k-pop",
    category: "genre",
    aliases: ["kpop", "korean pop", "k pop"],
  },
  {
    canonical: "alternative",
    category: "genre",
    aliases: ["alt", "alt music", "alternative music"],
  },
  { canonical: "disco", category: "genre", aliases: ["disco music"] },
  { canonical: "bluegrass", category: "genre", aliases: ["bluegrass music"] },
  {
    canonical: "afrobeats",
    category: "genre",
    aliases: ["afrobeat", "afro beats", "afro-beats"],
  },
  { canonical: "bossa nova", category: "genre", aliases: ["bossanova"] },
  { canonical: "grunge", category: "genre", aliases: ["grunge music"] },
  { canonical: "new wave", category: "genre", aliases: ["new-wave", "new wave music"] },
  {
    canonical: "psychedelic",
    category: "genre",
    aliases: ["psychedelic rock", "psych rock", "psychedelia"],
  },
  { canonical: "j-pop", category: "genre", aliases: ["jpop", "japanese pop", "j pop"] },

  // ── GENRE — children of pop ─────────────────────────────────────────────
  { canonical: "indie pop", category: "genre", parentCanonical: "pop" },
  {
    canonical: "dream pop",
    category: "genre",
    parentCanonical: "pop",
    aliases: ["dreampop"],
  },
  {
    canonical: "synth-pop",
    category: "genre",
    parentCanonical: "pop",
    aliases: ["synthpop", "synth pop", "electropop"],
  },
  {
    canonical: "dance pop",
    category: "genre",
    parentCanonical: "pop",
    aliases: ["dancepop", "dance-pop", "club pop"],
  },
  {
    canonical: "bedroom pop",
    category: "genre",
    parentCanonical: "pop",
    aliases: ["bedroom indie"],
  },
  {
    canonical: "country pop",
    category: "genre",
    parentCanonical: "pop",
    aliases: ["country-pop"],
  },

  // ── GENRE — children of rock ────────────────────────────────────────────
  { canonical: "indie rock", category: "genre", parentCanonical: "rock" },
  {
    canonical: "alternative rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["alt rock", "alternative-rock"],
  },
  {
    canonical: "classic rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["classic-rock"],
  },
  {
    canonical: "hard rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["hard-rock"],
  },
  {
    canonical: "progressive rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["prog rock", "prog", "prog-rock"],
  },
  {
    canonical: "post-rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["post rock"],
  },
  {
    canonical: "shoegaze",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["shoegazer", "shoegaze rock"],
  },
  {
    canonical: "emo",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["emotional", "emo rock", "emo music"],
  },
  {
    canonical: "blues rock",
    category: "genre",
    parentCanonical: "rock",
    aliases: ["blues-rock"],
  },

  // ── GENRE — children of hip-hop ─────────────────────────────────────────
  {
    canonical: "trap",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["trap music", "trap rap"],
  },
  {
    canonical: "lo-fi hip-hop",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["lofi hip hop", "lo fi hip hop", "lofi hip-hop", "lo-fi"],
  },
  {
    canonical: "boom bap",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["boom-bap"],
  },
  {
    canonical: "drill",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["uk drill", "chicago drill", "drill rap"],
  },
  {
    canonical: "cloud rap",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["cloud hip hop", "emo rap"],
  },
  {
    canonical: "jazz hop",
    category: "genre",
    parentCanonical: "hip-hop",
    aliases: ["jazz rap", "jazzy hip-hop"],
  },

  // ── GENRE — children of r&b ─────────────────────────────────────────────
  {
    canonical: "neo-soul",
    category: "genre",
    parentCanonical: "r&b",
    aliases: ["neo soul", "neo r&b"],
  },
  {
    canonical: "trap soul",
    category: "genre",
    parentCanonical: "r&b",
    aliases: ["trap r&b"],
  },

  // ── GENRE — children of electronic ──────────────────────────────────────
  {
    canonical: "house",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["house music"],
  },
  {
    canonical: "techno",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["techno music"],
  },
  {
    canonical: "ambient",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["ambient music", "ambient electronic"],
  },
  {
    canonical: "dubstep",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["dubstep music"],
  },
  {
    canonical: "synthwave",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["synth wave", "retrowave", "retro wave", "outrun"],
  },
  {
    canonical: "trance",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["trance music"],
  },
  {
    canonical: "edm",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["dance music", "electronic dance music"],
  },
  {
    canonical: "chillwave",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["chill wave"],
  },
  {
    canonical: "vaporwave",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["vapor wave"],
  },
  {
    canonical: "future bass",
    category: "genre",
    parentCanonical: "electronic",
    aliases: ["future bass music"],
  },

  // ── GENRE — children of metal ───────────────────────────────────────────
  {
    canonical: "death metal",
    category: "genre",
    parentCanonical: "metal",
    aliases: ["death-metal"],
  },
  {
    canonical: "black metal",
    category: "genre",
    parentCanonical: "metal",
    aliases: ["black-metal"],
  },
  {
    canonical: "metalcore",
    category: "genre",
    parentCanonical: "metal",
    aliases: ["metal core", "metal-core"],
  },

  // ── GENRE — children of punk ─────────────────────────────────────────────
  {
    canonical: "pop punk",
    category: "genre",
    parentCanonical: "punk",
    aliases: ["pop-punk"],
  },

  // ── GENRE — children of latin ────────────────────────────────────────────
  {
    canonical: "salsa",
    category: "genre",
    parentCanonical: "latin",
    aliases: ["salsa music"],
  },
  {
    canonical: "reggaeton",
    category: "genre",
    parentCanonical: "latin",
    aliases: ["reggaeton music"],
  },
  {
    canonical: "flamenco",
    category: "genre",
    parentCanonical: "latin",
    aliases: ["flamenco music", "spanish guitar"],
  },

  // ── GENRE — children of jazz ─────────────────────────────────────────────
  {
    canonical: "smooth jazz",
    category: "genre",
    parentCanonical: "jazz",
    aliases: ["smooth"],
  },
  {
    canonical: "jazz fusion",
    category: "genre",
    parentCanonical: "jazz",
    aliases: ["fusion jazz", "fusion"],
  },
  {
    canonical: "swing",
    category: "genre",
    parentCanonical: "jazz",
    aliases: ["big band", "swing jazz", "big band swing"],
  },

  // ── GENRE — children of blues ────────────────────────────────────────────
  {
    canonical: "delta blues",
    category: "genre",
    parentCanonical: "blues",
    aliases: ["delta"],
  },
  {
    canonical: "electric blues",
    category: "genre",
    parentCanonical: "blues",
    aliases: ["electric blues music"],
  },

  // ── GENRE — children of classical ────────────────────────────────────────
  {
    canonical: "baroque",
    category: "genre",
    parentCanonical: "classical",
    aliases: ["baroque music", "baroque era"],
  },

  // ── GENRE — children of soul ─────────────────────────────────────────────
  { canonical: "motown", category: "genre", parentCanonical: "soul", aliases: ["motown sound"] },

  // ── GENRE — children of country ──────────────────────────────────────────
  {
    canonical: "country rock",
    category: "genre",
    parentCanonical: "country",
    aliases: ["country-rock"],
  },
  {
    canonical: "outlaw country",
    category: "genre",
    parentCanonical: "country",
    aliases: ["outlaw", "americana country"],
  },

  // ── GENRE — children of folk ─────────────────────────────────────────────
  {
    canonical: "indie folk",
    category: "genre",
    parentCanonical: "folk",
    aliases: ["indie folk music"],
  },
  {
    canonical: "folk rock",
    category: "genre",
    parentCanonical: "folk",
    aliases: ["folk-rock"],
  },

  // ── MOOD ─────────────────────────────────────────────────────────────────
  {
    canonical: "melancholic",
    category: "mood",
    aliases: ["sad", "melancholy", "sorrowful", "bittersweet", "blue", "wistful"],
  },
  {
    canonical: "happy",
    category: "mood",
    aliases: ["joyful", "cheerful", "gleeful", "jubilant"],
  },
  {
    canonical: "romantic",
    category: "mood",
    aliases: ["loving", "tender", "sweet", "passionate"],
  },
  {
    canonical: "angry",
    category: "mood",
    aliases: ["furious", "rage", "mad", "wrathful"],
  },
  {
    canonical: "peaceful",
    category: "mood",
    aliases: ["calm", "serene", "tranquil", "soothing", "placid"],
  },
  {
    canonical: "nostalgic",
    category: "mood",
    aliases: ["reminiscent", "retro mood"],
  },
  {
    canonical: "energetic",
    category: "mood",
    aliases: ["high energy", "electric", "lively", "vibrant"],
  },
  {
    canonical: "dark",
    category: "mood",
    aliases: ["gloomy", "somber", "brooding", "ominous", "sinister"],
  },
  {
    canonical: "uplifting",
    category: "mood",
    aliases: ["inspirational", "hopeful", "positive", "encouraging"],
  },
  {
    canonical: "chill",
    category: "mood",
    aliases: ["relaxed", "mellow", "laid-back", "laid back", "easygoing"],
  },
  {
    canonical: "intense",
    category: "mood",
    aliases: ["powerful", "dramatic", "fierce", "fervent"],
  },
  {
    canonical: "euphoric",
    category: "mood",
    aliases: ["ecstatic", "blissful", "elated", "exhilarated"],
  },
  {
    canonical: "mysterious",
    category: "mood",
    aliases: ["eerie", "haunting", "cryptic", "enigmatic"],
  },
  {
    canonical: "dreamy",
    category: "mood",
    aliases: ["ethereal", "hazy", "surreal", "atmospheric"],
  },
  {
    canonical: "playful",
    category: "mood",
    aliases: ["fun", "lighthearted", "whimsical", "quirky"],
  },
  {
    canonical: "aggressive",
    category: "mood",
    aliases: ["confrontational", "hard", "tough", "combative"],
  },
  {
    canonical: "empowering",
    category: "mood",
    aliases: ["confident", "strong", "bold", "fearless"],
  },
  {
    canonical: "vulnerable",
    category: "mood",
    aliases: ["raw emotion", "emotional", "open", "fragile"],
  },
  {
    canonical: "triumphant",
    category: "mood",
    aliases: ["victorious", "conquering", "glorious"],
  },
  {
    canonical: "longing",
    category: "mood",
    aliases: ["yearning", "pining", "aching"],
  },
  {
    canonical: "sentimental",
    category: "mood",
    aliases: ["heartfelt", "touching", "moving"],
  },
  {
    canonical: "defiant",
    category: "mood",
    aliases: ["rebellious mood", "confrontational mood"],
  },

  // ── TEMPO ─────────────────────────────────────────────────────────────────
  {
    canonical: "uptempo",
    category: "tempo",
    aliases: ["fast", "upbeat", "quick", "high tempo", "fast paced", "fast-paced"],
  },
  {
    canonical: "slow",
    category: "tempo",
    aliases: ["slow tempo", "leisurely", "sluggish", "crawling"],
  },
  {
    canonical: "mid-tempo",
    category: "tempo",
    aliases: ["mid tempo", "moderate", "medium tempo", "medium pace"],
  },
  {
    canonical: "building",
    category: "tempo",
    aliases: ["slow burn", "escalating", "crescendo", "rising", "gradual build"],
  },
  {
    canonical: "downtempo",
    category: "tempo",
    aliases: ["downbeat", "slow beats", "chilled tempo", "down tempo"],
  },
  {
    canonical: "driving",
    category: "tempo",
    aliases: ["relentless", "propulsive", "momentum", "driving rhythm"],
  },
  {
    canonical: "frenetic",
    category: "tempo",
    aliases: ["frantic", "hectic", "breakneck", "blazing fast"],
  },
  {
    canonical: "ballad",
    category: "tempo",
    aliases: ["ballad tempo", "slow ballad", "power ballad"],
  },

  // ── THEME ─────────────────────────────────────────────────────────────────
  {
    canonical: "love",
    category: "theme",
    aliases: ["romance", "falling in love", "love song"],
  },
  {
    canonical: "heartbreak",
    category: "theme",
    aliases: ["breakup", "break up", "losing love", "broken heart"],
  },
  {
    canonical: "friendship",
    category: "theme",
    aliases: ["bonds", "companionship", "loyalty", "brotherhood", "sisterhood"],
  },
  {
    canonical: "party",
    category: "theme",
    aliases: ["celebration", "club night", "going out", "dancing"],
  },
  {
    canonical: "road trip",
    category: "theme",
    aliases: ["roadtrip", "road-trip", "on the road", "driving trip"],
  },
  {
    canonical: "summer",
    category: "theme",
    aliases: ["summertime", "sunshine", "beach", "summer vibes"],
  },
  {
    canonical: "nature",
    category: "theme",
    aliases: ["outdoors", "wilderness", "environment", "earth"],
  },
  {
    canonical: "urban",
    category: "theme",
    aliases: ["city", "street", "metropolitan", "city life"],
  },
  {
    canonical: "introspective",
    category: "theme",
    aliases: ["self-reflection", "contemplative", "inner journey", "soul searching"],
  },
  {
    canonical: "rebellion",
    category: "theme",
    aliases: ["protest", "defiance", "anti-establishment", "resistance"],
  },
  {
    canonical: "faith",
    category: "theme",
    aliases: ["spiritual", "devotion", "belief", "religion", "divine"],
  },
  {
    canonical: "loss",
    category: "theme",
    aliases: ["grief", "mourning", "missing someone", "bereavement"],
  },
  {
    canonical: "redemption",
    category: "theme",
    aliases: ["comeback", "recovery", "second chance", "salvation"],
  },
  {
    canonical: "empowerment",
    category: "theme",
    aliases: ["confidence", "strength", "independence", "self-worth"],
  },
  {
    canonical: "nostalgia",
    category: "theme",
    aliases: ["memories", "remembrance", "good old days", "the past"],
  },
  {
    canonical: "freedom",
    category: "theme",
    aliases: ["liberation", "escape", "free spirit", "boundless"],
  },
  {
    canonical: "struggle",
    category: "theme",
    aliases: ["hardship", "adversity", "perseverance", "obstacles"],
  },
  {
    canonical: "success",
    category: "theme",
    aliases: ["achievement", "triumph", "winning", "victory"],
  },
  {
    canonical: "youth",
    category: "theme",
    aliases: ["growing up", "coming of age", "young love", "teenage"],
  },
  {
    canonical: "darkness",
    category: "theme",
    aliases: ["shadows", "night", "the abyss", "despair"],
  },
  {
    canonical: "adventure",
    category: "theme",
    aliases: ["exploration", "quest", "journey", "discovery"],
  },
  {
    canonical: "self-discovery",
    category: "theme",
    aliases: ["identity", "finding yourself", "awakening"],
  },
  {
    canonical: "social justice",
    category: "theme",
    aliases: ["activism", "equality", "justice", "civil rights"],
  },
  {
    canonical: "heartache",
    category: "theme",
    aliases: ["pain", "emotional pain", "anguish"],
  },

  // ── VOCAL ─────────────────────────────────────────────────────────────────
  {
    canonical: "male vocals",
    category: "vocal",
    aliases: ["male voice", "male singer", "baritone", "tenor"],
  },
  {
    canonical: "female vocals",
    category: "vocal",
    aliases: ["female voice", "female singer", "soprano", "alto"],
  },
  {
    canonical: "harmonies",
    category: "vocal",
    aliases: ["vocal harmonies", "backing vocals", "background vocals"],
  },
  {
    canonical: "falsetto",
    category: "vocal",
    aliases: ["head voice", "high register", "falsetto voice"],
  },
  {
    canonical: "rap",
    category: "vocal",
    aliases: ["rapping", "mc", "flow", "bars"],
  },
  {
    canonical: "spoken word",
    category: "vocal",
    aliases: ["spoken", "monologue", "narrative vocals", "poetry"],
  },
  {
    canonical: "choir",
    category: "vocal",
    aliases: ["chorus vocals", "choral", "gospel choir", "choral section"],
  },
  {
    canonical: "acapella",
    category: "vocal",
    aliases: ["a cappella", "vocal only", "no instruments", "unaccompanied"],
  },
  {
    canonical: "auto-tune",
    category: "vocal",
    aliases: ["autotune", "pitch correction", "t-pain effect", "vocoder"],
  },
  {
    canonical: "duet",
    category: "vocal",
    aliases: ["collaboration", "vocal duo", "two voices", "duo"],
  },
  {
    canonical: "beatbox",
    category: "vocal",
    aliases: ["beatboxing", "vocal percussion", "mouth beats"],
  },
  {
    canonical: "screaming",
    category: "vocal",
    aliases: ["screamo", "death growl", "harsh vocals", "screamed vocals"],
  },

  // ── PRODUCTION ───────────────────────────────────────────────────────────
  {
    canonical: "acoustic",
    category: "production",
    aliases: ["unplugged", "live instruments", "natural sound", "acoustic guitar"],
  },
  {
    canonical: "orchestral",
    category: "production",
    aliases: ["cinematic", "symphonic", "strings", "full orchestra"],
  },
  {
    canonical: "lo-fi",
    category: "production",
    aliases: ["lofi", "lo fi", "low fidelity", "tape hiss", "vinyl crackle"],
  },
  {
    canonical: "vintage",
    category: "production",
    aliases: ["retro", "classic sound", "old school sound", "throwback sound"],
  },
  {
    canonical: "minimalist",
    category: "production",
    aliases: ["sparse", "stripped down", "stripped-down", "bare bones"],
  },
  {
    canonical: "layered",
    category: "production",
    aliases: ["lush", "dense", "full production", "wall of sound"],
  },
  {
    canonical: "raw",
    category: "production",
    aliases: ["gritty", "unpolished", "rough"],
  },
  {
    canonical: "polished",
    category: "production",
    aliases: ["clean", "crisp", "slick", "radio ready", "professional"],
  },
  {
    canonical: "bass-heavy",
    category: "production",
    aliases: ["bass heavy", "sub-heavy", "booming bass", "bass driven"],
  },
  {
    canonical: "distorted",
    category: "production",
    aliases: ["distortion", "fuzzy", "overdriven", "saturated"],
  },
  {
    canonical: "sample-based",
    category: "production",
    aliases: ["sampling", "chopped samples", "sampled", "record digging"],
  },
  {
    canonical: "synth-driven",
    category: "production",
    aliases: ["synth heavy", "synthesizer heavy", "keyboard driven"],
  },
  {
    canonical: "piano-driven",
    category: "production",
    aliases: ["piano led", "piano heavy", "keys-driven", "piano based"],
  },
  {
    canonical: "guitar-driven",
    category: "production",
    aliases: ["guitar led", "guitar heavy", "guitar focused", "riff based"],
  },

  // ── KEY ───────────────────────────────────────────────────────────────────
  {
    canonical: "major",
    category: "key",
    aliases: ["major key", "bright key", "happy key", "ionian"],
  },
  {
    canonical: "minor",
    category: "key",
    aliases: ["minor key", "darker key", "sad key", "aeolian"],
  },
  { canonical: "dorian", category: "key", aliases: ["dorian mode", "dorian scale"] },
  {
    canonical: "mixolydian",
    category: "key",
    aliases: ["mixolydian mode", "mixolydian scale"],
  },
  {
    canonical: "pentatonic",
    category: "key",
    aliases: ["pentatonic scale", "five note scale", "penta"],
  },
  {
    canonical: "blues scale",
    category: "key",
    aliases: ["blues note", "blue note", "blues key", "six note blues"],
  },
  {
    canonical: "chromatic",
    category: "key",
    aliases: ["chromatic scale", "all twelve notes", "twelve tone"],
  },
  {
    canonical: "modal",
    category: "key",
    aliases: ["modal music", "church modes", "modal harmony"],
  },

  // ── SUNO STRUCTURAL ───────────────────────────────────────────────────────
  {
    canonical: "verse",
    category: "suno_structural",
    aliases: ["verse section", "stanza", "lyric verse"],
  },
  {
    canonical: "chorus",
    category: "suno_structural",
    aliases: ["refrain", "main hook", "sing along"],
  },
  {
    canonical: "bridge",
    category: "suno_structural",
    aliases: ["middle eight", "b section", "contrast section"],
  },
  {
    canonical: "pre-chorus",
    category: "suno_structural",
    aliases: ["pre chorus", "lift", "ramp", "pre hook"],
  },
  {
    canonical: "outro",
    category: "suno_structural",
    aliases: ["ending", "fade out", "coda", "finale", "end section"],
  },
  {
    canonical: "intro",
    category: "suno_structural",
    aliases: ["introduction", "opening", "beginning", "start section"],
  },
  {
    canonical: "breakdown",
    category: "suno_structural",
    aliases: ["break", "stripped section", "tension break"],
  },
  {
    canonical: "drop",
    category: "suno_structural",
    aliases: ["bass drop", "the drop", "main drop", "climax drop"],
  },
  {
    canonical: "interlude",
    category: "suno_structural",
    aliases: ["instrumental break", "skit", "musical pause"],
  },
  {
    canonical: "post-chorus",
    category: "suno_structural",
    aliases: ["post chorus", "after chorus", "chorus extension"],
  },
  {
    canonical: "hook",
    category: "suno_structural",
    aliases: ["earworm", "melodic hook", "catchy part"],
  },
  {
    canonical: "solo",
    category: "suno_structural",
    aliases: ["guitar solo", "instrumental solo", "lead break"],
  },
];

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();

  try {
    await client.query("BEGIN");

    // Disable the refresh trigger during bulk insert — we'll refresh once at the end
    await client.query("ALTER TABLE term DISABLE TRIGGER term_lookup_refresh");

    // Separate parents from children
    const parents = TERMS.filter((t) => !t.parentCanonical);
    const children = TERMS.filter((t) => t.parentCanonical);

    // Track canonical → id mapping
    const idMap = new Map<string, number>();

    // Insert parents first
    console.log(`Inserting ${parents.length} parent terms...`);
    for (const term of parents) {
      const aliases = term.aliases ?? [];
      const res = await client.query<{ id: number }>(
        `INSERT INTO term (canonical, category, aliases)
         VALUES ($1, $2, $3)
         ON CONFLICT (canonical, category) DO UPDATE
           SET aliases = EXCLUDED.aliases
         RETURNING id`,
        [term.canonical, term.category, aliases],
      );
      idMap.set(`${term.canonical}|${term.category}`, res.rows[0].id);
    }

    // Insert children with resolved parent_id
    console.log(`Inserting ${children.length} child terms...`);
    for (const term of children) {
      const aliases = term.aliases ?? [];

      // Resolve parent_id — parents share the same category
      const parentKey = `${term.parentCanonical}|${term.category}`;
      const parentId = idMap.get(parentKey) ?? null;

      if (term.parentCanonical && parentId === null) {
        console.warn(
          `  WARNING: parent not found for ${term.canonical} (looking for ${term.parentCanonical} in ${term.category})`,
        );
      }

      const res = await client.query<{ id: number }>(
        `INSERT INTO term (canonical, category, parent_id, aliases)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (canonical, category) DO UPDATE
           SET parent_id = EXCLUDED.parent_id,
               aliases   = EXCLUDED.aliases
         RETURNING id`,
        [term.canonical, term.category, parentId, aliases],
      );
      idMap.set(`${term.canonical}|${term.category}`, res.rows[0].id);
    }

    await client.query("COMMIT");

    // Re-enable trigger and do a single manual refresh
    await client.query("ALTER TABLE term ENABLE TRIGGER term_lookup_refresh");
    console.log("Refreshing term_lookup materialized view...");
    await client.query("REFRESH MATERIALIZED VIEW term_lookup");

    const countResult = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM term",
    );
    const lookupResult = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM term_lookup",
    );

    console.log(`\nSeed complete:`);
    console.log(`  term rows:        ${countResult.rows[0].count}`);
    console.log(`  term_lookup rows: ${lookupResult.rows[0].count}`);

    // Verify parent chains
    console.log("\nParent-chain verification (children of 'pop'):");
    const popChildren = await client.query(
      `SELECT t.canonical FROM term t
       JOIN term p ON t.parent_id = p.id
       WHERE p.canonical = 'pop' AND p.category = 'genre'
       ORDER BY t.canonical`,
    );
    console.log("  ", popChildren.rows.map((r) => r.canonical).join(", "));

    console.log("\nParent-chain verification (children of 'rock'):");
    const rockChildren = await client.query(
      `SELECT t.canonical FROM term t
       JOIN term p ON t.parent_id = p.id
       WHERE p.canonical = 'rock' AND p.category = 'genre'
       ORDER BY t.canonical`,
    );
    console.log("  ", rockChildren.rows.map((r) => r.canonical).join(", "));
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
