import Link from "next/link";
import { Bot, Brain, Cloud, Code, Database, Rss, Server, Sparkles, Terminal } from "lucide-react";
import { Avatar } from "@/components/author";
import Drop from "@/components/drop";
import { GitHubIcon, LinkedInIcon, topicStyle } from "@/components/icons";
import { getTags } from "@/lib/api";
import { SITE } from "@/lib/site";

const TOPICS_ON_HOME = 12;

export const metadata = {
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
};

const EXTRAS = [
  [Server, "#34d399"], [Brain, "#f472b6"], [Database, "#22d3ee"], [Code, "#fb923c"],
  [Cloud, "#7dd3fc"], [Terminal, "#fbbf24"], [Bot, "#a78bfa"], [Sparkles, "#f87171"],
].map(([Icon, fill]) => ({ fill, icon: <Icon aria-hidden="true" className="size-5 sm:size-6" /> }));

const round = "drop-shape size-12 rounded-full sm:size-20";

/** An introduction only. Articles, search and the full topic list are on /posts. */
export default async function Home() {
  const topics = (await getTags()).toSorted((a, b) => b.post_count - a.post_count).slice(0, TOPICS_ON_HOME);

  const shapes = [
    ...topics.map(({ slug, name }) => {
      const { Icon, fill } = topicStyle(slug);
      return (
        <Link key={slug} href={`/tags/${slug}`} draggable={false} className="drop-shape h-10 rounded-full px-4 text-sm sm:h-16 sm:px-7 sm:text-xl" style={{ background: fill }}>
          <Icon aria-hidden="true" className="size-4 sm:size-6" /> {name}
        </Link>
      );
    }),
    <Link key="about" href="/about" aria-label={`About ${SITE.author}`} draggable={false} className="drop-shape rounded-full">
      <Avatar size={88} className="pointer-events-none max-sm:size-16!" />
    </Link>,
    <a key="github" href={SITE.github} aria-label="GitHub" draggable={false} className={round} style={{ background: "#f5f5f5" }}>
      <GitHubIcon size={34} className="max-sm:size-6" />
    </a>,
    <a key="linkedin" href={SITE.linkedin} aria-label="LinkedIn" draggable={false} className={round} style={{ background: "#0a66c2" }}>
      <LinkedInIcon size={30} className="text-white! max-sm:size-5 dark:text-white!" />
    </a>,
    <a key="rss" href="/feed.xml" aria-label="RSS feed" draggable={false} className={round} style={{ background: "#fb923c" }}>
      <Rss size={30} aria-hidden="true" className="max-sm:size-5" />
    </a>,
    ...EXTRAS.slice(0, 5).map(({ fill, icon }, index) => (
      <span key={`extra-${index}`} aria-hidden="true" className={`drop-shape size-10 sm:size-16 ${index % 2 ? "rounded-[14px]" : "rounded-full"}`} style={{ background: fill }}>
        {icon}
      </span>
    )),
  ];

  return (
    <Drop shapes={shapes} extras={EXTRAS}>
      <section className="pointer-events-none relative z-10 mx-auto w-full max-w-6xl px-5 pt-10 sm:px-8 sm:pt-12">
        <h1 className="max-w-3xl text-[2.5rem] leading-[1] sm:text-7xl">{SITE.tagline}</h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-secondary sm:text-xl">
          I'm Aditya, a backend developer in Kolkata. This is where I write about what I build and learn.
        </p>
        <div className="pointer-events-auto mt-6 flex w-fit flex-wrap gap-2">
          <Link href="/posts" className="button button-primary min-h-11 px-5">Read articles</Link>
          <Link href="/about" className="button min-h-11 bg-background px-5">About me</Link>
        </div>
        <p className="drop-hint mt-4 text-sm text-secondary">Throw the shapes, or tap to drop more.</p>
      </section>
    </Drop>
  );
}
