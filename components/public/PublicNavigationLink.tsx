"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

function ContentPending() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden aria-hidden="true" data-il-content-pending="" /> : null;
}

// Opt in only for meaningful public page navigation. Newly converted anchors
// disable prefetch; existing Next links can retain their previous policy.
type Props = ComponentProps<typeof Link>;
export default function PublicNavigationLink({ children, prefetch, ...props }: Props) {
  return (
    <Link {...props} prefetch={prefetch}>
      {children}
      <ContentPending />
    </Link>
  );
}
