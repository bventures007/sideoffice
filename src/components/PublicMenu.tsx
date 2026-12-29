"use client";

import Link from "next/link";
import { useRef } from "react";
import { Menu, X } from "lucide-react";
import { ArrivalLink } from "@/components/ArrivalLink";

/**
 * The public header's navigation on a phone: three lines that open the same links, sign-in and the call to action
 * below the header. A link closes it again, also one that only jumps within the page.
 */
export function PublicMenu({
  links,
  signIn,
  cta,
  label,
  join,
}: {
  join: string;
  links: { href: string; text: string; current?: boolean }[];
  signIn: string;
  cta: string;
  label: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  return (
    <details
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          close();
          ref.current?.querySelector("summary")?.focus();
        }
      }}
      ref={ref}
      className="pub-menu"
    >
      <summary aria-label={label}>
        <Menu size={22} className="pub-menu-open" aria-hidden />
        <X size={22} className="pub-menu-close" aria-hidden />
      </summary>
      <nav aria-label={label} className="pub-menu-panel">
        {links.map(({ href, text, current }) => (
          <Link key={href} href={href} className="ph-link" aria-current={current ? "page" : undefined} onClick={close}>
            {text}
          </Link>
        ))}
        <ArrivalLink href="/login" className="ph-link" onClick={close}>
          {signIn}
        </ArrivalLink>
        <ArrivalLink href={join} className="ph-cta" onClick={close}>
          {cta}
        </ArrivalLink>
      </nav>
    </details>
  );
}
