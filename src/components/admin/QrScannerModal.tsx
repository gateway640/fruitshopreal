"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

interface QrScannerModalProps {
  title: string;
  onScan: (value: string) => void;
  onClose: () => void;
}

export function QrScannerModal({ title, onScan, onClose }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onScanRef = useRef(onScan);
  const [manual, setManual] = useState("");
  const [cameraMsg, setCameraMsg] = useState("Point camera at QR code...");

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraMsg("Camera not available — paste the QR link or token below.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (!active || !videoRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const BD = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;
        if (!BD) {
          setCameraMsg("Live QR auto-detect requires Chrome on Android. Paste the link or token below.");
          return;
        }
        const detector = new BD({ formats: ["qr_code"] });
        const tick = async () => {
          if (!active || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]?.rawValue) {
              active = false;
              onScanRef.current(codes[0].rawValue.trim());
              return;
            }
          } catch {
            // ignore transient frame errors
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setCameraMsg("Camera permission denied — paste or type the code below.");
      }
    }

    void start();
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pos-ink/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-[12px] border border-pos-border bg-pos-surface p-4 shadow-xl">
        <div className="flex items-center justify-between pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-pos-ink">
            <Camera className="h-4 w-4 text-pos-primary" />
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close scanner"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-pos-border"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <video
          ref={videoRef}
          playsInline
          muted
          className="h-52 w-full rounded-[10px] bg-pos-ink object-cover"
        />
        <p className="mt-2 text-xs text-pos-muted">{cameraMsg}</p>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) onScanRef.current(manual.trim());
          }}
        >
          <input
            autoFocus
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Paste QR URL, cpn_... or card_..."
            className="h-12 flex-1 rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs text-pos-ink"
          />
          <button
            type="submit"
            className="h-12 rounded-[10px] bg-pos-primary px-4 text-xs font-bold text-white"
          >
            Apply
          </button>
        </form>
      </div>
    </div>
  );
}
