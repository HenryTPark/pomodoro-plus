"use client";

import React from "react";
import { History, Settings, Timer } from "lucide-react";
import { useUIStore } from "@/store";
import { Button } from "@/components/ui/button";
import AuthControls from "@/components/AuthControls";
import { TomatoIcon } from "@/components/TomatoIcon";

const navButtonClass = "h-11 px-4 cursor-pointer";

export default function NavBar() {
  const { view, setView } = useUIStore();

  return (
    <nav className="relative z-10 border-b border-border bg-card/95 dark:shadow-xl dark:shadow-slate-950/20 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-3 sm:px-8 lg:px-10">
        <div className="flex h-[var(--nav-height)] items-center justify-between">
          <div className="shrink-0">
            <Button
              variant="ghost"
              onClick={() => setView("timer")}
              aria-label="Pomodoro+"
              title="Pomodoro+"
              className="h-auto cursor-pointer px-2 py-1 sm:px-3"
            >
              <TomatoIcon className="size-8 sm:hidden" />
              <span className="hidden text-xl font-semibold tracking-tight sm:inline sm:text-[clamp(2rem,4vw,3rem)]">
                Pomodoro+
              </span>
            </Button>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant={view === "timer" ? "default" : "secondary"}
              size="xl"
              onClick={() => setView("timer")}
              title="Timer"
              aria-label="Timer"
              aria-current={view === "timer" ? "page" : undefined}
              className={navButtonClass}
            >
              <div className="flex justify-around items-center">
                <Timer className="size-7" />
              </div>
            </Button>

            <Button
              variant={view === "history" ? "default" : "secondary"}
              size="xl"
              onClick={() => setView("history")}
              title="History"
              aria-label="History"
              aria-current={view === "history" ? "page" : undefined}
              className={navButtonClass}
            >
              <div className="flex justify-around items-center">
                <History className="size-7" />
              </div>
            </Button>

            <Button
              variant={view === "settings" ? "default" : "secondary"}
              size="xl"
              onClick={() => setView("settings")}
              title="Settings"
              aria-label="Settings"
              aria-current={view === "settings" ? "page" : undefined}
              className={navButtonClass}
            >
              <div className="flex justify-around items-center">
                <Settings className="size-7" />
              </div>
            </Button>

            <AuthControls compact />
          </div>
        </div>
      </div>
    </nav>
  );
}
