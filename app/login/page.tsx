"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hint = process.env.NEXT_PUBLIC_PASSCODE_HINT;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(body.error || "Could not sign in");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-end px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <p className="text-sm text-muted-foreground">Private · one athlete</p>
      <h1 className="mt-2 font-heading text-5xl leading-none">Burj2Burj</h1>
      <p className="mt-3 max-w-xs text-sm leading-relaxed">
        Slobodan Eric. Half marathon, 24 January 2027, 06:30, City Walk to Sunset Beach.
      </p>
      <form onSubmit={submit} className="mt-10 grid gap-3">
        <Label htmlFor="passcode">Passcode</Label>
        <Input
          id="passcode"
          type="password"
          autoComplete="current-password"
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
        />
        <Button type="submit" disabled={busy || !passcode}>
          Open the plan
        </Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      </form>
    </main>
  );
}
