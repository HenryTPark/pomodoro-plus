import { LoaderCircle } from "lucide-react";

export default function ServerWaking() {
  return (
    <div role="status" className="flex items-center gap-2">
      <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />
      <span>Waking up the server…</span>
    </div>
  );
}
