"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type DiscordBotStatusResponse = {
  connected: boolean;
  configured: boolean;
  reloading: boolean;
  message: string;
};

export default function DiscordBotWarningModal() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("Discord bot is not connected.");

  useEffect(() => {
    if (!open) {
      return;
    }

    const audio = new Audio("/gta-v-death-sound-effect-102.mp3");
    audio.volume = 1;

    const playPromise = audio.play();
    if (playPromise) {
      playPromise.catch(() => {
        console.warn("Unable to autoplay warning sound.");
      });
    }
  }, [open]);

  useEffect(() => {
    let active = true;

    const checkStatus = async () => {
      try {
        const response = await fetch("/api/discord/status", {
          method: "GET",
          cache: "no-store",
        });
        const result = (await response.json()) as DiscordBotStatusResponse;

        if (!active) {
          return;
        }

        if (result.connected) {
          setOpen(false);
          return;
        }

        if (!result.configured || result.reloading) {
          setOpen(false);
          return;
        }

        if (!result.connected) {
          setMessage(result.message || "Discord bot is not connected.");
          setOpen(true);
        }
      } catch {
        if (!active) {
          return;
        }

        setMessage("Unable to verify Discord bot status.");
        setOpen(true);
      }
    };

    void checkStatus();
    const interval = window.setInterval(() => {
      void checkStatus();
    }, 10000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-600">Important notice</p>
          <DialogTitle className="text-2xl">Discord Bot Connection Lost</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>
        <p className="text-sm font-medium text-foreground">Please contact your administrator.</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
