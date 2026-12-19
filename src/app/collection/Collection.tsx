"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Play,
  Search,
  X,
} from "lucide-react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import ScrollReveal from "../landing/ScrollReveal";
import { STUDIO_REVEAL_TRANSITION } from "../landing/studio-motion";
import FinalCTASection from "../landing/FinalCTASection";

export type Entry = {
  id: string;
  title: string;
  summary: string;
  category: string;
  image: string;
  video?: string;
  contain?: boolean;
  alt: string;
  meta: string;
  keywords?: string;
  href?: string;
  headline?: string;
  lead?: string;
  position?: string;
};

function Photo({
  entry,
  large = false,
  full = false,
}: {
  entry: Entry;
  large?: boolean;
  full?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="image-error">Image unavailable</span>;
  return (
    <Image
      src={entry.image}
      className={
        entry.href === "/blog/pla-vs-petg-how-to-choose"
          ? "comparison-image"
          : undefined
      }
      alt={entry.alt}
      fill
      sizes={
        large
          ? "(min-width: 800px) 58vw, 100vw"
          : "(min-width: 1000px) 30vw, (min-width: 650px) 45vw, 94vw"
      }
      style={{
        objectFit: full || entry.contain ? "contain" : "cover",
        objectPosition: full ? "center" : entry.position,
      }}
      preload={large}
      onError={() => setFailed(true)}
    />
  );
}

type OpenEntry = (entry: Entry) => void;
function Spotlight({
  entries,
  blog,
  open,
}: {
  entries: Entry[];
  blog: boolean;
  open: OpenEntry;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const { scrollYProgress } = useScroll({
    target: track,
    offset: ["start 68px", "end 92%"],
  });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.09]);
  const phase = useTransform(scrollYProgress, (v) =>
    Math.round(v * (entries.length - 1)),
  );
  useMotionValueEvent(phase, "change", (v) => {
    if (
      !reduced &&
      window.matchMedia("(min-width: 900px) and (min-height: 700px)").matches
    )
      setIndex(v);
  });
  const current = entries[index];
  const number = (i: number) => String(i).padStart(2, "0");
  const move = (step: number) =>
    setIndex((i) => (i + step + entries.length) % entries.length);
  return (
    <div
      className="story-track"
      ref={track}
      data-pinned={!reduced && entries.length > 1}
    >
      <section
        className="story-stage"
        aria-label={blog ? "Featured articles" : "Featured projects"}
      >
        <div
          className="story-panel"
          onTouchStart={(event) => {
            const point = event.touches[0];
            touch.current =
              event.touches.length === 1
                ? { x: point.clientX, y: point.clientY }
                : null;
          }}
          onTouchEnd={(event) => {
            const start = touch.current;
            touch.current = null;
            if (!start) return;
            const dx = event.changedTouches[0].clientX - start.x;
            const dy = event.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5)
              move(dx < 0 ? 1 : -1);
          }}
        >
          <motion.div
            className="story-photo"
            style={{ scale: reduced ? 1 : scale }}
          >
            {entries.map((entry, i) => (
              <div
                key={entry.id}
                aria-hidden={i !== index}
                data-visible={i === index}
              >
                <Photo entry={entry} large={i === 0} />
              </div>
            ))}
          </motion.div>
          <div className="story-copy" aria-live="polite">
            <motion.div
              key={current.id}
              initial={reduced ? false : { opacity: 0.65, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={STUDIO_REVEAL_TRANSITION}
            >
              <span className="story-label">
                {current.category}
                {current.meta && " / " + current.meta}
              </span>
              <h2>{current.headline || current.title}</h2>
              <p>{current.lead || current.summary}</p>
            </motion.div>
            {current.href ? (
              <Link className="story-action" href={current.href}>
                Read article <ArrowUpRight />
              </Link>
            ) : (
              <button className="story-action" onClick={() => open(current)}>
                {current.video ? "View photo & video" : "View project"}{" "}
                <ArrowUpRight />
              </button>
            )}
          </div>
          {entries.length > 1 && (
            <div className="story-controls">
              <button aria-label="Previous feature" onClick={() => move(-1)}>
                <ArrowLeft />
              </button>
              <button aria-label="Next feature" onClick={() => move(1)}>
                <ArrowRight />
              </button>
              <span>{number(index + 1)}</span>
              <div>
                <i
                  style={{ width: ((index + 1) / entries.length) * 100 + "%" }}
                />
              </div>
              {number(entries.length)}
            </div>
          )}
        </div>
        <a className="story-skip" href="#the-collection">
          All {blog ? "articles" : "projects"} <ArrowDown size={16} />
        </a>
      </section>
    </div>
  );
}

function ProjectViewer({
  items,
  start,
  close,
}: {
  items: Entry[];
  start: number;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const entry = items[index];
  const [watching, setWatching] = useState(false);
  function move(step: number) {
    setWatching(false);
    setIndex((i) => (i + step + items.length) % items.length);
    dialog.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="project-viewer"
      aria-labelledby="project-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLVideoElement) return;
        if (e.key === "ArrowRight") move(1);
        if (e.key === "ArrowLeft") move(-1);
      }}
    >
      <div>
        <button
          className="viewer-close"
          aria-label="Close project"
          onClick={close}
        >
          <X />
        </button>
        <div className="viewer-photo">
          {entry.video && watching ? (
            <video
              src={entry.video}
              aria-label={entry.title + " close-up"}
              controls
              playsInline
              autoPlay
              muted
              onEnded={() => setWatching(false)}
            />
          ) : (
            <Photo key={entry.id} entry={entry} large full />
          )}
          {entry.video && (
            <button
              className="viewer-media-switch"
              onClick={() => setWatching(!watching)}
            >
              {watching ? (
                "Show photo"
              ) : (
                <>
                  <Play size={16} aria-hidden /> Watch video · 0:09
                </>
              )}
            </button>
          )}
        </div>
        <div className="viewer-copy" aria-live="polite">
          <span className="story-label">{entry.category}</span>
          <h2 id="project-title">{entry.title}</h2>
          <p>{entry.summary}</p>
          {entry.meta && <strong>Print details · {entry.meta}</strong>}
          <Link className="story-action" href="/instant-quote">
            Get a quote <ArrowUpRight />
          </Link>
          {items.length > 1 && (
            <div className="viewer-nav">
              <button aria-label="Previous project" onClick={() => move(-1)}>
                <ArrowLeft />
              </button>
              {index + 1} / {items.length}
              <button aria-label="Next project" onClick={() => move(1)}>
                <ArrowRight />
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function Collection({
  items,
  blog = false,
  page = 1,
  totalPages = 1,
}: {
  items: Entry[];
  blog?: boolean;
  page?: number;
  totalPages?: number;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [viewer, setViewer] = useState<{
    items: Entry[];
    start: number;
  } | null>(null);
  const categories = Array.from(new Set(items.map((i) => i.category)));
  const results = items.filter(
    (i) =>
      (!category || i.category === category) &&
      [i.title, i.category, i.summary, i.keywords, i.meta, i.headline]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const noun = blog ? "article" : "project";
  return (
    <main>
      <div className="library-wrap">
        <header className="library-header">
          <h1>
            {blog ? "Print journal" : "Print gallery"}
            <span>.</span>
          </h1>
          <p>
            {blog
              ? "Choosing a filament or checking a fit? Find practical guides for your next 3D print."
              : "See what we’ve printed at Flux3D. Explore the shapes, textures and small details behind each piece."}
          </p>
        </header>
        {!!items.length && (
          <Spotlight
            key={page}
            entries={items.slice(0, 3)}
            blog={blog}
            open={(entry) => setViewer({ items, start: items.indexOf(entry) })}
          />
        )}
        <section id="the-collection">
          <div className="library-heading">
            <h2>
              All {noun}s<sup aria-live="polite">{results.length}</sup>
            </h2>
            <label>
              <Search size={18} />
              <input
                type="search"
                placeholder={
                  blog
                    ? "Search articles or topics"
                    : "Search projects or materials"
                }
                aria-label={"Search " + noun + "s"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          {categories.length > 1 && (
            <div className="library-filter">
              {["", ...categories].map((c) => (
                <button
                  key={c}
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {c || "All"}
                </button>
              ))}
            </div>
          )}
          <div className="library-grid">
            {results.map((entry, i) => {
              const card = (
                <>
                  <div className="card-photo">
                    <Photo entry={entry} />
                    <span>
                      {entry.video ? (
                        <Play aria-label="Includes video" />
                      ) : (
                        <ArrowUpRight />
                      )}
                    </span>
                  </div>
                  <small>
                    {entry.category} {entry.meta && " / " + entry.meta}
                  </small>
                  <h3>{entry.title}</h3>
                  <p>{entry.summary}</p>
                </>
              );
              return (
                <ScrollReveal key={entry.id} distance={34}>
                  {entry.href ? (
                    <Link href={entry.href}>{card}</Link>
                  ) : (
                    <button
                      onClick={() => setViewer({ items: results, start: i })}
                    >
                      {card}
                    </button>
                  )}
                </ScrollReveal>
              );
            })}
          </div>
          {!results.length && (
            <div className="library-empty">
              {items.length ? (
                <>
                  <p>No matches for these filters.</p>
                  <button
                    onClick={() => {
                      setQuery("");
                      setCategory("");
                    }}
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <p>No {noun}s available right now. Please check back soon.</p>
              )}
            </div>
          )}
          {totalPages > 1 && (
            <nav className="library-pages" aria-label="Blog pages">
              {page > 1 && (
                <Link href={"/blog?page=" + (page - 1)}>Previous</Link>
              )}{" "}
              Page {page} of {totalPages}{" "}
              {page < totalPages && (
                <Link href={"/blog?page=" + (page + 1)}>Next</Link>
              )}
            </nav>
          )}
        </section>
      </div>
      {viewer && <ProjectViewer {...viewer} close={() => setViewer(null)} />}
      <div className="studio-sections">
        <FinalCTASection quote />
      </div>
    </main>
  );
}
