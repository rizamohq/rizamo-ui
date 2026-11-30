"use client";

import { LoaderCircle } from "lucide-react";
import { type ComponentProps, type ReactNode, useState, useTransition } from "react";
import { NetworkIcon } from "@/components/rizamo/network-icon";
import { Button } from "@/components/ui/button";
import { type ConnectNetwork, createConnectLink } from "@/lib/rizamo/connect";
import { networkName } from "@/lib/rizamo/networks";

// A button that asks your server for a Rizamo connect link and sends the person to it: they log in on the network,
// pick their accounts and come back to `redirectUrl`. The link is made on the server (createConnectLink), where your
// API key is; the browser only sees the link.

export type ConnectAccountsButtonProps = Omit<ComponentProps<typeof Button>, "onClick" | "onError" | "children"> & {
  network: ConnectNetwork;
  /** The profile (`prof_`) the accounts join. The server's RIZAMO_PROFILE_ID when left out. */
  profileId?: string;
  /** Where the person comes back to. This page when left out. */
  redirectUrl?: string;
  /** To log in again for an account whose login expired. */
  connectionId?: string;
  /** Opens the network in a new tab instead of this one. */
  newTab?: boolean;
  /** What a failure says. Shown under the button when left out. */
  onError?: (message: string) => void;
  children?: ReactNode;
};

export function ConnectAccountsButton({ network, profileId, redirectUrl, connectionId, newTab = false, onError, children, disabled, ...props }: ConnectAccountsButtonProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const connect = () => {
    setError(null);
    // A tab opened after the server answers would be blocked as a pop-up: open it now, and send it on once the link is here.
    const tab = newTab ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    startTransition(async () => {
      const result = await createConnectLink({ network, profileId, connectionId, redirectUrl: redirectUrl ?? window.location.href });
      if (result.ok) {
        if (tab) tab.location.href = result.url;
        else window.location.assign(result.url);
        return;
      }
      tab?.close();
      if (onError) onError(result.error.message);
      else setError(result.error.message);
    });
  };

  return (
    <span className="inline-flex flex-col items-start gap-1.5">
      <Button type="button" onClick={connect} disabled={disabled || pending} aria-busy={pending || undefined} {...props}>
        {pending ? <LoaderCircle className="animate-spin" /> : <NetworkIcon network={network} size={16} decorative />}
        {children ?? `Connect ${networkName(network)}`}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
