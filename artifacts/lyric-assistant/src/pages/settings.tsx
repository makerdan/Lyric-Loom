import { useState, useEffect } from "react";
import { useUser, useClerk } from "@clerk/react";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
} from "@workspace/api-client-react";
import type {
  UserSettingsFontSize,
  UserSettingsTheme,
  UserSettingsColorAccent,
  UserSettingsDefaultTone,
  UserSettingsDefaultGenre,
  UserSettingsResponseLength,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Settings,
  User,
  Bell,
  LogOut,
  ExternalLink,
  Loader2,
  Paintbrush,
  BrainCircuit,
  Sliders,
  Accessibility,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 max-w-lg">
      <div className="space-y-0.5 flex-1">
        <Label className="text-sm font-medium">{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { user, isLoaded } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useGetSettings();
  const updateMutation = useUpdateSettings();

  const [displayName, setDisplayName] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(true);

  // Appearance
  const [fontSize, setFontSize] = useState<UserSettingsFontSize>("medium");
  const [theme, setTheme] = useState<UserSettingsTheme>("system");
  const [colorAccent, setColorAccent] = useState<UserSettingsColorAccent>("blue");
  const [compactMode, setCompactMode] = useState(false);

  // AI & Writing
  const [defaultTone, setDefaultTone] = useState<UserSettingsDefaultTone>("neutral");
  const [defaultGenre, setDefaultGenre] = useState<UserSettingsDefaultGenre>("hip-hop");
  const [responseLength, setResponseLength] = useState<UserSettingsResponseLength>("medium");
  const [language, setLanguage] = useState("English");

  // Studio Session Behavior
  const [autoSave, setAutoSave] = useState(false);
  const [showWordCount, setShowWordCount] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(false);
  const [spellcheck, setSpellcheck] = useState(true);

  // Accessibility
  const [reduceMotion, setReduceMotion] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [dyslexiaFont, setDyslexiaFont] = useState(false);

  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (settings) {
      setDisplayName(settings.displayName ?? "");
      setEmailNotifications(settings.emailNotifications);
      setFontSize(settings.fontSize);
      setTheme(settings.theme);
      setColorAccent(settings.colorAccent);
      setCompactMode(settings.compactMode);
      setDefaultTone(settings.defaultTone);
      setDefaultGenre(settings.defaultGenre);
      setResponseLength(settings.responseLength);
      setLanguage(settings.language);
      setAutoSave(settings.autoSave);
      setShowWordCount(settings.showWordCount);
      setLineNumbers(settings.lineNumbers);
      setSpellcheck(settings.spellcheck);
      setReduceMotion(settings.reduceMotion);
      setHighContrast(settings.highContrast);
      setDyslexiaFont(settings.dyslexiaFont);
    }
  }, [settings]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const markDirty = () => setDirty(true);

  const handleSave = async () => {
    updateMutation.mutate(
      {
        data: {
          displayName: displayName || null,
          emailNotifications,
          fontSize,
          theme,
          colorAccent,
          compactMode,
          defaultTone,
          defaultGenre,
          responseLength,
          language,
          autoSave,
          showWordCount,
          lineNumbers,
          spellcheck,
          reduceMotion,
          highContrast,
          dyslexiaFont,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Settings saved" });
          setDirty(false);
          queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        },
        onError: (err) => {
          toast({
            title: "Failed to save settings",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleSignOut = () => {
    signOut({ redirectUrl: "/" });
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div className="max-w-2xl mx-auto w-full space-y-8">
        <div className="flex items-center gap-3">
          <Settings className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        </div>

        {/* Profile Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              <CardTitle>Profile</CardTitle>
            </div>
            <CardDescription>Your account information from Clerk.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isLoaded ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <div className="flex items-center gap-4">
                  {user?.imageUrl && (
                    <img
                      src={user.imageUrl}
                      alt={user.fullName ?? "Avatar"}
                      className="w-14 h-14 rounded-full border-2 border-border"
                    />
                  )}
                  <div>
                    <p className="font-semibold text-base">{user?.fullName || "—"}</p>
                    <p className="text-sm text-muted-foreground">
                      {user?.primaryEmailAddress?.emailAddress ?? "No email"}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => openUserProfile()}
                >
                  <ExternalLink className="w-4 h-4" />
                  Manage Account
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        {/* Preferences Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <CardTitle>Preferences</CardTitle>
            <CardDescription>Customize how Lyric Loom works for you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="display-name">Display Name</Label>
                  <Input
                    id="display-name"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      markDirty();
                    }}
                    placeholder="How should we call you?"
                    className="bg-background max-w-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    Shown in the sidebar. Separate from your Clerk profile name.
                  </p>
                </div>

                <div className="flex items-center justify-between max-w-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-muted-foreground" />
                      <Label htmlFor="email-notifications">Email Notifications</Label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Receive updates and tips via email.
                    </p>
                  </div>
                  <Switch
                    id="email-notifications"
                    checked={emailNotifications}
                    onCheckedChange={(val) => {
                      setEmailNotifications(val);
                      markDirty();
                    }}
                  />
                </div>

                <SaveBar dirty={dirty} isPending={updateMutation.isPending} onSave={handleSave} />
              </>
            )}
          </CardContent>
        </Card>

        {/* Appearance Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Paintbrush className="w-4 h-4 text-primary" />
              <CardTitle>Appearance</CardTitle>
            </div>
            <CardDescription>Control how the app looks and feels.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow label="Font Size" description="Base text size across the app.">
                  <Select
                    value={fontSize}
                    onValueChange={(v) => {
                      setFontSize(v as UserSettingsFontSize);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="small">Small</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="large">Large</SelectItem>
                      <SelectItem value="x-large">Extra Large</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow label="Theme" description="Light, dark, or match your system.">
                  <Select
                    value={theme}
                    onValueChange={(v) => {
                      setTheme(v as UserSettingsTheme);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                      <SelectItem value="system">System</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow label="Color Accent" description="Primary accent color used throughout.">
                  <Select
                    value={colorAccent}
                    onValueChange={(v) => {
                      setColorAccent(v as UserSettingsColorAccent);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="blue">Blue</SelectItem>
                      <SelectItem value="purple">Purple</SelectItem>
                      <SelectItem value="green">Green</SelectItem>
                      <SelectItem value="rose">Rose</SelectItem>
                      <SelectItem value="orange">Orange</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow
                  label="Compact Mode"
                  description="Tighter spacing to fit more on screen."
                >
                  <Switch
                    checked={compactMode}
                    onCheckedChange={(v) => {
                      setCompactMode(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SaveBar dirty={dirty} isPending={updateMutation.isPending} onSave={handleSave} />
              </>
            )}
          </CardContent>
        </Card>

        {/* AI & Writing Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-primary" />
              <CardTitle>AI &amp; Writing</CardTitle>
            </div>
            <CardDescription>
              Default AI behavior applied to new Studio Sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow
                  label="Default Tone"
                  description="The lyrical voice the AI defaults to."
                >
                  <Select
                    value={defaultTone}
                    onValueChange={(v) => {
                      setDefaultTone(v as UserSettingsDefaultTone);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="poetic">Poetic</SelectItem>
                      <SelectItem value="playful">Playful</SelectItem>
                      <SelectItem value="serious">Serious</SelectItem>
                      <SelectItem value="neutral">Neutral</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow label="Default Genre" description="Genre context for AI suggestions.">
                  <Select
                    value={defaultGenre}
                    onValueChange={(v) => {
                      setDefaultGenre(v as UserSettingsDefaultGenre);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hip-hop">Hip-hop</SelectItem>
                      <SelectItem value="pop">Pop</SelectItem>
                      <SelectItem value="r&b">R&amp;B</SelectItem>
                      <SelectItem value="country">Country</SelectItem>
                      <SelectItem value="rock">Rock</SelectItem>
                      <SelectItem value="jazz">Jazz</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow
                  label="Response Length"
                  description="How much content the AI generates."
                >
                  <Select
                    value={responseLength}
                    onValueChange={(v) => {
                      setResponseLength(v as UserSettingsResponseLength);
                      markDirty();
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="short">Short</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="detailed">Detailed</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <div className="space-y-2 max-w-lg">
                  <Label htmlFor="language">Language / Dialect</Label>
                  <Input
                    id="language"
                    value={language}
                    onChange={(e) => {
                      setLanguage(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. English, Spanish, AAVE…"
                    className="bg-background max-w-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    The language or dialect the AI should write in.
                  </p>
                </div>

                <SaveBar dirty={dirty} isPending={updateMutation.isPending} onSave={handleSave} />
              </>
            )}
          </CardContent>
        </Card>

        {/* Studio Session Behavior Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              <CardTitle>Studio Session Behavior</CardTitle>
            </div>
            <CardDescription>Configure how the editor behaves during sessions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow
                  label="Auto-save Sessions"
                  description="Automatically save your work every 30 seconds."
                >
                  <Switch
                    checked={autoSave}
                    onCheckedChange={(v) => {
                      setAutoSave(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Show Word Count"
                  description="Display live word and syllable count below the editor."
                >
                  <Switch
                    checked={showWordCount}
                    onCheckedChange={(v) => {
                      setShowWordCount(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Line Numbering"
                  description="Show line numbers in the lyrics editor."
                >
                  <Switch
                    checked={lineNumbers}
                    onCheckedChange={(v) => {
                      setLineNumbers(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Spellcheck"
                  description="Enable browser spellcheck on the lyrics editor."
                >
                  <Switch
                    checked={spellcheck}
                    onCheckedChange={(v) => {
                      setSpellcheck(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SaveBar dirty={dirty} isPending={updateMutation.isPending} onSave={handleSave} />
              </>
            )}
          </CardContent>
        </Card>

        {/* Accessibility Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Accessibility className="w-4 h-4 text-primary" />
              <CardTitle>Accessibility</CardTitle>
            </div>
            <CardDescription>
              Options to improve readability and reduce visual strain.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow
                  label="Reduce Motion"
                  description="Disable animations and transitions."
                >
                  <Switch
                    checked={reduceMotion}
                    onCheckedChange={(v) => {
                      setReduceMotion(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="High Contrast"
                  description="Increase color contrast for better legibility."
                >
                  <Switch
                    checked={highContrast}
                    onCheckedChange={(v) => {
                      setHighContrast(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Dyslexia-Friendly Font"
                  description="Switch the app font to OpenDyslexic."
                >
                  <Switch
                    checked={dyslexiaFont}
                    onCheckedChange={(v) => {
                      setDyslexiaFont(v);
                      markDirty();
                    }}
                  />
                </SettingRow>

                <SaveBar dirty={dirty} isPending={updateMutation.isPending} onSave={handleSave} />
              </>
            )}
          </CardContent>
        </Card>

        {/* Account Card */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Sign out of your Lyric Loom session.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="gap-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={handleSignOut}
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SaveBar({
  dirty,
  isPending,
  onSave,
}: {
  dirty: boolean;
  isPending: boolean;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center gap-3 pt-1">
      <Button onClick={onSave} disabled={!dirty || isPending} className="gap-2">
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
        Save Changes
      </Button>
      {dirty && <span className="text-xs text-amber-500">Unsaved changes</span>}
    </div>
  );
}
