interface MeshBackgroundProps {
  className?: string;
}

/**
 * Drifting soft mesh gradient with a radial edge fade into #05050A.
 * Uses /woicely-mesh-gradient.png as static fallback under the live blobs.
 */
export function MeshBackground({ className = "" }: MeshBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
      style={{
        maskImage:
          "radial-gradient(closest-side, rgba(0,0,0,1) 42%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 100%)",
        WebkitMaskImage:
          "radial-gradient(closest-side, rgba(0,0,0,1) 42%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 100%)",
      }}
    >
      {/* Static fallback mesh texture */}
      <img
        src="/woicely-mesh-gradient.png"
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-55"
      />

      {/* Live drifting blurred blobs (transform-only animation, static blur radius) */}
      <div
        className="mesh-blob-1 absolute -top-[10%] left-[4%] h-[62%] w-[62%] rounded-full opacity-75"
        style={{
          background:
            "radial-gradient(circle, rgba(98,48,224,0.88) 0%, rgba(98,48,224,0) 70%)",
          filter: "blur(52px)",
        }}
      />
      <div
        className="mesh-blob-2 absolute top-[2%] right-[0%] h-[58%] w-[58%] rounded-full opacity-70"
        style={{
          background:
            "radial-gradient(circle, rgba(72,134,216,0.82) 0%, rgba(72,134,216,0) 70%)",
          filter: "blur(56px)",
        }}
      />
      <div
        className="mesh-blob-3 absolute bottom-[2%] left-[12%] h-[60%] w-[60%] rounded-full opacity-75"
        style={{
          background:
            "radial-gradient(circle, rgba(54,214,158,0.78) 0%, rgba(54,214,158,0) 70%)",
          filter: "blur(56px)",
        }}
      />
      <div
        className="mesh-blob-4 absolute right-[12%] bottom-[6%] h-[54%] w-[54%] rounded-full opacity-65"
        style={{
          background:
            "radial-gradient(circle, rgba(66,184,186,0.75) 0%, rgba(66,184,186,0) 70%)",
          filter: "blur(52px)",
        }}
      />
      <div
        className="mesh-blob-5 absolute top-[22%] left-[26%] h-[48%] w-[48%] rounded-full opacity-55"
        style={{
          background:
            "radial-gradient(circle, rgba(210,204,255,0.65) 0%, rgba(210,204,255,0) 70%)",
          filter: "blur(48px)",
        }}
      />
    </div>
  );
}
