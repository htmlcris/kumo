"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function Brand() {
  return (
    <span className="brand">
      <Image loading="eager" src="/spider.svg" alt="" width={48} height={48} />
      <Image loading="eager" src="/kumo.svg" alt="KUMO" width={88} height={22} />
    </span>
  );
}

export function Entrance() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (location.hash || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDone(true);
      return;
    }
    const skip = () => setDone(true);
    document.addEventListener("keydown", skip, { once: true });
    return () => document.removeEventListener("keydown", skip);
  }, []);

  if (done) return null;
  return (
    <div className="entrance" aria-hidden="true" onClick={() => setDone(true)}
      onAnimationEnd={event => { if (event.animationName === "dismiss") setDone(true); }}>
      <div className="hanging"><Brand /></div>
    </div>
  );
}

