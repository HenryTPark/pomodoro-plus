"use client";

import React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useSessionHistoryStore,
  useSettingsStore,
  useTimerStore,
} from "@/store";

interface TemplateLabelsProps {
  compact?: boolean;
}

export default function TemplateLabels({ compact = false }: TemplateLabelsProps) {
  const {
    templates,
    templateLabel,
    changeTemplate,
    setTemplateLabel,
  } = useSettingsStore();
  const resetTimer = useTimerStore((state) => state.resetTimer);
  const logSession = useSessionHistoryStore((state) => state.logSession);

  const handleChange = (templateName: string) => {
    const templateObject = templates[templateName];
    const timer = useTimerStore.getState();
    const settings = useSettingsStore.getState();

    if (timer.elapsedSeconds > 0 || timer.extensionCount > 0) {
      const endedAt = Date.now();
      const pausedSeconds =
        timer.startedAt === null
          ? 0
          : Math.max(
              0,
              Math.round((endedAt - timer.startedAt) / 1000) - timer.elapsedSeconds,
            );

      logSession({
        mode: timer.mode,
        templateLabel: settings.templateLabel,
        tag: settings.activeTag,
        sessionCount: timer.count,
        outcome: "stopped",
        durationSeconds: timer.elapsedSeconds,
        plannedSeconds: timer.plannedSeconds,
        extensionCount: timer.extensionCount,
        minutesExtended: timer.minutesExtended,
        pauseCount: timer.pauseCount,
        pausedSeconds,
        startedAt: timer.startedAt,
        templateSnapshot: {
          focusMinutes: settings.focusMinutes,
          breakMinutes: settings.breakMinutes,
          longBreakMinutes: settings.longBreakMinutes,
          cycle: settings.cycle,
        },
      });
    }

    changeTemplate(templateObject);
    setTemplateLabel(templateName);
    resetTimer(templateObject.focus * 60, "focus");
  };

  return (
    <div className={`w-full max-w-full ${compact ? "pt-[clamp(0.5rem,1.2vh,0.875rem)]" : "py-2"}`}>
      <Select
        className="w-full"
        value={templateLabel}
        onValueChange={handleChange}
      >
        <SelectTrigger
          className={`w-full cursor-pointer ${compact ? "text-[clamp(0.9rem,1.8vh,1.1rem)]" : "p-4 text-xl"}`}
          size={compact ? "default" : "lg"}
          aria-label="Template"
        >
          <SelectValue placeholder="Select a template" />
        </SelectTrigger>

        <SelectContent className="w-full p-3">
          {Object.keys(templates).map((templateName) => (
            <SelectItem
              className="text-lg"
              key={templateName}
              value={templateName}
            >
              {templateName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
