"use client";

import { useEffect, useState } from "react";

export type WibClockSnapshot = {
  wibTime: Date;
  hours: number;
  minutes: number;
  seconds: number;
};

type UseWibClockOptions = {
  enableShiftStartSound?: boolean;
  resolveShiftText?: (snapshot: WibClockSnapshot) => string | null;
};

export function getDefaultShiftCountdownText({
  wibTime,
  hours,
}: WibClockSnapshot): string {
  let shift = "";
  let endHours = 0;

  if (hours >= 6 && hours < 14) {
    shift = "P1";
    endHours = 14;
  } else if (hours >= 8 && hours < 16) {
    shift = "P";
    endHours = 16;
  } else if (hours >= 14 && hours < 22) {
    shift = "S";
    endHours = 22;
  } else {
    shift = "M";
    endHours = 6;
  }

  const endTime = new Date(wibTime);
  if (endHours <= hours) {
    endTime.setDate(endTime.getDate() + 1);
  }
  endTime.setHours(endHours, 0, 0, 0);

  const diffMs = endTime.getTime() - wibTime.getTime();
  const diffHours = Math.floor(diffMs / 3600000);
  const diffMinutes = Math.floor((diffMs % 3600000) / 60000);

  return `Shift ${shift} • End in ${diffHours}h ${diffMinutes}m`;
}

export function useWibClock(options: UseWibClockOptions = {}) {
  const { enableShiftStartSound = true, resolveShiftText } = options;
  const [currentTime, setCurrentTime] = useState<string>("");
  const [shiftText, setShiftText] = useState<string | null>(null);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const wibTime = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
      const hours = wibTime.getHours();
      const minutes = wibTime.getMinutes();
      const seconds = wibTime.getSeconds();

      const hoursStr = String(hours).padStart(2, "0");
      const minutesStr = String(minutes).padStart(2, "0");
      const secondsStr = String(seconds).padStart(2, "0");
      setCurrentTime(`${hoursStr}:${minutesStr}:${secondsStr}`);

      if (resolveShiftText) {
        setShiftText(resolveShiftText({ wibTime, hours, minutes, seconds }));
      }

      if (!enableShiftStartSound) {
        return;
      }

      const today = wibTime.toDateString();
      const soundEnabled = localStorage.getItem("soundEnabled");
      const shiftStartSoundEnabled = localStorage.getItem("shiftStartSoundEnabled");

      if (soundEnabled !== "false" && shiftStartSoundEnabled !== "false" && minutes === 0 && seconds === 0) {
        let soundFile = "";
        let storageKey = "";

        if (hours === 6) {
          soundFile = "/p1.mp3";
          storageKey = "p1SoundLastPlayed";
        } else if (hours === 8) {
          soundFile = "/p.mp3";
          storageKey = "pSoundLastPlayed";
        } else if (hours === 14) {
          soundFile = "/s.mp3";
          storageKey = "sSoundLastPlayed";
        } else if (hours === 22) {
          soundFile = "/m.mp3";
          storageKey = "mSoundLastPlayed";
        }

        if (soundFile && storageKey) {
          const lastPlayed = localStorage.getItem(storageKey);
          if (lastPlayed !== today) {
            const volume = parseInt(localStorage.getItem("soundVolume") ?? "50", 10);
            const audio = new Audio(soundFile);
            audio.volume = volume / 100;
            audio.play().catch(() => console.log(`Failed to play ${soundFile}`));
            localStorage.setItem(storageKey, today);
          }
        }
      }
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, [enableShiftStartSound, resolveShiftText]);

  return { currentTime, shiftText };
}
