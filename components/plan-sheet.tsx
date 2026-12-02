"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/client";
import { DAY_TYPES, DAY_TYPE_LABELS, SESSION_LABELS, SESSION_TYPES, type DayType, type PlanDay, type SessionType } from "@/lib/types";

export function PlanSheet({
  day,
  open,
  onOpenChange,
  onSaved,
}: {
  day: PlanDay | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-3xl pb-[max(1rem,env(safe-area-inset-bottom))]">
        {day ? <Editor day={day} onSaved={onSaved} onClose={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function Editor({ day, onSaved, onClose }: { day: PlanDay; onSaved: () => void; onClose: () => void }) {
  const [sessionType, setSessionType] = useState<SessionType>(day.sessionType);
  const [title, setTitle] = useState(day.title);
  const [detail, setDetail] = useState(day.detail);
  const [km, setKm] = useState(day.km == null ? "" : String(day.km));
  const [targetHr, setTargetHr] = useState(day.targetHr ?? "");
  const [startTime, setStartTime] = useState(day.startTime);
  const [fuelling, setFuelling] = useState(day.fuelling);
  const [dayType, setDayType] = useState<DayType>(day.dayType);
  const [swapDate, setSwapDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/plan/${day.date}`, {
        method: "PATCH",
        body: JSON.stringify({
          sessionType,
          title,
          detail,
          km: km === "" ? null : Number(km),
          targetHr: targetHr || null,
          startTime,
          fuelling,
          dayType,
        }),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function swap() {
    if (!swapDate) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/plan/swap", { method: "POST", body: JSON.stringify({ a: day.date, b: swapDate }) });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not swap");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle className="font-heading text-2xl">{day.weekday}</SheetTitle>
        <SheetDescription>{day.date}</SheetDescription>
      </SheetHeader>
      <div className="grid gap-3 px-4 pb-4">
        <div className="grid gap-1.5">
          <Label>Session</Label>
          <Select
            value={sessionType}
            onValueChange={(value) => {
              const next = value as SessionType;
              setSessionType(next);
              setTitle(SESSION_LABELS[next]);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SESSION_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {SESSION_LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="title">Title</Label>
          <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="km">Kilometres</Label>
            <Input id="km" inputMode="decimal" value={km} onChange={(event) => setKm(event.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="start">Start</Label>
            <Input id="start" value={startTime} placeholder="06:00" onChange={(event) => setStartTime(event.target.value)} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="hr">Heart rate</Label>
          <Input id="hr" value={targetHr} onChange={(event) => setTargetHr(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label>Nutrition day</Label>
          <Select value={dayType} onValueChange={(value) => setDayType(value as DayType)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAY_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {DAY_TYPE_LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="detail">Session</Label>
          <Textarea id="detail" rows={8} value={detail} onChange={(event) => setDetail(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fuel">Fuelling</Label>
          <Textarea id="fuel" rows={3} value={fuelling} onChange={(event) => setFuelling(event.target.value)} />
        </div>
        <Button onClick={save} disabled={busy}>
          Save this day
        </Button>
        <div className="mt-2 grid gap-2 rounded-xl bg-muted p-3">
          <Label htmlFor="swap">Swap the session with another date</Label>
          <Input id="swap" type="date" value={swapDate} onChange={(event) => setSwapDate(event.target.value)} />
          <Button variant="secondary" onClick={swap} disabled={busy || !swapDate}>
            Swap days
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    </>
  );
}
