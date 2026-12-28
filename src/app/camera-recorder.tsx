"use client";

import { useEffect, useRef, useState } from "react";

// Gravador dentro do site (pedido do Andre, 28/12): o <input capture> do celular gravava com
// qualidade muito baixa em vários aparelhos (o navegador pede um vídeo "leve" ao app da câmera
// ou comprime antes de enviar). Aqui a gente pede a câmera em Full HD, câmera de trás por padrão
// (a da frente é bem pior na maioria dos celulares) e grava com taxa alta.

const VIDEO_BPS = 10_000_000; // 10 Mbps: bem acima do que o TikTok usa, sem arquivo gigante (~75 MB/min)
const MAX_SEC = 120;

type Facing = "environment" | "user";

export function cameraRecorderSupported() {
  return (
    typeof window !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== "undefined"
  );
}

function pickMime() {
  const opts = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return opts.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
}

export default function CameraRecorder({
  title,
  color,
  onDone,
  onClose,
}: {
  title: string;
  color: string;
  onDone: (f: File) => void;
  onClose: () => void;
}) {
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [facing, setFacing] = useState<Facing>("environment");
  const [state, setState] = useState<"abrindo" | "pronto" | "gravando" | "revisar" | "erro">("abrindo");
  const [err, setErr] = useState("");
  const [sec, setSec] = useState(0);
  const [result, setResult] = useState<{ file: File; url: string } | null>(null);
  const [res, setRes] = useState("");

  function stopStream() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  async function open(f: Facing) {
    stopStream();
    setState("abrindo");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: f },
          // Pede Full HD (o celular gira para vertical sozinho); se não tiver, pega o maior que tiver.
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      stream.current = s;
      const st = s.getVideoTracks()[0]?.getSettings();
      if (st?.width && st?.height) setRes(`${Math.min(st.width, st.height)}p`);
      if (live.current) {
        live.current.srcObject = s;
        await live.current.play().catch(() => {});
      }
      setState("pronto");
    } catch (e) {
      const name = (e as Error)?.name;
      setErr(
        name === "NotAllowedError" || name === "SecurityError"
          ? "O navegador não deixou usar a câmera. Libere a câmera e o microfone para este site nas configurações do navegador e tente de novo."
          : "Não deu para abrir a câmera deste celular.",
      );
      setState("erro");
    }
  }

  useEffect(() => {
    open(facing);
    return () => {
      stopStream();
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== "gravando") return;
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);

  useEffect(() => {
    if (state === "gravando" && sec >= MAX_SEC) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sec, state]);

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  function start() {
    if (!stream.current) return;
    const mime = pickMime();
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream.current, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: VIDEO_BPS,
        audioBitsPerSecond: 128_000,
      });
    } catch {
      r = new MediaRecorder(stream.current);
    }
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const type = (r.mimeType || mime || "video/webm").split(";")[0];
      const blob = new Blob(chunks.current, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      const file = new File([blob], `gravado-${Date.now()}.${ext}`, { type });
      setResult({ file, url: URL.createObjectURL(blob) });
      setState("revisar");
      stopStream();
    };
    rec.current = r;
    r.start(1000);
    setSec(0);
    setState("gravando");
  }

  function stop() {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }

  function flip() {
    const f = facing === "environment" ? "user" : "environment";
    setFacing(f);
    open(f);
  }

  function again() {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    open(facing);
  }

  const mm = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-3 py-2 text-sm">
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-3 py-1 font-semibold">
          ✕ Fechar
        </button>
        <span className="flex items-center gap-1.5 font-bold">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
          {title}
        </span>
        <span className="w-16 text-right text-xs text-white/60">{state !== "revisar" ? res : ""}</span>
      </div>

      <div className="relative min-h-0 flex-1">
        {state !== "revisar" && (
          <video
            ref={live}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
            style={facing === "user" ? { transform: "scaleX(-1)" } : undefined}
          />
        )}
        {state === "revisar" && result && (
          <video src={result.url} controls playsInline autoPlay className="h-full w-full object-contain" />
        )}
        {state === "abrindo" && (
          <div className="absolute inset-0 grid place-items-center text-sm text-white/70">Abrindo a câmera…</div>
        )}
        {state === "erro" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm">{err}</div>
        )}
        {state === "gravando" && (
          <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1 text-sm font-bold">
            ● {mm}
          </div>
        )}
      </div>

      <div className="flex items-center justify-around px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {state === "revisar" ? (
          <>
            <button type="button" onClick={again} className="rounded-full bg-white/15 px-4 py-3 text-sm font-semibold">
              ↺ Gravar de novo
            </button>
            <button
              type="button"
              onClick={() => result && onDone(result.file)}
              className="rounded-full bg-white px-5 py-3 text-sm font-black text-black"
            >
              ✓ Usar este vídeo
            </button>
          </>
        ) : (
          <>
            <span className="w-20" />
            <button
              type="button"
              aria-label={state === "gravando" ? "parar" : "gravar"}
              disabled={state !== "pronto" && state !== "gravando"}
              onClick={state === "gravando" ? stop : start}
              className="grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-white disabled:opacity-40"
            >
              <span className={state === "gravando" ? "h-7 w-7 rounded-md bg-red-600" : "h-14 w-14 rounded-full bg-red-600"} />
            </button>
            <button
              type="button"
              onClick={flip}
              disabled={state === "gravando" || state === "abrindo"}
              className="w-20 rounded-full bg-white/15 py-2 text-xs font-semibold disabled:opacity-40"
            >
              ⟲ Virar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
