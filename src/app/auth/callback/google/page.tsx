"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import ServerWaking from "@/components/ServerWaking";
import { Button } from "@/components/ui/button";

export default function GoogleAuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const completeGoogleLogin = useAuthStore((state) => state.completeGoogleLogin);
  const hasStarted = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hasStarted.current) {
      return;
    }
    hasStarted.current = true;

    const oauthError = searchParams.get("error");
    if (oauthError) {
      console.error("[auth] Google OAuth callback error", oauthError);
      useAuthStore.setState({ user: null, status: "unauthenticated" });
      router.replace("/");
      return;
    }

    const code = searchParams.get("code");
    const state = searchParams.get("state");

    if (!code) {
      console.error("[auth] Google OAuth callback missing authorization code");
      useAuthStore.setState({ user: null, status: "unauthenticated" });
      router.replace("/");
      return;
    }

    void completeGoogleLogin(code, state)
      .then(() => {
        router.replace("/");
      })
      .catch(() => {
        setFailed(true);
      });
  }, [completeGoogleLogin, router, searchParams]);

  return (
    <div className="flex h-full items-center justify-center px-6 text-center text-muted-foreground">
      {failed ? (
        <div className="space-y-3">
          <p role="alert">Couldn’t complete Google sign-in.</p>
          <Button asChild>
            <Link href="/">Back to sign in</Link>
          </Button>
        </div>
      ) : (
        <ServerWaking />
      )}
    </div>
  );
}
