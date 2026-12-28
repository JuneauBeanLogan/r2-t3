import { useEffect, useRef } from "react";

export function Waveform({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let audio: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let stream: MediaStream | null = null;
    const bins = 28;
    const data = new Uint8Array(bins);

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.clientWidth || 220;
      const height = canvas.clientHeight || 44;
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const draw = (time: number) => {
      const width = canvas.clientWidth || 220;
      const height = canvas.clientHeight || 44;
      context.clearRect(0, 0, width, height);
      const gap = 3;
      const barWidth = (width - gap * (bins - 1)) / bins;
      if (analyser) analyser.getByteFrequencyData(data);
      for (let index = 0; index < bins; index += 1) {
        const live = analyser ? data[index]! / 255 : 0;
        const idle = active ? 0.22 + 0.55 * Math.abs(Math.sin(time / 140 + index * 0.45)) : 0.12;
        const level = analyser && active ? Math.max(0.12, live) : idle;
        const barHeight = Math.max(3, level * (height - 6));
        const x = index * (barWidth + gap);
        const y = (height - barHeight) / 2;
        context.fillStyle = index % 3 === 0 ? "#E8EEF5" : "#38BDF8";
        context.fillRect(x, y, barWidth, barHeight);
      }
      frame = window.requestAnimationFrame(draw);
    };

    resize();
    frame = window.requestAnimationFrame(draw);

    if (active && navigator.mediaDevices?.getUserMedia) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((next) => {
          stream = next;
          audio = new AudioContext();
          analyser = audio.createAnalyser();
          analyser.fftSize = 64;
          audio.createMediaStreamSource(next).connect(analyser);
        })
        .catch(() => {
          analyser = null;
        });
    }

    return () => {
      window.cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void audio?.close();
    };
  }, [active]);

  return <canvas ref={canvasRef} className="waveform" aria-hidden="true" />;
}
