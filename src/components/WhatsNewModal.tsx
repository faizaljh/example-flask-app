"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type WhatsNewModalProps = {
  version: string;
  title?: string;
  releaseDate?: string;
  changes: string[];
};

const STORAGE_KEY = "dashboard:whats-new-hidden-version";

export default function WhatsNewModal({
  version,
  title = "What’s New",
  releaseDate,
  changes,
}: WhatsNewModalProps) {
  const [hiddenVersion, setHiddenVersion] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null;
    }
    return localStorage.getItem(STORAGE_KEY);
  });
  const [dismissed, setDismissed] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const open = !dismissed && hiddenVersion !== version;

  const closeModal = () => {
    if (dontShowAgain) {
      localStorage.setItem(STORAGE_KEY, version);
      setHiddenVersion(version);
    }
    setDismissed(true);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && closeModal()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Version {version}</p>
          <DialogTitle className="text-2xl">{title}</DialogTitle>
          <DialogDescription>
            {releaseDate ? `Released ${releaseDate}` : "Latest improvements in Ticket Ops."}
          </DialogDescription>
        </DialogHeader>

        <ul className="mt-5 space-y-2 text-sm text-zinc-700">
          {changes.map((item, index) => (
            <li key={`${item}-${index}`} className="rounded-lg bg-zinc-50 px-3 py-2">
              • {item}
            </li>
          ))}
        </ul>

        <label className="mt-6 flex items-center gap-2 text-sm text-zinc-600">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(event) => setDontShowAgain(event.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-400"
          />
          Don&apos;t show again
        </label>
        <DialogFooter>
          <Button onClick={closeModal}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
