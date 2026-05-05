import type { ShortcutActionId } from "./keyboard-shortcut-actions";

export interface WalkthroughStep {
  title: string;
  description: string;
  targetRoute: string;
}

export interface Walkthrough {
  id: string;
  title: string;
  description: string;
  steps: WalkthroughStep[];
}

export const WALKTHROUGHS: Walkthrough[] = [
  {
    id: "first-song",
    title: "First Song",
    description: "Generate your first complete Suno-ready song package from scratch.",
    steps: [
      {
        title: "Open Studio Session",
        description:
          "Navigate to Studio Session using the sidebar. This is your main workspace for generating songs.",
        targetRoute: "/studio",
      },
      {
        title: "Describe your vibe",
        description:
          'Type a description in the text box — for example: "upbeat summer road trip song with female vocals and synth pop energy". Be specific about genre, mood, and instruments.',
        targetRoute: "/studio",
      },
      {
        title: "Generate your song",
        description:
          "Press Enter (or click Send) to generate. The AI will produce a Song Title, Style Keywords, Lyrics, and a Style Description.",
        targetRoute: "/studio",
      },
      {
        title: "Review and refine",
        description:
          'Use the Change toggles on any field you want rewritten. Send a follow-up like "make the chorus punchier" to iterate without rewriting everything.',
        targetRoute: "/studio",
      },
      {
        title: "Save to Song Library",
        description:
          'Click "Save to Song Library" in the Studio toolbar when you\'re happy with the result. Your song is stored and accessible at any time.',
        targetRoute: "/studio",
      },
    ],
  },
  {
    id: "deconstructor",
    title: "Deconstructor",
    description: "Use the 5D Analysis to understand the craft behind any set of lyrics.",
    steps: [
      {
        title: "Open Lyric Lens",
        description:
          'Navigate to "Lyric Lens" in the sidebar. This is where the Deconstructor lives.',
        targetRoute: "/lyric-lens",
      },
      {
        title: "Paste your lyrics",
        description:
          "Paste any song lyrics into the editor. Use standard section tags like [Verse], [Chorus], and [Bridge] to get the best analysis.",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Click a line to analyse",
        description:
          "Click any line in the parsed lyrics panel. The 5D Analysis panel opens on the right, showing Literal Meaning, Metaphor, Literary Devices, Emotional Contribution, and Cohesion.",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Explore Connection Maps",
        description:
          "Switch to the Connection Map tab to see a visual web of how that line connects to the rest of the song via rhyme, echo, motif, theme, and structure.",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Check the Cohesion Score",
        description:
          "Review the Cohesion Score panel for the full song. Scores cover Connection Density, Rhyme Participation, Motif Presence, and Cross-Section Reach, with specific improvement suggestions.",
        targetRoute: "/lyric-lens",
      },
    ],
  },
  {
    id: "rhymesmith",
    title: "RhymeSmith",
    description: "Find the perfect rhyme and refine the flow of any lyric line.",
    steps: [
      {
        title: "Open RhymeSmith Toolkit",
        description: 'Navigate to "RhymeSmith Toolkit" in the sidebar under Lyric Lens.',
        targetRoute: "/lyric-lens/rhymesmith",
      },
      {
        title: "Enter a target word",
        description:
          "Type a word in the search field. RhymeSmith generates Perfect, Slant, Multisyllabic, and Internal rhyme suggestions, plus rhyming synonyms.",
        targetRoute: "/lyric-lens/rhymesmith",
      },
      {
        title: "Add context for better AI suggestions",
        description:
          "Paste the full line you're working on into the context field. The AI uses this to score each rhyme suggestion for thematic fit and emotional tone.",
        targetRoute: "/lyric-lens/rhymesmith",
      },
      {
        title: "Review Suitability Scores",
        description:
          "Each suggestion shows a Suitability Score combining Syllable Match, Thematic Fit, and Emotional Tone. Higher scores mean the word fits your lyric's context better.",
        targetRoute: "/lyric-lens/rhymesmith",
      },
      {
        title: "Check Singability",
        description:
          "Enter a full lyric line in the Singability Analyzer to see its syllable count and score. The ideal range is 6–10 syllables for most song sections.",
        targetRoute: "/lyric-lens/rhymesmith",
      },
    ],
  },
  {
    id: "variant-forge",
    title: "Variant Forge",
    description: "Generate six creative transformations of lyrics and cherry-pick the best lines.",
    steps: [
      {
        title: "Open Variant Forge",
        description: 'Navigate to "Variant Forge" in the sidebar under Lyric Lens.',
        targetRoute: "/lyric-lens/variant-forge",
      },
      {
        title: "Paste your lyrics",
        description:
          "Paste the lyrics you want to transform. Variant Forge generates six distinct flavors based on your input.",
        targetRoute: "/lyric-lens/variant-forge",
      },
      {
        title: "Generate variants",
        description:
          'Click "Generate Variants". The AI creates six versions: More Metaphorical, Catchier Hook, More Vulnerable, More Conversational, More Anthemic, and Darker Edge.',
        targetRoute: "/lyric-lens/variant-forge",
      },
      {
        title: "Select lines to merge",
        description:
          "Click individual lines across any variant to select them. Selected lines are highlighted and added to your merge queue.",
        targetRoute: "/lyric-lens/variant-forge",
      },
      {
        title: "Export your merged lyrics",
        description:
          'Review your selections in the Merge panel, then click "Export" to copy the merged lyrics to the clipboard or send them back to Studio Session.',
        targetRoute: "/lyric-lens/variant-forge",
      },
    ],
  },
  {
    id: "connection-maps",
    title: "Connection Maps",
    description:
      "Visualise how every line in a song connects to every other through rhyme, motif, and theme.",
    steps: [
      {
        title: "Open Lyric Lens with lyrics",
        description:
          "Navigate to Lyric Lens and paste a set of lyrics. Connection Maps work on the parsed lyrics displayed in the editor.",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Switch to Connection Map view",
        description:
          'Click the "Connection Map" tab in the Lyric Lens toolbar. The map displays nodes for each lyric line and edges for each connection.',
        targetRoute: "/lyric-lens",
      },
      {
        title: "Click a node to inspect",
        description:
          "Click any line node on the map. The panel on the right shows every connection that line has, with the connection type (rhyme, echo, motif, theme, structure) and strength (1–5).",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Filter by connection type",
        description:
          "Use the filter buttons above the map to show only rhyme, echo, motif, theme, or structure connections. This helps focus on specific aspects of song cohesion.",
        targetRoute: "/lyric-lens",
      },
      {
        title: "Read the strength score",
        description:
          "Each connection has a strength from 1 (weak) to 5 (strong). Thicker edges on the map indicate stronger connections. Use this to identify the most structurally important lines.",
        targetRoute: "/lyric-lens",
      },
    ],
  },
];

export interface KeyboardShortcut {
  category: string;
  label: string;
  keys: string[];
  /** Present on the 8 user-customizable actions. */
  actionId?: ShortcutActionId;
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  { category: "Global", label: "Open Command Palette", keys: ["Ctrl", "K"] },
  { category: "Global", label: "Open / Close Help", keys: ["Ctrl", "H"] },
  { category: "Global", label: "Toggle Sidebar", keys: ["Ctrl", "B"] },
  { category: "Studio Session", label: "Send message / Generate", keys: ["Enter"] },
  { category: "Studio Session", label: "Insert new line in prompt", keys: ["Shift", "Enter"] },
  {
    category: "Studio Session",
    label: "Generate (AI)",
    keys: ["Ctrl", "Enter"],
    actionId: "studio.generate",
  },
  { category: "Studio Session", label: "Save song", keys: ["Ctrl", "S"], actionId: "studio.save" },
  {
    category: "Studio Session",
    label: "Undo lyric edit",
    keys: ["Ctrl", "Z"],
    actionId: "studio.undo",
  },
  {
    category: "Studio Session",
    label: "Redo lyric edit",
    keys: ["Ctrl", "Shift", "Z"],
    actionId: "studio.redo",
  },
  { category: "Studio Session", label: "Copy lyrics", keys: ["Ctrl", "Shift", "C"] },
  {
    category: "Lyric Lens",
    label: "Analyze selected line",
    keys: ["Ctrl", "Enter"],
    actionId: "lens.analyze",
  },
  {
    category: "Lyric Lens",
    label: "Save lyrics edits",
    keys: ["Ctrl", "S"],
    actionId: "lens.save",
  },
  { category: "Lyric Lens", label: "Undo lyric edit", keys: ["Ctrl", "Z"], actionId: "lens.undo" },
  {
    category: "Lyric Lens",
    label: "Redo lyric edit",
    keys: ["Ctrl", "Shift", "Z"],
    actionId: "lens.redo",
  },
  {
    category: "Song Library",
    label: "Save song edits",
    keys: ["Ctrl", "S"],
    actionId: "library.save",
  },
  {
    category: "Song Library",
    label: "Undo lyrics edit",
    keys: ["Ctrl", "Z"],
    actionId: "library.undo",
  },
  {
    category: "Song Library",
    label: "Redo lyrics edit",
    keys: ["Ctrl", "Shift", "Z"],
    actionId: "library.redo",
  },
  { category: "Knowledge Base", label: "Open file picker (upload document)", keys: ["Ctrl", "S"] },
  { category: "RhymeSmith", label: "Search rhymes", keys: ["Enter"] },
  { category: "Music Terms", label: "Focus search", keys: ["/"] },
  {
    category: "Music Terms",
    label: "Undo search edit",
    keys: ["Ctrl", "Z"],
    actionId: "terms.undo",
  },
  {
    category: "Music Terms",
    label: "Redo search edit",
    keys: ["Ctrl", "Shift", "Z"],
    actionId: "terms.redo",
  },
  { category: "Song Map", label: "Deselect node", keys: ["Escape"] },
  { category: "Help Window", label: "Close Help window", keys: ["Escape"] },
];

// ─── Section content data ────────────────────────────────────────────────────
// Each export below is consumed by GuideContent in help-window.tsx.
// Rendering templates live in the component; all copy and structured data lives here.

export interface TermDef {
  term: string;
  desc: string;
  color?: string;
}

export interface GenreGuide {
  genre: string;
  tips: string[];
}

export interface TroubleshootItem {
  problem: string;
  solution: string;
}

export interface OutputField {
  name: string;
  desc: string;
  limit?: string;
}

// Welcome section
export const WELCOME_FEATURES: { name: string; desc: string }[] = [
  {
    name: "Studio Session",
    desc: "Your main workspace. Describe a vibe and generate Suno-ready song packages with AI assistance, save versions as branches, and send straight to Suno.",
  },
  {
    name: "Song Library",
    desc: "Folder-based storage for every song you save. Organise with smart folders, move, duplicate, restore from trash, and re-open any song in Studio.",
  },
  {
    name: "Lyric Lens — Song Overview",
    desc: "High-level metrics, structural gaps, and craft insights for the active song, with one-click jumps into deeper tools.",
  },
  {
    name: "Lyric Lens — Deconstructor",
    desc: "Paste any lyrics for a deep 5D line-by-line analysis covering meaning, metaphor, devices, emotion, and cohesion.",
  },
  {
    name: "Lyric Lens — RhymeSmith",
    desc: "Find perfect, slant, and multisyllabic rhymes for any word, with AI-scored thematic fit and a singability analyzer.",
  },
  {
    name: "Lyric Lens — Variant Forge",
    desc: "Generate six creative transformations of your lyrics and cherry-pick the best lines into a merged version.",
  },
  {
    name: "Lyric Lens — Connection Maps",
    desc: "Visualise how every line connects to every other through rhyme, echo, motif, theme, and structure.",
  },
  {
    name: "Lyric Lens — Style Discovery",
    desc: "Reverse-engineer the genre, mood, and production palette of any lyrics so you can match (or remix) the style on purpose.",
  },
  {
    name: "Cover Art",
    desc: "Generate AI cover art that matches the mood and style of your saved song, ready to attach when you publish on Suno.",
  },
  {
    name: "Suno Send",
    desc: "Send any saved song straight to Suno with the right Style Keywords, Lyrics, and instrumental toggle pre-filled — no copy-pasting.",
  },
  {
    name: "Knowledge Base",
    desc: "Upload reference documents that the AI reads every time it generates — teach it your Suno style and preferences.",
  },
  {
    name: "Music Terms Database",
    desc: "A searchable library of 5,386 musical keywords the AI draws from to build precise Suno style prompts.",
  },
];

export const WELCOME_QUICK_START: string[] = [
  "Go to Studio Session in the sidebar",
  "Type a vibe — genre, mood, instruments, theme",
  "Press Enter and review the four generated fields",
  "Save the song to your library, then click Send to Suno (or copy the Style Keywords and Lyrics) to generate audio",
];

// Deconstructor section
export const ANALYSIS_DIMENSIONS: TermDef[] = [
  {
    term: "Literal Meaning",
    desc: "What the line says on the surface, in the context of its section.",
  },
  {
    term: "Metaphor & Subtext",
    desc: "Identifies the primary figurative device (simile, conceptual, emphasis) and explains the deeper meaning.",
  },
  {
    term: "Literary Devices",
    desc: "Automatically detected devices: alliteration, assonance, consonance, repetition, anaphora, imagery, simile, em-dash pauses, ellipsis, and emphasis.",
  },
  {
    term: "Emotional Contribution",
    desc: "The mood (Tender, Melancholic, Hopeful, Intense, Introspective, Joyful, Anxious, Ethereal), intensity score (1–10), and structural role (Anchor, Pivot, Builder, Release) based on the line's position and section type.",
  },
  {
    term: "Cohesion Summary",
    desc: "How the line serves its section's narrative purpose (e.g. \"Supports the verse's role of narrative development\").",
  },
];

export const COHESION_DIMENSIONS: { name: string; pts: number; desc: string }[] = [
  { name: "Connection Density", pts: 30, desc: "Average number of connections per line" },
  {
    name: "Rhyme Participation",
    pts: 25,
    desc: "Percentage of lines that rhyme with at least one other",
  },
  {
    name: "Motif Presence",
    pts: 25,
    desc: "Percentage of lines that share thematic imagery or word echoes",
  },
  {
    name: "Cross-Section Reach",
    pts: 20,
    desc: "Percentage of lines with connections that span across sections",
  },
];

export const LYRICS_SECTION_TAGS: string[] = ["[Verse]", "[Chorus]", "[Bridge]", "[Outro]"];

// RhymeSmith section
export const RHYME_CATEGORIES: TermDef[] = [
  {
    term: "Perfect",
    desc: 'Words with an exact matching end sound (e.g. "light" / "night").',
  },
  {
    term: "Slant",
    desc: "Near-rhymes that share some but not all sounds — useful for creating a sense of tension or off-beat rhythm.",
  },
  {
    term: "Multisyllabic",
    desc: 'Multi-syllable words or phrases that rhyme on the final stressed syllable and beyond (e.g. "dynamite" / "satellite").',
  },
  {
    term: "Internal",
    desc: "Words that rhyme with the target word but can be placed mid-line rather than at the end, creating internal rhyme patterns.",
  },
  {
    term: "Rhyming Synonyms",
    desc: "Words with similar meaning to the target that also rhyme, provided by the AI. Highly useful for replacing a word without changing the line's intent.",
  },
  {
    term: "Plain Synonyms",
    desc: "Direct synonyms from the AI that may not rhyme but offer alternative word choices.",
  },
];

export const SUITABILITY_DIMENSIONS: TermDef[] = [
  {
    term: "Syllable Match",
    desc: "How close the word's syllable count is to the target word",
  },
  {
    term: "Thematic Fit",
    desc: "How well the word fits the themes in your context line (scored by the AI)",
  },
  {
    term: "Emotional Tone",
    desc: "How well the word's emotional register matches the context line",
  },
];

// Variant Forge section
export const VARIANT_FLAVORS: { name: string; desc: string }[] = [
  {
    name: "More Metaphorical",
    desc: "Replaces direct statements with figurative imagery and symbolism.",
  },
  {
    name: "Catchier Hook",
    desc: "Rewrites the chorus and key lines to maximise memorability and sing-along potential.",
  },
  {
    name: "More Vulnerable",
    desc: "Opens up the emotional register — more personal, confessional, and raw.",
  },
  {
    name: "More Conversational",
    desc: "Strips formal language into natural, spoken-word-style phrasing.",
  },
  {
    name: "More Anthemic",
    desc: "Amplifies the scale and collective emotion — bigger, bolder, stadium-ready.",
  },
  {
    name: "Darker Edge",
    desc: "Leans into tension, shadow, and darker emotional undertones.",
  },
];

// Connection Maps section
export const CONNECTION_TYPES: TermDef[] = [
  {
    term: "Rhyme",
    desc: "Two lines share the same end sound. The most common musical connection.",
  },
  {
    term: "Echo",
    desc: "Two lines share one or more significant words (longer than 3 characters). Echoes create thematic continuity without requiring rhyme.",
  },
  {
    term: "Motif",
    desc: "Both lines contain words from the same motif cluster (water/rain, fire/heat, light/dark, digital/tech, nature/earth, time/memory, journey/motion). Motifs are the recurring imagery that gives a song its identity.",
  },
  {
    term: "Theme",
    desc: "Both lines touch the same thematic field (technology, nature, emotion, sound, time, motion) across different sections.",
  },
  {
    term: "Structure",
    desc: "Two lines occupy parallel positions in sections of the same type (e.g. line 2 of Verse 1 and line 2 of Verse 2).",
  },
];

// Studio section
export const STUDIO_OUTPUT_FIELDS: OutputField[] = [
  { name: "Song Title", desc: "A creative name for the song." },
  {
    name: "Style Keywords",
    desc: "Comma-separated style tags for Suno's Style field.",
    limit: "1,000 characters",
  },
  {
    name: "Lyrics",
    desc: "Full lyrics using Suno section tags. A warning appears if lyrics exceed 5,000 characters or are shorter than 300 characters.",
  },
  {
    name: "Style Description",
    desc: "A 1–3 sentence prose description for Suno's description box.",
    limit: "1,000 characters",
  },
];

// Music Terms section
export const MUSIC_TERMS_TIERS: TermDef[] = [
  { term: "T1 — Genre & Style", desc: "Top-level genre labels", color: "text-blue-400" },
  { term: "T2 — Mood & Texture", desc: "Emotional tone and sonic feel", color: "text-purple-400" },
  {
    term: "T3 — Technical",
    desc: "Production techniques, instruments",
    color: "text-emerald-400",
  },
  { term: "T4 — Other", desc: "Miscellaneous descriptors", color: "text-orange-400" },
];

export const MUSIC_TERMS_SOURCES: TermDef[] = [
  {
    term: "Suno Verified",
    desc: "1,146 terms confirmed to work well in Suno prompts",
    color: "text-sky-400",
  },
  { term: "User Contribution", desc: "4,240 community-submitted terms" },
];

// Poe Integration section
export const POE_SETUP_STEPS: string[] = [
  "Go to poe.com/api_key and generate an API key (requires a Poe account)",
  "Open Settings → AI in Lyric Loom",
  "Paste your API key into the Poe API Key field and save",
  "Poe-compatible models will now appear in the model selector in Studio Session",
];

export const POE_SEED_PROMPT_TIPS: string[] = [
  "Keep the bot's own system prompt focused on Suno output format",
  "Upload a Knowledge Base document with your preferred style rules",
  "Test with a specific genre — Poe models often have different creative strengths than general-purpose models",
];

export const POE_TROUBLESHOOT_ITEMS: TroubleshootItem[] = [
  {
    problem: "Model not appearing?",
    solution:
      "Ensure the API key is saved correctly and the model name matches exactly what Poe displays.",
  },
  {
    problem: "Timeout errors?",
    solution:
      "Poe bots can be slower than direct OpenAI calls. Try a simpler prompt or a different Poe bot.",
  },
  {
    problem: "Unexpected output format?",
    solution:
      "The Poe bot may not have been configured to output Suno section tags. Add a Knowledge Base document instructing it to use [Verse], [Chorus], etc.",
  },
  {
    problem: "API key rejected?",
    solution:
      "Keys expire or may be revoked if your Poe subscription lapses. Generate a new key from poe.com/api_key.",
  },
];

// Pro Tips section
export const MOTIF_STRATEGY_TIPS: string[] = [
  "Introduce the motif in the first verse — plant the seed before the chorus blooms it",
  'Echo the motif in a different context in the bridge to create a "twist"',
  'In your Studio Session prompt, name the motif explicitly: "use water imagery throughout"',
  "After generating, run the lyrics through the Deconstructor's Connection Map to verify motif consistency",
];

export const SINGABILITY_PRINCIPLES: string[] = [
  "Aim for 6–10 syllables per line in verses and choruses — use RhymeSmith's Singability Analyzer to check",
  'Avoid stacked consonant clusters at the start of phrases ("struck strength" is hard to sing fast)',
  "Open vowels (ah, oh, ay) sustain well — place them on the beat's peak note",
  "Vary line lengths within a section to create rhythmic contrast and avoid monotony",
];

export const WRITERS_BLOCK_STRATEGIES: { label: string; desc: string }[] = [
  {
    label: "Constraint prompt",
    desc: 'Give the AI an unusual constraint: "write a chorus using only one-syllable words" or "no rhyming at all." Constraints force creative detours.',
  },
  {
    label: "Genre swap",
    desc: 'Take your existing lyrics and ask Variant Forge to generate a "Darker Edge" or "More Conversational" version. Sometimes the variant unlocks the angle you needed.',
  },
  {
    label: "Reverse engineering",
    desc: "Paste lyrics from a song you admire into the Deconstructor. Study its motif and structure, then use that pattern as a template for your own prompt.",
  },
  {
    label: "Specificity injection",
    desc: 'Replace vague words in your prompt with hyper-specific sensory details: instead of "sad," try "3am, cold coffee, unanswered texts."',
  },
];

export const GENRE_GUIDES: GenreGuide[] = [
  {
    genre: "Synthwave",
    tips: [
      "Use T1 terms: synthwave, retrowave, outrun — combine with T2 moods like nostalgic or cinematic",
      "Lyrical themes: neon city nights, driving fast, 80s nostalgia, digital dreams",
      "Avoid acoustic instrument references — lean into synths, sequencers, and drum machines",
      "Prompt tip: 'upbeat synthwave, driving arpeggios, vocoder harmonies, nostalgic and cinematic'",
    ],
  },
  {
    genre: "Folk",
    tips: [
      "Use T3 terms: fingerpicked acoustic, open tuning, pedal steel — for authentic texture",
      "Lyrical themes: place-names, seasons, people, working-class life, old heartaches",
      "Storytelling over abstraction — folk lyrics name specific people and places",
      "Prompt tip: 'gentle fingerpicked folk, storytelling, Appalachian influence, reflective'",
    ],
  },
  {
    genre: "Hip-Hop",
    tips: [
      "Specify flow in your prompt: 'rapid-fire delivery' vs 'laid-back melodic rap'",
      "Use T3 terms: trap hi-hats, 808 bass, boom bap — they signal era and sub-genre to Suno",
      "Internal rhyme and multisyllabic rhymes matter most — use RhymeSmith's Multisyllabic tab",
      "Prompt tip: 'dark trap, heavy 808 bass, introspective lyricism, minimal melody'",
    ],
  },
  {
    genre: "Pop",
    tips: [
      "Chorus-first thinking: the hook needs to stand alone — generate it separately then build verses around it",
      "Use T2 mood terms heavily: uplifting, euphoric, anthemic — pop is emotion-first",
      "Pre-chorus is key: use Variant Forge's 'Catchier Hook' flavor to strengthen the pre-chorus build",
      "Prompt tip: 'polished pop production, anthemic chorus, radio-ready, emotional and uplifting'",
    ],
  },
];

// Settings section
export const SETTINGS_AI_OPTIONS: string[] = [
  "Default tone(s) — 16 presets like Neutral, Poetic, Melancholic, Cinematic, Nostalgic",
  "Default genre(s) — 18 presets plus a free-text custom field",
  "Default AI model pre-selected in Studio Session (OpenAI, Moonshot, or any Poe model you've configured)",
  "Response length: Short, Medium, or Detailed",
  "Language / dialect for generated lyrics — 20+ presets including AAVE",
  "Emoji usage: Off, Title only, Section headers, Title + headers, or Anywhere",
  "Cliché filter toggle (AI post-processing) to remove tired phrasing",
];

export const SETTINGS_STUDIO_OPTIONS: string[] = [
  "Auto-save generated songs to the library",
  "Show live word count below each output box",
  "Line numbers in the lyrics editor",
  "Spellcheck on/off in the lyrics editor",
  "Show the Exclude Styles field for fine-grained Suno control",
  "Default Suno profile URL and default instrumental toggle for Send to Suno",
  "13 themes (Dark, Midnight, Sunset, Forest, Ocean, Arctic, Rose Gold, Neon, Solarized, Mocha, Ash, plus light and system) and 16 accent colors",
  "Compact mode, dyslexia-friendly font, reduce motion, and font-size controls",
];
