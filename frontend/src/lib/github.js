// The author's public GitHub profile. Server only: readers' browsers never contact GitHub.
import { cache } from "react";
import { firstSentence, introduction, profileMarkdown } from "./readme.js";
import { SITE } from "./site.js";

// Changes on GitHub appear within about an hour. GitHub allows 60 requests an hour without a key.
export const PROFILE_CACHE_SECONDS = 3600;
const RECENT_REPOSITORIES = 4;

/** Null when GitHub does not answer. The last good copy is normally served before that happens. */
async function read(url, as = "json") {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": SITE.url },
      next: { revalidate: PROFILE_CACHE_SECONDS },
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? await response[as]() : null;
  } catch {
    return null;
  }
}

const webAddress = (value) => (/^https?:\/\//i.test(value ?? "") ? value : value ? `https://${value}` : null);

export const getProfile = cache(async () => {
  const user = `https://api.github.com/user/${SITE.githubId}`;
  const [account, repositories] = await Promise.all([
    read(user),
    read(`${user}/repos?type=owner&sort=pushed&per_page=30`),
  ]);
  const login = account?.login ?? SITE.github.split("/").at(-1);
  const [socials, readme] = await Promise.all([
    read(`https://api.github.com/users/${login}/social_accounts`),
    read(`https://raw.githubusercontent.com/${login}/${login}/HEAD/README.md`, "text"),
  ]);

  const about = readme ? profileMarkdown(readme) : null;
  const intro = about && introduction(about);
  return {
    name: account?.name ?? SITE.author,
    bio: account?.bio ?? null,
    location: account?.location ?? null,
    website: webAddress(account?.blog) ?? SITE.portfolio,
    url: account?.html_url ?? SITE.github,
    linkedin: socials?.find(({ provider }) => provider === "linkedin")?.url ?? SITE.linkedin,
    repositoryCount: account?.public_repos ?? null,
    about,
    summary: intro ? firstSentence(intro) : SITE.role,
    recent: (repositories ?? [])
      .filter((repo) => !repo.fork && !repo.archived && repo.description && repo.name !== login)
      .slice(0, RECENT_REPOSITORIES)
      .map((repo) => ({ name: repo.name, url: repo.html_url, description: repo.description, language: repo.language, pushedAt: repo.pushed_at })),
  };
});
