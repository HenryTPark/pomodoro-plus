import { useAuthStore } from "@/store/authStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import {
  defaultTemplates,
  useSettingsStore,
} from "@/store/settingsStore";
import { useTimerStore } from "@/store/timerStore";
import { useUIStore } from "@/store/uiStore";

const DEFAULT_FOCUS_SECONDS = 25 * 60;

export function resetStores() {
  useTimerStore.setState({
    isPaused: true,
    mode: "focus",
    secondsLeft: DEFAULT_FOCUS_SECONDS,
    count: 1,
    elapsedSeconds: 0,
    startedAt: null,
    pauseCount: 0,
    extensionCount: 0,
    minutesExtended: 0,
    plannedSeconds: DEFAULT_FOCUS_SECONDS,
    lastActiveAt: null,
  });

  useSettingsStore.setState({
    focusMinutes: 25,
    breakMinutes: 5,
    longBreakMinutes: 15,
    cycle: 4,
    templates: { ...defaultTemplates },
    templateLabel: "Classic",
    activeTag: null,
  });

  usePreferencesStore.setState({
    theme: "dark",
    soundEnabled: true,
  });

  useSessionHistoryStore.setState({
    sessions: [],
  });

  useUIStore.setState({
    view: "timer",
  });

  useAuthStore.setState({
    user: null,
    status: "idle",
    signInStatus: "idle",
  });
}
