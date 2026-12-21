"use client";
import { useEffect, useRef, useState } from "react";
import { socketService } from "@/lib/socket";
export default function Voice({
  notice,
}: {
  notice: (message: string) => void;
}) {
  const peers = useRef(
    new Map<string, { pc: RTCPeerConnection; audio: HTMLAudioElement }>(),
  );
  const config = useRef<RTCConfiguration>({});
  const meter = useRef<HTMLMeterElement>(null);
  const [talking, setTalking] = useState(false);
  const holding = useRef(false);
  function hold(value: boolean) {
    if (!value && !holding.current) return;
    holding.current = value;
    mic.current?.getAudioTracks().forEach((t) => (t.enabled = value));
    setTalking(value);
  }

  const mic = useRef<MediaStream>(),
    host = useRef<HTMLDivElement>(null);
  const [on, set] = useState(false),
    [mute, setMute] = useState(false),
    [silent, setSilent] = useState(false),
    [count, setCount] = useState(0),
    [pending, setPending] = useState(false);
  useEffect(() => {
    if (!on || !mic.current) return;
    const release = () => hold(false);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    let context: AudioContext | undefined, timer: number | undefined;
    try {
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(mic.current).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      timer = window.setInterval(() => {
        if (!meter.current) return;
        analyser.getFloatTimeDomainData(buffer);
        const rms = Math.sqrt(
          buffer.reduce((sum, x) => sum + x * x, 0) / buffer.length,
        );
        meter.current.value = Math.min(1, rms * 5);
      }, 100);
    } catch {
      notice("Microphone meter unavailable");
    }
    return () => {
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
      clearInterval(timer);
      void context?.close();
    };
  }, [on]);
  function remove(id: string) {
    const entry = peers.current.get(id);
    if (entry) {
      peers.current.delete(id);
      entry.pc.close();
      entry.audio.srcObject = null;
      entry.audio.remove();
    }
  }
  function leave() {
    hold(false);
    if (socketService.getSocket()?.connected)
      socketService.emit("voice:leave", {});
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = undefined;
    for (const id of peers.current.keys()) remove(id);
    set(false);
    setMute(false);
    setSilent(false);
  }
  async function join() {
    setPending(true);
    try {
      const socket = socketService.getSocket();
      if (!socket?.connected) throw Error();
      const settings = await socket
        .timeout(5000)
        .emitWithAck("voice:config", {});
      if (!settings?.iceTransportPolicy || !host.current || !socket.connected)
        throw Error();
      config.current = settings;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!host.current || !socket.connected) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mic.current = stream;
      const r = await socket.timeout(5000).emitWithAck("voice:join", {});
      if (!r.ok || mic.current !== stream || !host.current) throw Error();
      set(true);
    } catch {
      leave();
      notice("Voice unavailable. Check microphone permissions and connection.");
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;
    async function signal({
      from,
      sdp,
    }: {
      from: string;
      sdp?: RTCSessionDescriptionInit;
    }) {
      if (!mic.current || !host.current) return;
      try {
        if (sdp?.type === "answer") {
          await peers.current.get(from)?.pc.setRemoteDescription(sdp);
          return;
        }
        if (peers.current.has(from)) return;
        const pc = new RTCPeerConnection(config.current),
          audio = document.createElement("audio");
        audio.autoplay = true;
        audio.muted = host.current.dataset.silent === "true";
        host.current.appendChild(audio);
        peers.current.set(from, { pc, audio });
        pc.ontrack = (e) => {
          audio.srcObject = e.streams[0];
          audio
            .play()
            .catch(() => notice("Enable audio playback in your browser"));
        };
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed") {
            remove(from);
            notice("Voice route failed. Leave and rejoin voice.");
          }
        };
        mic.current.getTracks().forEach((t) => pc.addTrack(t, mic.current!));
        if (sdp) await pc.setRemoteDescription(sdp);
        await pc.setLocalDescription(
          sdp ? await pc.createAnswer() : await pc.createOffer(),
        );
        if (pc.iceGatheringState !== "complete")
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 3500);
            pc.onicegatheringstatechange = () => {
              if (pc.iceGatheringState === "complete") {
                clearTimeout(t);
                resolve();
              }
            };
          });
        if (
          mic.current &&
          peers.current.get(from)?.pc === pc &&
          pc.localDescription
        )
          socket?.emit("voice:signal", {
            to: from,
            sdp: pc.localDescription.toJSON(),
          });
      } catch {
        remove(from);
        notice("Unable to establish a voice connection");
      }
    }
    socket.on("voice:count", setCount);
    socket.on("voice:signal", signal);
    socket.on("voice:left", remove);
    socket.on("disconnect", leave);
    return () => {
      socket.off("voice:count", setCount);
      socket.off("voice:signal", signal);
      socket.off("voice:left", remove);
      socket.off("disconnect", leave);
      leave();
    };
  }, []);
  function toggle(value: boolean) {
    hold(false);
    mic.current?.getAudioTracks().forEach((t) => (t.enabled = !value));
    setMute(value);
  }
  return (
    <div className="row" ref={host} data-silent={silent}>
      {on ? (
        <>
          <meter
            ref={meter}
            aria-label="Microphone level"
            min={0}
            max={1}
            style={{ width: 65 }}
          />
          <button onClick={() => toggle(!mute)}>
            {mute ? "Unmute" : "Mute"}
          </button>
          <button
            onClick={() => {
              peers.current.forEach(({ audio }) => (audio.muted = !silent));
              setSilent(!silent);
            }}
          >
            {silent ? "Listen" : "Deafen"}
          </button>
          <button onClick={leave}>End voice ({count})</button>
          {mute && (
            <button
              aria-pressed={talking}
              onPointerDown={(e) => {
                if (e.button === 0) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  hold(true);
                }
              }}
              onPointerUp={() => hold(false)}
              onLostPointerCapture={() => hold(false)}
              onBlur={() => hold(false)}
              onKeyDown={(e) => {
                if ([" ", "Enter"].includes(e.key)) {
                  e.preventDefault();
                  if (!e.repeat) hold(true);
                }
              }}
              onKeyUp={(e) => {
                if ([" ", "Enter"].includes(e.key)) hold(false);
              }}
            >
              Hold to talk
            </button>
          )}
        </>
      ) : (
        <button
          disabled={pending}
          onClick={join}
          title="Peer-to-peer audio shares connection information with other callers"
        >
          Join voice ({count})
        </button>
      )}
    </div>
  );
}
