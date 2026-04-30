import React, { useState, useRef, useEffect, useCallback } from "react";
import { useSendHelpMessage } from "@workspace/api-client-react";
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  HelpCircle,
  MessageCircle,
  Send,
  Loader2,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type HelpTab = "guide" | "ai";
type WindowState = "normal" | "minimized" | "maximized";

export type HelpGeometry = {
  pos: { x: number; y: number };
  size: { w: number; h: number };
  windowState: WindowState;
};

type ChatMessage = { role: "user" | "assistant"; content: string };

const MIN_W = 380;
const MIN_H = 300;
const DEFAULT_SIZE = { w: 520, h: 600 };

const SECTIONS = [
  { id: "studio", label: "Studio Session" },
  { id: "mysongs", label: "Song Library" },
  { id: "knowledge", label: "Knowledge Base" },
  { id: "terms", label: "Music Terms" },
  { id: "settings", label: "Settings" },
];

function GuideContent({ activeSection }: { activeSection: string }) {
  if (activeSection === "studio") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Studio Session</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Studio is your main workspace for generating Suno-ready song packages. Describe what
            you want and the AI builds everything you need. Use the collapse button on the left edge
            of the sidebar to hide the navigation and give Studio more screen space.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">How to describe a vibe</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>
              Type a description in the text box at the bottom — e.g. &quot;upbeat summer road trip
              song with female vocals and synth pop energy&quot;
            </li>
            <li>
              Press <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Enter</kbd> to
              generate, or{" "}
              <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Shift+Enter</kbd> to
              add a new line
            </li>
            <li>The AI reads your Knowledge Base and Music Terms to craft the best output</li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Choosing a model</h4>
          <p className="text-sm text-muted-foreground">
            Use the model selector dropdown in the Studio toolbar to pick which AI model generates
            your response. Your default model is set in{" "}
            <span className="text-foreground font-medium">Settings → AI</span>. Each response in the
            chat history shows a small label indicating which model produced it.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The four output fields</h4>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Song Title</span> — A creative, fitting
              name for the song. Click the copy-title button to copy just the title.
            </li>
            <li>
              <span className="text-foreground font-medium">Style Keywords</span> — Comma-separated
              style tags you paste into Suno&apos;s Style field (e.g. &quot;indie rock, dreamy,
              reverb, female vocals&quot;). Limited to{" "}
              <span className="text-foreground font-medium">1,000 characters</span> — a warning
              appears as you approach the limit and the field truncates at the cap.
            </li>
            <li>
              <span className="text-foreground font-medium">Lyrics</span> — Full lyrics using Suno
              section tags like [Verse], [Chorus], [Bridge]. When you copy lyrics that exceed{" "}
              <span className="text-foreground font-medium">5,000 characters</span> a warning is
              shown. If generated lyrics are shorter than{" "}
              <span className="text-foreground font-medium">300 characters</span> a notice prompts
              you to regenerate.
            </li>
            <li>
              <span className="text-foreground font-medium">Style Description</span> — A 1–3
              sentence prose description of musical mood, instruments, and production — paste this
              into Suno&apos;s description box. Limited to{" "}
              <span className="text-foreground font-medium">1,000 characters</span> with the same
              truncation warning as Style Keywords.
            </li>
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The Change toggle</h4>
          <p className="text-sm text-muted-foreground mb-2">
            Each output field has a small{" "}
            <span className="text-foreground font-medium">Change</span> toggle switch in its
            toolbar. This controls whether that field is rewritten when you send your next chat
            message.
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Toggle on</span> — the AI will update
              that field with the new response. Use this for any field you want refined or
              regenerated.
            </li>
            <li>
              <span className="text-foreground font-medium">Toggle off</span> — the AI skips that
              field and leaves its current text untouched. Use this to lock in content you are happy
              with while iterating on the rest.
            </li>
          </ul>
          <p className="text-sm text-muted-foreground mt-2">
            For example: turn off{" "}
            <span className="text-foreground font-medium">Style Keywords</span> and{" "}
            <span className="text-foreground font-medium">Style Description</span>, then ask the AI
            to rewrite only the lyrics — the style fields stay exactly as they are while just the
            lyrics are replaced.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Cliché filter</h4>
          <p className="text-sm text-muted-foreground">
            After lyrics are generated, the cliché filter automatically scans for overused phrases
            and replaces them with fresher alternatives. This runs in the background — no action
            needed. You can turn the filter off in{" "}
            <span className="text-foreground font-medium">Settings → Studio</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Emoji &amp; symbol picker</h4>
          <p className="text-sm text-muted-foreground">
            Click the emoji button in any output field toolbar to open the picker and insert
            characters at the cursor. You can also enable{" "}
            <span className="text-foreground font-medium">AI emoji placement</span> in{" "}
            <span className="text-foreground font-medium">Settings → AI</span> — when on, the AI
            automatically adds expressive emoji to generated lyrics.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Terms Debug Panel</h4>
          <p className="text-sm text-muted-foreground">
            Open the Debug Panel from the Studio toolbar to see which Music Terms the AI matched for
            your prompt. Each matched term appears as a chip — click a chip to add or remove it from
            Style Keywords. Use the <span className="text-foreground font-medium">Matched</span> /{" "}
            <span className="text-foreground font-medium">Unmatched</span> filter tabs (with chip
            counts) to browse all terms the AI considered.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Clear All &amp; session history
          </h4>
          <p className="text-sm text-muted-foreground">
            The <span className="text-foreground font-medium">Clear All</span> button resets the
            current session — all prompts and responses are removed. Session history is kept
            on-screen while the page is open and used as context for follow-up requests; describe
            what to change and the AI will refine the previous result.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Editing and copying</h4>
          <ul className="space-y-1 text-sm text-muted-foreground list-disc list-inside">
            <li>Click inside any output box to edit the text directly</li>
            <li>Click the copy icon in the top-right of each box to copy its content</li>
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            The more specific your prompt, the better the result. Mention genre, mood, instruments,
            tempo, and any lyrical themes you want explored.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "mysongs") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Song Library</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Song Library is your personal library of saved song packages. Every song you save from
            Studio Session appears here, and you can also create songs manually from scratch.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Saving from Studio Session</h4>
          <p className="text-sm text-muted-foreground">
            After generating a result you like, click the{" "}
            <span className="text-foreground font-medium">Save to Song Library</span> button in the
            Studio toolbar. The song is saved with its title, style keywords, lyrics, and style
            description.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Creating a song manually</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>
              Go to <span className="text-foreground font-medium">Song Library</span> in the sidebar
            </li>
            <li>
              Click <span className="text-foreground font-medium">New Song</span>
            </li>
            <li>Fill in the title and any fields you want, then save</li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Folders</h4>
          <p className="text-sm text-muted-foreground">
            Organise your library by creating folders. Drag songs into a folder or assign a folder
            from the song&apos;s edit view. Folders appear in the left panel of Song Library and can
            be renamed or deleted at any time.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Search and filter</h4>
          <p className="text-sm text-muted-foreground">
            Use the search bar at the top of Song Library to find a song by title or keyword. Filter
            the list by folder, date, or other criteria using the filter controls — results update
            as you type.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Opening a song in Studio</h4>
          <p className="text-sm text-muted-foreground">
            Click a song&apos;s <span className="text-foreground font-medium">Open in Studio</span>{" "}
            button to load it back into Studio Session. If Studio already has unsaved content, an
            overwrite warning will appear — confirm to replace the current session with the saved
            song, or cancel to go back.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Copy title</h4>
          <p className="text-sm text-muted-foreground">
            Each song card has a copy-title button that copies just the song title to your clipboard
            — handy when entering the title directly in Suno.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "knowledge") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Knowledge Base</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Knowledge Base lets you teach the AI about your Suno workflow. Upload guides, style
            references, or any prompting tips — the AI reads these every time it generates a
            response. You must be signed in to access this page.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Uploading a document</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>
              Go to <span className="text-foreground font-medium">Knowledge Base</span> in the
              sidebar
            </li>
            <li>Click the file input under &quot;Upload Reference Material&quot;</li>
            <li>
              Select a <span className="font-mono text-xs">.txt</span> or{" "}
              <span className="font-mono text-xs">.md</span> file from your computer
            </li>
            <li>The file uploads automatically — you&apos;ll see it appear in the list below</li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Toggling active / inactive</h4>
          <p className="text-sm text-muted-foreground">
            Use the toggle switch in the Active column to turn a document on or off. Only{" "}
            <span className="text-foreground font-medium">active</span> documents are included when
            the AI generates a response. Inactive documents are shown with a strikethrough title.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Type column</h4>
          <p className="text-sm text-muted-foreground">
            The <span className="text-foreground font-medium">Type</span> column shows the format of
            each document (e.g. <span className="font-mono text-xs">text/plain</span> for{" "}
            <span className="font-mono text-xs">.txt</span> files,{" "}
            <span className="font-mono text-xs">text/markdown</span> for{" "}
            <span className="font-mono text-xs">.md</span> files). Use it to quickly identify what
            kind of content a document contains.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Built-in documents</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Built-in</span> (shield icon +
              &quot;Built-in&quot; badge) — These are provided by Lyric Loom. They can be toggled
              but not deleted. The Built-in group is collapsible — click the group header to expand
              or collapse it.
            </li>
            <li>
              <span className="text-foreground font-medium">Your documents</span> — Files you
              upload. They can be toggled or permanently deleted using the trash icon.
            </li>
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Great things to upload: Suno prompting guides you&apos;ve found, notes about a specific
            artist&apos;s style you want to replicate, or a list of your personal genre preferences.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "terms") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Music Terms Database</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A searchable library of 5,386 musical keywords, genres, and styles. The AI draws from
            this vocabulary to build precise, Suno-ready style prompts. The database is read-only —
            every term has been pre-curated and classified.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Search</h4>
          <p className="text-sm text-muted-foreground">
            Type any genre, mood, instrument, or descriptive word into the search box at the top.
            Results update live as you type — no need to press Enter. The search looks at both the
            keyword and its definition.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Term verification</h4>
          <p className="text-sm text-muted-foreground">
            Each term card has a checkmark icon you can click to mark that term as personally
            verified — useful for flagging keywords you&apos;ve tested and confirmed work well in
            Suno. Your verifications are tied to your account and visible only to you. Admins can
            also mark terms as shared-verified, which makes them appear as verified for all users.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Filter row 1 — Tier &amp; Element Type
          </h4>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Tier</span> — Classifies how broadly a
              term applies in Suno:
              <ul className="mt-1.5 space-y-1 pl-4 list-disc">
                <li>
                  <span className="text-blue-400 font-medium">T1 — Genre &amp; Style</span> —
                  Top-level genre labels (e.g. &quot;lo-fi hip hop&quot;, &quot;synthwave&quot;)
                </li>
                <li>
                  <span className="text-purple-400 font-medium">T2 — Mood &amp; Texture</span> —
                  Emotional tone and sonic feel (e.g. &quot;melancholic&quot;, &quot;gritty&quot;)
                </li>
                <li>
                  <span className="text-emerald-400 font-medium">T3 — Technical</span> — Production
                  techniques, BPM ranges, instruments (e.g. &quot;reverb&quot;, &quot;808
                  bass&quot;)
                </li>
                <li>
                  <span className="text-orange-400 font-medium">T4 — Other</span> — Miscellaneous or
                  edge-case descriptors
                </li>
              </ul>
            </li>
            <li className="pt-1">
              <span className="text-foreground font-medium">Element Type</span> — The musical
              category the term belongs to:
              <ul className="mt-1.5 space-y-1 pl-4 list-disc">
                <li>
                  <span className="text-foreground">Genre</span> — Musical genre labels
                </li>
                <li>
                  <span className="text-foreground">Mood</span> — Emotional tone descriptors
                </li>
                <li>
                  <span className="text-foreground">Style</span> — Production and sonic style
                </li>
                <li>
                  <span className="text-foreground">Instrumentation</span> — Specific instruments or
                  sounds
                </li>
                <li>
                  <span className="text-foreground">Production</span> — Studio and mixing techniques
                </li>
                <li>
                  <span className="text-foreground">Rhythm</span> — Beat patterns and tempo feel
                </li>
                <li>
                  <span className="text-foreground">Vocal Elements</span> — Voice type, technique,
                  or delivery
                </li>
                <li>
                  <span className="text-foreground">Song Structure</span> — Arrangement and
                  section-level descriptors
                </li>
                <li>
                  <span className="text-foreground">Era</span> — Decade or time-period references
                </li>
                <li>
                  <span className="text-foreground">Blended Music</span> — Cross-genre or fusion
                  styles
                </li>
                <li>
                  <span className="text-foreground">Lyrical Composition</span> — Lyric writing style
                  and themes
                </li>
              </ul>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Filter row 2 — Sub-Element, Source &amp; Verified
          </h4>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Sub-Element</span> — A more granular
              classification within the Element Type. For example, within &quot;Genre&quot; you
              might narrow to &quot;Fusion&quot; (blended genres), &quot;Sound Design&quot;
              (electronic-influenced), or &quot;Expression&quot; (performance-driven descriptors).
              The top 20 most-used sub-elements are listed.
            </li>
            <li>
              <span className="text-foreground font-medium">Source</span> — Where the term
              originated:
              <ul className="mt-1.5 space-y-1 pl-4 list-disc">
                <li>
                  <span className="text-sky-400 font-medium">Suno Verified</span> — 1,146 terms
                  confirmed to work well in Suno prompts, quality-controlled by the Suno community
                </li>
                <li>
                  <span className="text-foreground">User Contribution</span> — 4,239
                  community-submitted terms; broader coverage but less strictly tested
                </li>
              </ul>
            </li>
            <li>
              <span className="text-foreground font-medium">Verified</span> — Whether the term has
              been individually reviewed for accuracy:
              <ul className="mt-1.5 space-y-1 pl-4 list-disc">
                <li>
                  <span className="text-teal-400 font-medium">Verified</span> — 3,298 terms reviewed
                  and confirmed accurate
                </li>
                <li>
                  <span className="text-foreground">Unverified</span> — 2,088 terms not yet
                  reviewed; still usable but may need testing
                </li>
              </ul>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Reading a term card</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Keyword</span> — The style term (shown
              in purple) — copy this directly into Suno&apos;s style field
            </li>
            <li>
              <span className="text-foreground font-medium">Tier badge</span> — T1–T4 color-coded
              badge in the top-right corner
            </li>
            <li>
              <span className="text-foreground font-medium">Element Type / Sub-Element badges</span>{" "}
              — shown below the keyword
            </li>
            <li>
              <span className="text-foreground font-medium">Definition</span> — What the term means
              in a Suno context, plus usage guidance
            </li>
            <li>
              <span className="text-foreground font-medium">Checkmark</span> — Click to mark the
              term as personally verified; click again to remove your verification
            </li>
          </ul>
        </div>

        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Start with <span className="text-foreground">Source: Suno Verified</span> when you need
            reliable keywords, then widen to User Contribution for more creative or niche options.
            Combine a Tier 1 genre term with a Tier 2 mood term for the strongest Suno style
            prompts.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "settings") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Settings</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Settings page lets you customize your Lyric Loom experience across several tabs. If
            you navigate away from Settings with unsaved changes, a prompt will warn you and let you
            save or discard before leaving.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Profile</h4>
          <p className="text-sm text-muted-foreground">
            Update your <span className="text-foreground font-medium">display name</span>, upload a{" "}
            <span className="text-foreground font-medium">profile image</span>, and view the email
            address linked to your account.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Appearance</h4>
          <p className="text-sm text-muted-foreground">
            Choose your preferred <span className="text-foreground font-medium">theme</span> (light,
            dark, or system) and pick an{" "}
            <span className="text-foreground font-medium">accent color</span> used throughout the
            interface.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">AI</h4>
          <p className="text-sm text-muted-foreground">
            Set your <span className="text-foreground font-medium">default AI model</span> — this is
            the model pre-selected in Studio Session each time you start a new session. Toggle{" "}
            <span className="text-foreground font-medium">AI emoji placement</span> to have the AI
            automatically add expressive emoji to generated lyrics.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Studio</h4>
          <p className="text-sm text-muted-foreground">
            Configure Studio Session defaults: your preferred{" "}
            <span className="text-foreground font-medium">genres</span>,{" "}
            <span className="text-foreground font-medium">tones</span>, and{" "}
            <span className="text-foreground font-medium">language</span>. You can also toggle the{" "}
            <span className="text-foreground font-medium">cliché filter</span> on or off from this
            tab.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Accessibility</h4>
          <p className="text-sm text-muted-foreground">
            Adjust options that affect how you interact with the app, such as motion and contrast
            preferences.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Suno</h4>
          <p className="text-sm text-muted-foreground">
            Manage Suno-specific preferences, including any settings that tailor how the AI formats
            output for Suno&apos;s prompt fields.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Signing out</h4>
          <p className="text-sm text-muted-foreground">
            Click your name at the bottom of the sidebar, then choose{" "}
            <span className="text-foreground font-medium">Sign Out</span> from the menu that
            appears.
          </p>
        </div>
      </div>
    );
  }

  return null;
}

interface HelpWindowProps {
  onClose: () => void;
  geometry: HelpGeometry;
  onGeometryChange: (geo: HelpGeometry) => void;
}

type ResizeEdge = "right" | "bottom" | "bottom-right" | null;

export function HelpWindow({ onClose, geometry, onGeometryChange }: HelpWindowProps) {
  const [tab, setTab] = useState<HelpTab>("guide");
  const [activeSection, setActiveSection] = useState("studio");

  const [pos, setPos] = useState(geometry.pos);
  const [size, setSize] = useState(geometry.size);
  const [windowState, setWindowState] = useState<WindowState>(geometry.windowState);

  const draggingRef = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });

  const resizingRef = useRef<ResizeEdge>(null);
  const resizeStart = useRef({ x: 0, y: 0, w: 0, h: 0, px: 0, py: 0 });

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const sendHelpMutation = useSendHelpMessage();

  const scrollChatToBottom = useCallback(() => {
    if (chatScrollRef.current) {
      const viewport = chatScrollRef.current.querySelector("[data-radix-scroll-area-viewport]");
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollChatToBottom();
  }, [chatMessages, scrollChatToBottom]);

  useEffect(() => {
    onGeometryChange({ pos, size, windowState });
  }, [pos, size, windowState, onGeometryChange]);

  const clampPos = useCallback(
    (x: number, y: number, w: number, h: number) => ({
      x: Math.max(0, Math.min(window.innerWidth - w, x)),
      y: Math.max(0, Math.min(window.innerHeight - h, y)),
    }),
    [],
  );

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (windowState !== "normal") return;
    draggingRef.current = true;
    dragOffset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const newPos = clampPos(
      e.clientX - dragOffset.current.x,
      e.clientY - dragOffset.current.y,
      size.w,
      size.h,
    );
    setPos(newPos);
  };

  const handleDragEnd = () => {
    draggingRef.current = false;
  };

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>, edge: ResizeEdge) => {
    if (windowState !== "normal") return;
    e.stopPropagation();
    resizingRef.current = edge;
    resizeStart.current = {
      x: e.clientX,
      y: e.clientY,
      w: size.w,
      h: size.h,
      px: pos.x,
      py: pos.y,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const edge = resizingRef.current;
    if (!edge) return;
    const dx = e.clientX - resizeStart.current.x;
    const dy = e.clientY - resizeStart.current.y;

    let newW = resizeStart.current.w;
    let newH = resizeStart.current.h;

    if (edge === "right" || edge === "bottom-right") {
      newW = Math.max(MIN_W, resizeStart.current.w + dx);
    }
    if (edge === "bottom" || edge === "bottom-right") {
      newH = Math.max(MIN_H, resizeStart.current.h + dy);
    }

    const maxW = Math.max(MIN_W, window.innerWidth - resizeStart.current.px);
    const maxH = Math.max(MIN_H, window.innerHeight - resizeStart.current.py);
    newW = Math.min(newW, maxW);
    newH = Math.min(newH, maxH);

    setSize({ w: newW, h: newH });
  };

  const handleResizeEnd = () => {
    resizingRef.current = null;
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || sendHelpMutation.isPending) return;

    const userMsg: ChatMessage = { role: "user", content: q };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");

    const historyForApi = chatMessages.map((m) => ({ role: m.role, content: m.content }));

    sendHelpMutation.mutate(
      { data: { question: q, history: historyForApi } },
      {
        onSuccess: (res) => {
          setChatMessages((prev) => [...prev, { role: "assistant", content: res.answer }]);
        },
        onError: () => {
          setChatMessages((prev) => [
            ...prev,
            { role: "assistant", content: "Sorry, I ran into an error. Please try again." },
          ]);
        },
      },
    );
  };

  const isMinimized = windowState === "minimized";
  const isMaximized = windowState === "maximized";

  const windowStyle: React.CSSProperties = isMaximized
    ? {
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        width: "100vw",
        height: "100vh",
        borderRadius: 0,
      }
    : isMinimized
      ? {
          position: "fixed",
          left: pos.x,
          top: pos.y,
          zIndex: 9999,
          width: size.w,
          height: 48,
          overflow: "hidden",
        }
      : { position: "fixed", left: pos.x, top: pos.y, zIndex: 9999, width: size.w, height: size.h };

  return (
    <div
      style={windowStyle}
      className="bg-card border border-white/70 shadow-2xl rounded-xl flex flex-col overflow-hidden"
      onPointerMove={(e) => {
        handleDragMove(e);
        handleResizeMove(e);
      }}
      onPointerUp={() => {
        handleDragEnd();
        handleResizeEnd();
      }}
      onPointerCancel={() => {
        handleDragEnd();
        handleResizeEnd();
      }}
    >
      <div
        className={cn(
          "h-12 flex items-center px-4 gap-2 border-b border-border bg-card/95 shrink-0",
          windowState === "normal" && "cursor-grab active:cursor-grabbing select-none",
        )}
        onPointerDown={handleDragStart}
      >
        <HelpCircle className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-semibold flex-1">Lyric Loom Help</span>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setWindowState((s) => (s === "minimized" ? "normal" : "minimized"))}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            title={isMinimized ? "Restore" : "Minimize"}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setWindowState((s) => (s === "maximized" ? "normal" : "maximized"))}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            title={isMaximized ? "Restore" : "Maximize"}
          >
            {isMaximized ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          <div className="flex border-b border-border shrink-0">
            <button
              onClick={() => setTab("guide")}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                tab === "guide"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <HelpCircle className="w-4 h-4" />
              Help Guide
            </button>
            <button
              onClick={() => setTab("ai")}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                tab === "ai"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <MessageCircle className="w-4 h-4" />
              Ask AI
            </button>
          </div>

          {tab === "guide" && (
            <div className="flex flex-1 min-h-0">
              <nav className="w-44 border-r border-border py-3 shrink-0 flex flex-col gap-0.5 px-2">
                {SECTIONS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setActiveSection(s.id)}
                    className={cn(
                      "flex items-center justify-between w-full px-3 py-2 rounded-md text-sm transition-colors text-left",
                      activeSection === s.id
                        ? "bg-primary/10 text-primary font-medium"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {s.label}
                    {activeSection === s.id && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </nav>

              <ScrollArea className="flex-1">
                <div className="p-5">
                  <GuideContent activeSection={activeSection} />
                </div>
              </ScrollArea>
            </div>
          )}

          {tab === "ai" && (
            <div className="flex flex-col flex-1 min-h-0">
              <ScrollArea ref={chatScrollRef} className="flex-1 px-4 py-3">
                <div className="space-y-4 pb-2">
                  {chatMessages.length === 0 && (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground">
                        Ask me anything about Lyric Loom or Suno music concepts.
                      </p>
                      <button
                        onClick={() => setChatInput("How do I save a song to Song Library?")}
                        className="text-xs text-left w-full px-3 py-2 rounded-lg border border-border bg-muted/30 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      >
                        How do I save a song to Song Library?
                      </button>
                      <button
                        onClick={() => setChatInput("How do I change the AI model in Studio?")}
                        className="text-xs text-left w-full px-3 py-2 rounded-lg border border-border bg-muted/30 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      >
                        How do I change the AI model in Studio?
                      </button>
                      <button
                        onClick={() => setChatInput("How do I upload a Knowledge Base document?")}
                        className="text-xs text-left w-full px-3 py-2 rounded-lg border border-border bg-muted/30 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      >
                        How do I upload a Knowledge Base document?
                      </button>
                    </div>
                  )}

                  {chatMessages.map((msg, i) => (
                    <div
                      key={i}
                      className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground rounded-tr-sm"
                            : "bg-muted text-foreground rounded-tl-sm",
                        )}
                      >
                        {msg.content}
                      </div>
                    </div>
                  ))}

                  {sendHelpMutation.isPending && (
                    <div className="flex justify-start">
                      <div className="bg-muted rounded-2xl rounded-tl-sm px-4 py-2.5 flex items-center gap-2 text-muted-foreground text-sm">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        Thinking...
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>

              <div className="border-t border-border p-3 shrink-0">
                <form onSubmit={handleChatSubmit} className="flex gap-2">
                  <Textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a question..."
                    className="min-h-[40px] max-h-[120px] flex-1 resize-none text-sm py-2 bg-background border-border"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleChatSubmit(e);
                      }
                    }}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!chatInput.trim() || sendHelpMutation.isPending}
                    className="h-10 w-10 shrink-0 self-end"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </form>
              </div>
            </div>
          )}

          {windowState === "normal" && (
            <>
              <div
                className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize hover:bg-primary/20 transition-colors"
                onPointerDown={(e) => handleResizeStart(e, "right")}
              />
              <div
                className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-primary/20 transition-colors"
                onPointerDown={(e) => handleResizeStart(e, "bottom")}
              />
              <div
                className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
                onPointerDown={(e) => handleResizeStart(e, "bottom-right")}
                style={{ background: "transparent" }}
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  className="absolute bottom-1 right-1 text-muted-foreground/40"
                >
                  <path d="M0 10 L10 0 M5 10 L10 5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function defaultHelpGeometry(): HelpGeometry {
  return {
    pos: { x: 20, y: Math.max(0, window.innerHeight - DEFAULT_SIZE.h - 20) },
    size: DEFAULT_SIZE,
    windowState: "normal",
  };
}
