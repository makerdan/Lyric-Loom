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
  {
    id: "song-library-folders",
    title: "Song Library & Folders",
    description: "Organise your saved songs with folders, smart folders, and the trash workflow.",
    steps: [
      {
        title: "Open Song Library",
        description:
          "Navigate to Song Library in the sidebar to see all your saved songs. Each card shows the title, genre, and when it was last edited.",
        targetRoute: "/my-songs",
      },
      {
        title: "Create a folder",
        description:
          'Click the folder icon or use the sidebar context menu to create a new folder. Give it a descriptive name — for example "Draft Ideas" or "Released".',
        targetRoute: "/my-songs",
      },
      {
        title: "Move songs into a folder",
        description:
          "Drag a song card onto a folder in the sidebar, or open the song and assign a folder from the edit panel. You can also move songs between folders at any time.",
        targetRoute: "/my-songs",
      },
      {
        title: "Explore smart folders",
        description:
          "Smart folders appear automatically and group songs by genre, tone, or rating. They update in real time — no manual maintenance needed.",
        targetRoute: "/my-songs",
      },
      {
        title: "Restore a deleted song",
        description:
          'Navigate to the Trash page from the sidebar. Find the song you deleted and click "Restore". It will return to its original folder (or the root library if the folder was deleted).',
        targetRoute: "/my-songs",
      },
    ],
  },
  {
    id: "versioning-branches",
    title: "Versioning & Branches",
    description: "Save named versions of a song and switch between them without losing any work.",
    steps: [
      {
        title: "Open a song in Studio",
        description:
          "Load any saved song into Studio Session by clicking its card in Song Library and choosing Open in Studio.",
        targetRoute: "/studio",
      },
      {
        title: "Create a branch",
        description:
          'Click the branch icon in the Studio toolbar and choose "New Branch". Give it a name like "Alt Chorus" or "Darker Version". The new branch is a full copy of the current song state.',
        targetRoute: "/studio",
      },
      {
        title: "Save a snapshot",
        description:
          'After editing lyrics or style fields, click "Save Snapshot" to checkpoint the current state on the active branch. Snapshots are timestamped and stored in the branch history.',
        targetRoute: "/studio",
      },
      {
        title: "View branch lineage",
        description:
          "Open the Lineage View from the branch menu to see all branches and their snapshots in a visual timeline. Each snapshot shows what changed and when it was saved.",
        targetRoute: "/studio",
      },
      {
        title: "Restore a snapshot",
        description:
          "In the Lineage View, click any snapshot and choose Restore to load that exact state back into the Studio editor. Your other branches and snapshots are not affected.",
        targetRoute: "/studio",
      },
    ],
  },
  {
    id: "byok-setup",
    title: "BYOK Setup",
    description: "Add your own API key to unlock more models and earn a subscription discount.",
    steps: [
      {
        title: "Open Settings",
        description: "Navigate to Settings using the sidebar or the keyboard shortcut Ctrl+,.",
        targetRoute: "/settings",
      },
      {
        title: "Go to the AI tab",
        description:
          'Click the "AI & Writing" tab in Settings. The BYOK (Bring Your Own Key) section is near the bottom of the page.',
        targetRoute: "/settings",
      },
      {
        title: "Add a provider key",
        description:
          "Click Add Key next to the provider you want (e.g. OpenAI, Anthropic, or Google Gemini). Paste your API key and click Validate. Lyric Loom checks the key in real time.",
        targetRoute: "/settings",
      },
      {
        title: "Confirm model discovery",
        description:
          "After validation, the models available on that key appear in the model selector in Studio Session. You can now use them for all AI features.",
        targetRoute: "/settings",
      },
      {
        title: "Set email alert preferences",
        description:
          "In the BYOK section, enable the email alert toggle so Lyric Loom notifies you if a key stops working. This prevents silent generation failures.",
        targetRoute: "/settings",
      },
    ],
  },
  {
    id: "search-find-similar",
    title: "Search & Find Similar",
    description:
      "Find songs by keyword, tag, or semantic similarity using the hybrid search engine.",
    steps: [
      {
        title: "Open Song Library",
        description:
          "Navigate to Song Library. The search bar at the top searches across all your saved songs in real time.",
        targetRoute: "/my-songs",
      },
      {
        title: "Use the keyword search",
        description:
          "Type any word or phrase into the search bar. Full-text search scans titles, lyrics, style keywords, and notes instantly as you type.",
        targetRoute: "/my-songs",
      },
      {
        title: "Apply tag filters",
        description:
          "Use the filter chips below the search bar to narrow results by genre, mood, folder, or rating. Filters combine with your keyword search.",
        targetRoute: "/my-songs",
      },
      {
        title: "Find similar songs",
        description:
          'Open any song, then click "Find Similar" on the song card or in the edit panel. Semantic search finds songs that are thematically or stylistically similar, even if they share no exact keywords.',
        targetRoute: "/my-songs",
      },
      {
        title: "Check the indexer progress",
        description:
          "The Indexer Progress Indicator in the Song Library header shows how many songs have been indexed for semantic search. Songs added recently may show as stale until the background indexer processes them.",
        targetRoute: "/my-songs",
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
    name: "Versioning & Branches",
    desc: "Save named branches and timestamped snapshots of any song directly in Studio Session. Switch between versions at any time using the Lineage View.",
  },
  {
    name: "Hybrid Search & Find Similar",
    desc: "Keyword and semantic search across your Song Library. Find Similar uses AI vector search to surface songs that share themes or style, not just matching words.",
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
    name: "Lyric Lens — Flow Analyzer",
    desc: "Detects rhythmic patterns and counts syllables per line and per section to show where the flow breaks down or excels.",
  },
  {
    name: "Lyric Lens — Singability Engine",
    desc: "Identifies hard-to-sing consonant clusters and scores each line for vocal ease, so you can fix lines before they hit the studio.",
  },
  {
    name: "Lyric Lens — Cohesion Meter",
    desc: "Evaluates thematic and structural consistency across the whole song, separate from the Deconstructor's per-line Cohesion Score.",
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
    name: "Lyric Lens — Lyric Coach",
    desc: "Analyzes bracket instructions in your lyrics and suggests Music Terms Database keywords to fill them. AI Rewrite rewrites any single bracket in context.",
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
  {
    name: "BYOK — Bring Your Own Key",
    desc: "Add API keys from OpenAI, Anthropic, Google Gemini, DeepSeek, Mistral, or Groq. BYOK unlocks those provider's models and earns a discount on your subscription.",
  },
  {
    name: "Subscription Plans",
    desc: "Free, Creator, and Pro tiers with different AI credit allowances, feature access, and model selections. Upgrade any time in Settings.",
  },
  {
    name: "Command Palette",
    desc: "Press Ctrl+K (Cmd+K on Mac) from anywhere to open a quick-action search for navigating pages and performing workspace actions without the mouse.",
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
  "Default AI model pre-selected in Studio Session — choose from built-in models (GPT-4o, GPT-4.1, and more), any Poe model you've configured, or a model from a BYOK provider you've added",
  "Response length: Short, Medium, or Detailed",
  "Language / dialect for generated lyrics — 20+ presets including AAVE",
  "Emoji usage: Off, Title only, Section headers, Title + headers, or Anywhere",
  "Cliché filter toggle (AI post-processing) to remove tired phrasing",
  "BYOK (Bring Your Own Key) — add API keys for OpenAI, Anthropic, Google Gemini, DeepSeek, Mistral, or Groq to unlock those models and earn a subscription discount",
  "BYOK email alerts — enable notifications so Lyric Loom emails you if a BYOK key stops working",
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

// ─── New feature data exports ─────────────────────────────────────────────────

export interface ByokProvider {
  name: string;
  desc: string;
}

export const BYOK_PROVIDERS: ByokProvider[] = [
  {
    name: "OpenAI",
    desc: "Unlocks GPT-4o, o3, and o4-mini. Ideal for high-quality creative writing and multi-step reasoning.",
  },
  {
    name: "Anthropic",
    desc: "Unlocks Claude 3.5 Sonnet and Claude 3 Haiku. Strong on nuanced tone and long-context lyrics.",
  },
  {
    name: "Google Gemini",
    desc: "Unlocks Gemini 1.5 Pro and Gemini Flash. Great for multilingual lyrics and cost-effective bulk generation.",
  },
  {
    name: "DeepSeek",
    desc: "Unlocks DeepSeek-Chat and DeepSeek-Coder. Cost-effective option with solid creative output.",
  },
  {
    name: "Mistral",
    desc: "Unlocks Mistral Large and Mixtral models. Fast inference with good creative writing results.",
  },
  {
    name: "Groq",
    desc: "Unlocks ultra-fast inference on Llama and Mixtral models hosted on Groq's LPU hardware. Best for rapid iteration.",
  },
];

export interface PlanTier {
  name: string;
  desc: string;
  highlights: string[];
}

export const PLAN_TIERS: PlanTier[] = [
  {
    name: "Free",
    desc: "Get started without a credit card.",
    highlights: [
      "Limited AI generation credits per month",
      "Access to Studio Session, Song Library, and Lyric Lens tools",
      "Music Terms Database and Knowledge Base (read-only built-ins)",
      "No BYOK discount eligible",
    ],
  },
  {
    name: "Creator",
    desc: "For regular users who need more headroom.",
    highlights: [
      "Increased monthly AI credits",
      "Full Knowledge Base upload access",
      "BYOK key support with subscription discount",
      "AI credit add-on packs available",
    ],
  },
  {
    name: "Pro",
    desc: "For power users and professional songwriters.",
    highlights: [
      "Highest monthly AI credits",
      "Priority AI routing for faster generation",
      "All Creator features plus early access to new Lyric Lens tools",
      "Larger BYOK discount",
    ],
  },
];

export interface BranchConcept {
  term: string;
  desc: string;
}

export const BRANCH_CONCEPTS: BranchConcept[] = [
  {
    term: "Branch",
    desc: 'A named parallel version of a song (e.g. "Main", "Alt Chorus", "Darker Version"). Branches share the same song identity but evolve independently from the point they were created.',
  },
  {
    term: "Snapshot",
    desc: "A timestamped checkpoint within a branch. Every time you click Save Snapshot, the current state of all four output fields is preserved. You can return to any snapshot without losing other work.",
  },
  {
    term: "Lineage View",
    desc: "A visual timeline of all branches and their snapshots for a song. Shows when each snapshot was saved, what changed, and lets you restore any historical state with one click.",
  },
];

export interface SearchFeature {
  name: string;
  desc: string;
}

export const SEARCH_FEATURES: SearchFeature[] = [
  {
    name: "Full-Text Search",
    desc: "Searches titles, lyrics, style keywords, and notes across your entire Song Library as you type. Results are ranked by relevance.",
  },
  {
    name: "Semantic / Find Similar",
    desc: "Uses AI vector embeddings to find songs that are thematically or stylistically close, even when they share no matching keywords. Click Find Similar on any song card to trigger it.",
  },
  {
    name: "Tag Filtering",
    desc: "Filter chips below the search bar narrow results by genre, mood, folder, or star rating. Combine filters with a keyword search for precise results.",
  },
  {
    name: "Indexer Progress Indicator",
    desc: "Shows how many songs have been indexed for semantic search. Newly added or edited songs may appear as stale until the background indexer processes them — this typically completes within a few minutes.",
  },
];

export interface LyricLensTool {
  name: string;
  access: string;
  desc: string;
}

export const LYRIC_LENS_TOOLS: LyricLensTool[] = [
  {
    name: "Song Overview",
    access: "Lyric Lens sidebar",
    desc: "Narrative arc map, rhyme scheme visualisation, motif detection, and high-level craft metrics for the active song. One-click links jump you straight into the relevant deep-dive tool.",
  },
  {
    name: "Deconstructor",
    access: "Lyric Lens sidebar",
    desc: "Click any lyric line for a 5D analysis covering literal meaning, metaphor, literary devices, emotional contribution, and cohesion summary.",
  },
  {
    name: "Flow Analyzer",
    access: "Lyric Lens sidebar",
    desc: "Detects rhythmic patterns and counts syllables per line and per section. Highlights sections where flow breaks or becomes monotonous so you know exactly which lines to revise.",
  },
  {
    name: "Singability Engine",
    access: "Lyric Lens sidebar",
    desc: "Identifies consonant clusters and other phonetic patterns that are difficult to sing at tempo. Each line receives a singability score and actionable suggestions.",
  },
  {
    name: "Cohesion Meter",
    access: "Lyric Lens sidebar",
    desc: "Evaluates the whole song's thematic and structural consistency — distinct from the Deconstructor's per-line Cohesion Score. Shows which sections drift from the central motif or emotional arc.",
  },
  {
    name: "RhymeSmith Toolkit",
    access: "Lyric Lens sidebar",
    desc: "Generates perfect, slant, multisyllabic, and internal rhyme suggestions for any word, with AI-scored thematic fit and a line-level Singability Analyzer.",
  },
  {
    name: "Variant Forge",
    access: "Lyric Lens sidebar",
    desc: "Generates six flavored transformations of a set of lyrics simultaneously. Cherry-pick individual lines from any variant to build a best-of merged version.",
  },
  {
    name: "Connection Maps",
    access: "Connection Map tab inside Lyric Lens",
    desc: "Visual graph showing every structural link between lyric lines — rhyme, echo, motif, theme, and structural parallels — with edge weights reflecting connection strength.",
  },
  {
    name: "Style Discovery",
    access: "Lyric Lens sidebar",
    desc: "Reverse-engineers the genre, mood, and production palette from pasted lyrics. Use it to match an artist's style intentionally or to discover what makes a song sound the way it does.",
  },
  {
    name: "Lyric Coach",
    access: "Lyric Lens sidebar",
    desc: "Analyzes bracket instructions in your lyrics (e.g. [upbeat pop]) and surfaces ranked Music Terms Database keyword suggestions for each bracket. AI Rewrite regenerates a single bracket in context.",
  },
];

// ─── Lyric Coach section ──────────────────────────────────────────────────────

export const LYRIC_COACH_FEATURES: TermDef[] = [
  {
    term: "Term Suggestions",
    desc: "Chip-style keyword suggestions pulled from the Music Terms Database, ranked by relevance to the bracket's content and the song's genre context.",
  },
  {
    term: "AI Rewrite",
    desc: "Generates a context-aware rewrite of a single bracket using the surrounding lyrics as context — helpful when you want a fresh suggestion rather than a database term.",
  },
  {
    term: "Apply",
    desc: "Commits a single bracket edit back to the saved song without touching the rest of the lyrics. Other brackets remain open for further editing.",
  },
  {
    term: "Apply All",
    desc: "Commits every modified bracket at once, saving a single round-trip to the server.",
  },
];

export const LYRIC_COACH_TIPS: string[] = [
  "Use [Genre], [Mood], or [Instrumentation] as bracket text to get the most targeted suggestions",
  "Be specific — [dark trap] gets better suggestions than [style]",
  "Use AI Rewrite on a bracket when database chips feel too generic; the AI reads the surrounding lyrics for context",
  "Apply brackets one at a time if you want to review each edit before moving on",
];

// ─── Cover Art section ────────────────────────────────────────────────────────

export const COVER_ART_AI_EDITS: TermDef[] = [
  {
    term: "Background Swap",
    desc: "Replace the image background with an AI-generated scene described in your prompt. The subject stays in place.",
  },
  {
    term: "Upscale & Enhance",
    desc: "Increase resolution and sharpen detail across the whole image — no prompt required.",
  },
  {
    term: "Style Transfer",
    desc: "Repaint the entire image in a new artistic style (e.g. oil painting, watercolor, cyberpunk illustration) based on your prompt.",
  },
];

export const COVER_ART_GENERATE_TIPS: string[] = [
  "Use the Lyric → Prompt tool to auto-draft a visual prompt from your song's style keywords and lyrics",
  "Square (1:1) aspect ratio works best for Suno profile artwork; Story (9:16) suits social posts",
  "Combine a genre term with a specific visual mood: 'dark synthwave, neon-lit alley, rain-soaked streets'",
  "Generate several variations and compare them in My Library before picking one to attach to a Suno publish",
];

// ─── Style Discovery section ──────────────────────────────────────────────────

export const STYLE_DISCOVERY_FEATURES: TermDef[] = [
  {
    term: "Genre & Style terms",
    desc: "Top-level genre labels and sub-genre aesthetics reverse-engineered from the pasted lyrics.",
  },
  {
    term: "Mood & Texture terms",
    desc: "Emotional atmosphere and sonic feel inferred from lyrical themes, language, and imagery.",
  },
  {
    term: "Active terms (green)",
    desc: "Terms already present in the song's Style Keywords field are highlighted green. Click one to mark it for removal; click again to undo.",
  },
  {
    term: "Bookmark sidebar",
    desc: "Hover any chip and click the bookmark icon to save it for later reference without immediately adding it to the song. Bookmarks persist across sessions.",
  },
  {
    term: "Apply Removals",
    desc: "Commits all pending removals to the saved song's Style Keywords in a single update.",
  },
];

export const STYLE_DISCOVERY_TIPS: string[] = [
  "Paste lyrics from a song you admire to discover its style DNA, then add those terms to your own song",
  "Use the search bar to filter by a specific category such as Genre, Mood, or Instrumentation",
  "Bookmarked terms build a personal keyword palette you can dip into across any song",
  "Terms marked with a sparkle icon were AI-boosted — the model flagged them as especially relevant to the detected genre",
];

// ─── Song Overview section ────────────────────────────────────────────────────

export const SONG_OVERVIEW_PANELS: TermDef[] = [
  {
    term: "Narrative Arc",
    desc: "Maps each section to a narrative role: Setup, Build, Climax, Release, Reflection, or Twist. Roles are auto-detected from section type and can be manually overridden. Click Analyse Arc to let the AI assign roles based on the actual lyrics.",
  },
  {
    term: "Lyric Explainer",
    desc: "Plain-English summary of what each section means emotionally and narratively. Click Generate Explainer for an AI breakdown, then expand individual sections for line-by-line detail.",
  },
  {
    term: "Structure Gaps",
    desc: "Detects missing or over-used sections (e.g. no bridge, four consecutive verses) and suggests additions. Click any suggestion to insert an AI-drafted placeholder directly into the lyrics.",
  },
  {
    term: "Rhyme Scheme Map",
    desc: "Visual display of end-rhyme patterns across every section, with rhyming lines colour-coded for quick identification of ABAB, AABB, and other schemes.",
  },
  {
    term: "More Like This",
    desc: "Semantic search across your Song Library to find songs with similar style and lyrical themes. Results appear as song cards you can open directly or load into Studio.",
  },
];

export const SONG_OVERVIEW_TIPS: string[] = [
  "Open Song Overview from any song card in the Song Library via the card's action menu",
  "Click a role badge in the Narrative Arc panel to manually override the AI's assessment",
  "Use Structure Gaps suggestions to quickly scaffold missing sections — they insert as editable placeholders",
  "More Like This is powered by the same semantic index as the Song Library search; songs need to be indexed before they appear in results",
];

// ─── Song Lineage section ─────────────────────────────────────────────────────

export const SONG_LINEAGE_TIPS: string[] = [
  "Every saved song automatically gets a lineage entry — no setup required",
  "Click any song card to jump straight to its Branch & Snapshot Lineage View",
  "Use Song Lineage as a history browser when you want to compare snapshots across all your songs in one place",
  "Lineage data persists even if you rename or move a song in the Song Library",
];
