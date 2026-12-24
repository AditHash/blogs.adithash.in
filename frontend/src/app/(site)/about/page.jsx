import { Brain, Cloud, Database, Globe, MapPin, Server } from "lucide-react";
import { Avatar } from "@/components/author";
import { GitHubIcon, LinkedInIcon } from "@/components/icons";
import PostList from "@/components/post-list";
import { getPosts } from "@/lib/api";
import { SITE } from "@/lib/site";

const FOCUS = [
  { Icon: Server, color: "text-emerald-600 dark:text-emerald-400", title: "Backend", text: "Python, FastAPI, Node.js and REST APIs" },
  { Icon: Brain, color: "text-pink-600 dark:text-pink-400", title: "Applied AI", text: "RAG, LangGraph, Amazon Bedrock, MCP and evaluation" },
  { Icon: Database, color: "text-cyan-600 dark:text-cyan-400", title: "Data", text: "PostgreSQL with pgvector, MongoDB and Qdrant" },
  { Icon: Cloud, color: "text-sky-600 dark:text-sky-400", title: "Delivery", text: "AWS, Docker and GitHub Actions" },
];

const PROJECTS = [
  { name: "PerconBase", url: "https://github.com/AditHash/perconbase", text: "Shared memory for AI assistants over MCP, written in Rust." },
  { name: "WeaveMind", url: "https://github.com/AditHash/weavemind", text: "Turns text into a knowledge graph of entities and relationships." },
  { name: "Edge Code Harness", url: "https://github.com/AditHash/edge-harness-cli", text: "A coding agent that asks for approval before it acts." },
];

const description = `${SITE.author} is a backend developer in Kolkata who works on applied AI and writes ${SITE.title}.`;

export const metadata = {
  title: `About ${SITE.author}`,
  description,
  alternates: { canonical: "/about" },
  openGraph: { type: "profile", siteName: SITE.title, url: "/about", title: `About ${SITE.author}`, description, images: "/og" },
};

export default async function About() {
  const { items } = await getPosts({ limit: 3 });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: SITE.author,
      url: `${SITE.url}/about`,
      image: `${SITE.url}/author/photo`,
      jobTitle: "Backend Developer",
      sameAs: [SITE.portfolio, SITE.github, SITE.linkedin],
    },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="max-w-3xl">
        <div className="flex items-center gap-5">
          <Avatar size={88} />
          <div>
            <h1 className="text-3xl sm:text-5xl">{SITE.author}</h1>
            <p className="mt-2 flex items-center gap-1.5 text-secondary">
              <MapPin size={16} aria-hidden="true" className="shrink-0 text-red-600 dark:text-red-400" /> Kolkata, India
            </p>
          </div>
        </div>
        <p className="mt-8 text-lg leading-relaxed sm:text-xl">
          I'm a backend developer working on applied AI. I build Python APIs for things like multilingual voice
          assistants, document extraction and search.
        </p>
        <p className="mt-4 text-lg leading-relaxed text-secondary">
          {SITE.title} is where I write about what I build and learn along the way.
        </p>
        <div className="mt-8 grid grid-cols-3 gap-2 sm:flex">
          <a href={SITE.portfolio} className="button px-2 sm:px-4"><Globe size={17} aria-hidden="true" className="text-teal-600 dark:text-teal-400" /> Portfolio</a>
          <a href={SITE.github} className="button px-2 sm:px-4"><GitHubIcon size={17} /> GitHub</a>
          <a href={SITE.linkedin} className="button px-2 sm:px-4"><LinkedInIcon size={17} /> LinkedIn</a>
        </div>
      </section>

      <section aria-labelledby="focus" className="mt-16">
        <h2 id="focus" className="mb-6 text-2xl">What I work with</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {FOCUS.map(({ Icon, color, title, text }) => (
            <li key={title} className="flex gap-4 rounded-lg border border-border p-5">
              <Icon size={22} aria-hidden="true" className={`mt-0.5 shrink-0 ${color}`} />
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 leading-relaxed text-secondary">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="projects" className="mt-16">
        <h2 id="projects" className="mb-4 text-2xl">Projects</h2>
        <ul className="border-t border-border">
          {PROJECTS.map(({ name, url, text }) => (
            <li key={name} className="border-b border-border">
              <a href={url} className="group flex items-start gap-4 py-5">
                <GitHubIcon size={20} className="mt-0.5 shrink-0" />
                <span>
                  <span className="block font-medium underline-offset-4 group-hover:underline">{name}</span>
                  <span className="mt-1 block leading-relaxed text-secondary">{text}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {items.length > 0 && (
        <section aria-labelledby="writing" className="mt-16">
          <h2 id="writing" className="mb-6 text-2xl">Latest writing</h2>
          <PostList posts={items} headingLevel="h3" />
        </section>
      )}
    </>
  );
}
