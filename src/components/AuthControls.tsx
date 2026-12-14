"use client";

import React from "react";
import { LogIn, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import ServerWaking from "@/components/ServerWaking";
import { getAuthDisplayName, useAuthStore } from "@/store/authStore";

interface AuthControlsProps {
  compact?: boolean;
}

const compactButtonClass = "h-11 px-4";

const signInErrors = {
  unreachable: "The server can’t be reached.",
  timeout: "The server took too long to wake up.",
  failed: "Couldn’t start Google sign-in.",
};

export default function AuthControls({ compact = false }: AuthControlsProps) {
  const { user, status, signInStatus, loginWithGoogle, logout } = useAuthStore();

  const isLoading = status === "idle" || status === "loading";
  const displayName = getAuthDisplayName(user);

  if (compact) {
    if (isLoading) {
      return (
        <Button
          variant="secondary"
          size="xl"
          disabled
          className={`${compactButtonClass} cursor-default`}
        >
          <span className="text-sm">…</span>
        </Button>
      );
    }

    if (user) {
      return (
        <Button
          variant="secondary"
          size="xl"
          onClick={() => void logout()}
          title={`Sign out (${displayName})`}
          className={`${compactButtonClass} cursor-pointer`}
        >
          <LogOut className="size-7" />
        </Button>
      );
    }

    return (
      <div className="relative">
        <Button
          variant="secondary"
          size="xl"
          onClick={() => void loginWithGoogle()}
          title="Sign in with Google"
          aria-label="Sign in with Google"
          disabled={signInStatus === "waking"}
          className={`${compactButtonClass} cursor-pointer`}
        >
          <LogIn className="size-7" />
        </Button>
        {signInStatus !== "idle" && (
          <div className="absolute right-0 top-full z-20 mt-2 w-64 space-y-2 rounded-md border bg-card p-3 text-sm text-card-foreground shadow-md">
            {signInStatus === "waking" ? (
              <ServerWaking />
            ) : (
              <>
                <p role="alert">{signInErrors[signInStatus]}</p>
                <Button size="sm" onClick={() => void loginWithGoogle()}>
                  Retry
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {user ? (
        <div className="space-y-2">
          <p className="truncate text-[clamp(0.85rem,1.8vh,1.05rem)] text-muted-foreground">
            Signed in as{" "}
            <span className="font-medium text-foreground">{displayName}</span>
          </p>
          <Button
            variant="outline"
            size="sm"
            className="w-full cursor-pointer sm:w-auto"
            onClick={() => void logout()}
            disabled={isLoading}
          >
            <LogOut className="size-4" />
            Sign out
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[clamp(0.85rem,1.8vh,1.05rem)] text-muted-foreground">
            Sign in to sync templates, preferences, and history across devices.
          </p>
          <Button
            variant="default"
            size="sm"
            className="w-full cursor-pointer sm:w-auto"
            onClick={() => void loginWithGoogle()}
            disabled={isLoading || signInStatus === "waking"}
          >
            <LogIn className="size-4" />
            Sign in with Google
          </Button>
        </div>
      )}
    </div>
  );
}
