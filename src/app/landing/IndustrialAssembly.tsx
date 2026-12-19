"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import ScrollReveal from "./ScrollReveal";
import { STUDIO_REVEAL_TRANSITION } from "./studio-motion";
import "./industrial-assembly.css";

const chapters = [
  {
    time: 0,
    name: "Layout",
    text: "Follow the conveyor past the robot arm and through the safety fencing.",
  },
  {
    time: 2,
    name: "Design",
    text: "The CAD layout shows where each station sits along the line.",
  },
  {
    time: 3.5,
    name: "Print",
    text: "The printer builds the individual frames and supports layer by layer.",
  },
  {
    time: 7,
    name: "Assembly",
    text: "The frames come together around the conveyor, one section at a time.",
  },
  {
    time: 11.5,
    name: "Demo",
    text: "See the completed line with its transfer points, fencing and robot arm.",
  },
];

export default function IndustrialAssembly() {
  const progress = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const [chapter, setChapter] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(true);
  const [failed, setFailed] = useState(false);
  const pausedByUser = useRef(false);

  useEffect(() => {
    const video = film.current!;
    let inView = false;
    const sync = () => {
      if (!inView || document.hidden) video.pause();
      else if (!reduced && !pausedByUser.current && video.muted)
        void video.play().catch(() => {});
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.intersectionRatio >= 0.45;
        sync();
      },
      { threshold: [0, 0.45] },
    );
    observer.observe(video);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      video.pause();
    };
  }, [reduced]);

  function play(index?: number) {
    const video = film.current!;
    if (failed) {
      setFailed(false);
      video.load();
    }
    if (index !== undefined) {
      video.currentTime = chapters[index].time;
      setChapter(index);
    }
    pausedByUser.current = false;
    void video.play().catch(() => {});
  }

  return (
    <section
      id="industrial-assembly"
      className="factory-film"
      aria-labelledby="factory-title"
    >
      <div className="factory-layout">
        <ScrollReveal className="factory-intro" shift={30}>
          <p className="factory-tag">Industrial scale model</p>
          <h2 id="factory-title">
            Factory floor,
            <br />
            <em>in miniature.</em>
          </h2>
        </ScrollReveal>
        <ScrollReveal className="factory-stage" shift={-32} distance={70}>
          <div className="factory-player">
            <video
              ref={film}
              width={368}
              height={464}
              playsInline
              muted={silent}
              loop={!reduced}
              preload="none"
              poster="/studio/industrial-assembly.webp"
              src="/studio/industrial-assembly.mp4"
              aria-label="Flux3D industrial conveyor and robot arm scale model, from CAD to assembly"
              onPlaying={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => {
                setFailed(true);
                setPlaying(false);
              }}
              onTimeUpdate={({ currentTarget: v }) => {
                let index = 0;
                while (
                  index + 1 < chapters.length &&
                  v.currentTime >= chapters[index + 1].time
                )
                  index++;
                if (progress.current && v.duration > 0) {
                  progress.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
                }
                setChapter(index);
              }}
            />
            <div
              className="factory-progress"
              ref={progress}
              aria-hidden="true"
            />
            <div className="factory-controls">
              <button
                type="button"
                aria-label={
                  playing ? "Pause assembly video" : "Play assembly video"
                }
                onClick={() => {
                  if (!playing) return play();
                  pausedByUser.current = true;
                  film.current?.pause();
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <span>
                {failed ? "Video unavailable · Retry" : "Assembly film / 00:18"}
              </span>
              <button
                type="button"
                aria-label={
                  silent ? "Unmute assembly video" : "Mute assembly video"
                }
                onClick={() => setSilent(!silent)}
              >
                {silent ? <VolumeX /> : <Volume2 />}
              </button>
            </div>
          </div>
        </ScrollReveal>
        <ScrollReveal className="factory-guide" distance={56}>
          <div
            className="factory-chapters"
            role="group"
            aria-label="Jump to a video chapter"
          >
            {chapters.map(({ name }, i) => (
              <button
                type="button"
                key={name}
                aria-pressed={chapter === i}
                onClick={() => play(i)}
              >
                <span>0{i + 1}</span>
                {name}
              </button>
            ))}
          </div>
          <motion.p
            key={chapter}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...STUDIO_REVEAL_TRANSITION, duration: 0.32 }}
          >
            {chapters[chapter].text}
          </motion.p>
          <Link href="/instant-quote">
            Get a scale model quote <ArrowUpRight size={17} />
          </Link>
        </ScrollReveal>
      </div>
    </section>
  );
}
