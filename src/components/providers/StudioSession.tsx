"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

const Mount = createContext<(src: string | null) => void>(() => {});
const ReturnUrl = createContext<string | null>(null);

// PageTransition remounts its contents on every route change. Keep the original
// iframe outside it only for the checkout round trip, without persisting files.
export function StudioSession({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const returning = useRef(false);
  const [src, setSrc] = useState<string | null>(null);
  const [origin, setOrigin] = useState<{ url: string; src: string } | null>(
    null,
  );
  const checkout =
    pathname === "/cart" ||
    pathname === "/cart/delivery" ||
    pathname === "/cart/guest";
  const visible = !!src && pathname === "/instant-quote";

  useLayoutEffect(() => {
    if (!visible || !src) {
      returning.current = true;
      return;
    }
    const studio = frame.current;
    if (!studio) return;
    if (returning.current && origin)
      studio.contentWindow?.postMessage("flux:resume", location.origin);
    returning.current = false;
    const navigate = (event: Event) => {
      const url = (event as CustomEvent<string>).detail;
      if (
        typeof url !== "string" ||
        !/^\/cart(?:\/(?:delivery|guest)\?project=[a-f0-9,-]+)?$/.test(url)
      )
        return;
      event.preventDefault();
      setOrigin({ url: location.pathname + location.search, src });
      router.push(url);
    };
    window.addEventListener("flux:checkout", navigate);
    return () => window.removeEventListener("flux:checkout", navigate);
  }, [visible, router, src, origin]);

  // Keep the src stable while the previous route unmounts and on popstate,
  // including the brief interval before the Studio page mounts again.
  const keep =
    visible || (!!origin && (checkout || pathname === "/instant-quote"));
  if (!keep && origin) setOrigin(null);
  return (
    <Mount.Provider value={setSrc}>
      <ReturnUrl.Provider value={keep && origin ? origin.url : null}>
        {children}
        {keep && (
          <iframe
            ref={frame}
            title="Flux3D Quote Studio"
            src={src ?? origin?.src}
            aria-hidden={!visible}
            inert={!visible}
            style={{ visibility: visible ? "visible" : "hidden" }}
            className="fixed inset-0 z-[99] h-dvh w-full border-0 bg-white"
          />
        )}
      </ReturnUrl.Provider>
    </Mount.Provider>
  );
}

export function StudioMount({ src }: { src: string }) {
  const mount = useContext(Mount);
  useLayoutEffect(() => {
    mount(src);
    return () => mount(null);
  }, [mount, src]);
  return null;
}

export function StudioBack({
  className,
  project,
}: {
  className: string;
  project?: string;
}) {
  const origin = useContext(ReturnUrl);
  const studio = project && origin;
  return (
    <Link href={studio || "/cart"} className={className}>
      {studio ? "← Back to Studio" : "← Back to cart"}
    </Link>
  );
}
