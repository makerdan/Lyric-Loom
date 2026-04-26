import { useState, useEffect } from "react";
import { useUser, useClerk } from "@clerk/react";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Settings, User, Bell, LogOut, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

export function SettingsPage() {
  const { user, isLoaded } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useGetSettings();
  const updateMutation = useUpdateSettings();

  const [displayName, setDisplayName] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (settings) {
      setDisplayName(settings.displayName ?? "");
      setEmailNotifications(settings.emailNotifications);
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

  const handleSave = async () => {
    updateMutation.mutate(
      {
        data: {
          displayName: displayName || null,
          emailNotifications,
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
                      setDirty(true);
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
                      setDirty(true);
                    }}
                  />
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    onClick={handleSave}
                    disabled={!dirty || updateMutation.isPending}
                    className="gap-2"
                  >
                    {updateMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Changes
                  </Button>
                  {dirty && (
                    <span className="text-xs text-amber-500">Unsaved changes</span>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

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
