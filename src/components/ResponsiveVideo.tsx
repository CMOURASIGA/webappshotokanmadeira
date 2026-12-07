import { useEffect, useState } from "react";

type Props = {
  src: string;
  title: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  modal?: boolean;
};

function validRatio(width?: number, height?: number) {
  const ratio = Number(width) / Number(height);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
}

function mediaQuery(query: string) {
  return typeof window !== "undefined" && window.matchMedia(query).matches;
}

export function ResponsiveVideo({ src, title, thumbnailUrl, width, height, modal = false }: Props) {
  const [measured, setMeasured] = useState<number>();
  const [mobile, setMobile] = useState(() => mediaQuery("(pointer: coarse), (max-width: 767px)"));
  const [portrait, setPortrait] = useState(() => mediaQuery("(orientation: portrait)"));
  const suppliedRatio = validRatio(width, height);
  const isNative = /\.(mp4|webm|ogv|ogg|mov|m4v)(?:[?#]|$)/i.test(src);
  const shortsId = src.match(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([\w-]+)/i)?.[1];
  const embedSrc = shortsId ? "https://www.youtube.com/embed/" + shortsId + "?playsinline=1" : src;

  useEffect(() => {
    const mobileQuery = window.matchMedia("(pointer: coarse), (max-width: 767px)");
    const portraitQuery = window.matchMedia("(orientation: portrait)");
    const update = () => {
      setMobile(mobileQuery.matches);
      setPortrait(portraitQuery.matches);
    };
    update();
    mobileQuery.addEventListener("change", update);
    portraitQuery.addEventListener("change", update);
    return () => {
      mobileQuery.removeEventListener("change", update);
      portraitQuery.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    setMeasured(undefined);
    if (isNative || suppliedRatio || !thumbnailUrl) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active) setMeasured(validRatio(image.naturalWidth, image.naturalHeight));
    };
    image.src = thumbnailUrl;
    return () => {
      active = false;
      image.onload = null;
    };
  }, [src, thumbnailUrl, suppliedRatio, isNative]);

  // Drive previews are cross-origin. Prefer supplied dimensions, then the
  // thumbnail as a layout hint; otherwise leave space for portrait media.
  const ratio = (isNative ? measured : suppliedRatio) ?? measured ?? suppliedRatio
    ?? (shortsId || (mobile && portrait) ? 9 / 16 : 16 / 9);
  const maxHeight = modal ? "max(1px, calc(100dvh - 7rem))" : "72dvh";

  return (
    <div
      className="relative mx-auto overflow-hidden rounded-lg bg-black shrink-0"
      style={{
        width: `min(100%, calc(${maxHeight} * ${ratio}))`,
        aspectRatio: String(ratio),
      }}
    >
      {isNative ? (
        <video
          key={src}
          src={src}
          title={title}
          controls
          playsInline
          preload="metadata"
          className="absolute inset-0 w-full h-full object-contain"
          onLoadedMetadata={event => {
            const video = event.currentTarget;
            setMeasured(validRatio(video.videoWidth, video.videoHeight));
          }}
        />
      ) : (
        <iframe
          key={src}
          src={embedSrc}
          title={title}
          className="absolute inset-0 w-full h-full border-0"
          allow={mobile
            ? "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen 'none'"
            : "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"}
          allowFullScreen={!mobile}
        />
      )}
    </div>
  );
}
