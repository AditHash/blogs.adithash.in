import { FolderGit2, Globe, MapPin } from "lucide-react";
import { Avatar } from "@/components/author";
import { GitHubIcon, LinkedInIcon } from "@/components/icons";
import PostList from "@/components/post-list";
import Prose from "@/components/prose";
import { getPosts } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { getProfile } from "@/lib/github";
import { renderMarkdown } from "@/lib/markdown";
import { SITE } from "@/lib/site";

export async function generateMetadata() {
  const { name, summary } = await getProfile();
  const title = `About ${name}`;
  return {
    title,
    description: summary,
    alternates: { canonical: "/about" },
    openGraph: { type: "profile", siteName: SITE.title, url: "/about", title, description: summary, images: "/og" },
  };
}

/** Everything about the author comes from GitHub, so editing the profile there updates this page. */
export default async function About() {
  const [profile, { items }] = await Promise.all([getProfile(), getPosts({ limit: 3 })]);
  const about = profile.about && (await renderMarkdown(profile.about));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: profile.name,
      description: profile.summary,
      url: `${SITE.url}/about`,
      image: `${SITE.url}/author/photo`,
      sameAs: [profile.website, profile.url, profile.linkedin],
    },
  };

  return (
    <div className="mx-auto max-w-[45rem]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header>
        <div className="flex items-center gap-5">
          <Avatar size={88} />
          <div className="min-w-0">
            <h1 className="text-3xl sm:text-5xl">{profile.name}</h1>
            {profile.bio && <p className="mt-2 text-secondary">{profile.bio}</p>}
          </div>
        </div>
        {(profile.location || profile.repositoryCount !== null) && (
          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-secondary">
            {profile.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={15} aria-hidden="true" className="shrink-0 text-red-600 dark:text-red-400" /> {profile.location}
              </span>
            )}
            {profile.repositoryCount !== null && (
              <span className="inline-flex items-center gap-1.5">
                <FolderGit2 size={15} aria-hidden="true" className="shrink-0 text-violet-600 dark:text-violet-400" /> {profile.repositoryCount} public repositories
              </span>
            )}
          </div>
        )}
        <div className="mt-6 grid grid-cols-3 gap-2 sm:flex">
          <a href={profile.website} className="button px-2 sm:px-4"><Globe size={17} aria-hidden="true" className="text-teal-600 dark:text-teal-400" /> Portfolio</a>
          <a href={profile.url} className="button px-2 sm:px-4"><GitHubIcon size={17} /> GitHub</a>
          <a href={profile.linkedin} className="button px-2 sm:px-4"><LinkedInIcon size={17} /> LinkedIn</a>
        </div>
      </header>

      {about ? <Prose html={about.html} className="mt-12" /> : <p className="mt-10 text-lg leading-relaxed">{profile.summary}</p>}

      {profile.recent.length > 0 && (
        <section aria-labelledby="recent" className="mt-16">
          <h2 id="recent" className="mb-4 text-2xl">Recently updated on GitHub</h2>
          <ul className="border-t border-border">
            {profile.recent.map((repo) => (
              <li key={repo.name} className="border-b border-border">
                <a href={repo.url} className="group flex items-start gap-4 py-5">
                  <GitHubIcon size={20} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-medium underline-offset-4 group-hover:underline">{repo.name}</span>
                    <span className="mt-1 block leading-relaxed text-secondary">{repo.description}</span>
                    <span className="mt-1 block text-sm text-secondary">
                      {[repo.language, `Updated ${formatDate(repo.pushedAt)}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <section aria-labelledby="writing" className="mt-16">
          <h2 id="writing" className="mb-6 text-2xl">Latest articles</h2>
          <PostList posts={items} headingLevel="h3" />
        </section>
      )}
    </div>
  );
}
