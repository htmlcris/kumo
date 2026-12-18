"use client";

import dynamic from "next/dynamic";
import { forwardRef, memo, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

const LiquidMetalShader = dynamic(
  () => import("@paper-design/shaders-react").then(module => module.LiquidMetal),
  { ssr: false }
);

interface LiquidMetalProps {
  colorBack?: string;
  colorTint?: string;
  speed?: number;
  repetition?: number;
  distortion?: number;
  scale?: number;
}

// El borde estático mantiene el botón disponible sin WebGL o con movimiento reducido.
export const LiquidMetal = memo(function LiquidMetal({
  colorBack = "#9182ae", colorTint = "#e2cbff", speed = 0.4,
  repetition = 4, distortion = 0.15, scale = 1,
}: LiquidMetalProps) {
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (motion.matches) return setAnimated(false);
      const gl = document.createElement("canvas").getContext("webgl2");
      setAnimated(Boolean(gl));
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
    update();
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, []);

  return (
    <span className="metal-border" aria-hidden="true">
      {animated && (
        <LiquidMetalShader
          colorBack={colorBack} colorTint={colorTint} speed={speed}
          repetition={repetition} distortion={distortion} softness={0}
          shiftRed={0.3} shiftBlue={-0.3} angle={45} shape="none"
          scale={scale} fit="cover" style={{ width: "100%", height: "100%" }}
        />
      )}
    </span>
  );
});

interface LiquidMetalButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode;
  borderWidth?: number;
  metalConfig?: LiquidMetalProps;
  size?: "sm" | "md" | "lg";
}

export const LiquidMetalButton = forwardRef<HTMLButtonElement, LiquidMetalButtonProps>(
  function LiquidMetalButton({ children, icon, borderWidth = 4, size = "md", className = "", metalConfig, ...props }, ref) {
    return (
      <button ref={ref} type="button" className={`metal-button metal-${size} ${className}`} {...props}>
        <span className="metal-shell" style={{ padding: borderWidth }}>
          <LiquidMetal {...metalConfig} />
          <span className="metal-body">
            {icon && <span className="metal-icon">{icon}</span>}
            {children}
          </span>
        </span>
      </button>
    );
  }
);
