import { Bot, Brain, Cloud, Code, Database, Hash, Layers, PenLine, Search, Server, Shield } from "lucide-react";

function BrandIcon({ path, size = 18, className = "" }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" className={className}>
      <path d={path} />
    </svg>
  );
}

export const GitHubIcon = (props) => <BrandIcon {...props} path="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />;

export const LinkedInIcon = ({ className = "", ...props }) => (
  <BrandIcon {...props} className={`text-[#0a66c2] dark:text-[#4a9ff0] ${className}`} path="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
);

// The first match wins, so a new topic such as "ai-safety" gets a fitting icon by itself.
const TOPIC_ICONS = [
  [/agent/, Bot, "text-violet-600 dark:text-violet-400", "#a78bfa"],
  [/rag|retriev|search/, Search, "text-amber-600 dark:text-amber-400", "#fbbf24"],
  [/context|memory/, Layers, "text-blue-600 dark:text-blue-400", "#60a5fa"],
  [/llm|^ai|-ai|model|learning/, Brain, "text-pink-600 dark:text-pink-400", "#f472b6"],
  [/backend|api|server/, Server, "text-emerald-600 dark:text-emerald-400", "#34d399"],
  [/data|sql|postgres|vector/, Database, "text-cyan-600 dark:text-cyan-400", "#22d3ee"],
  [/cloud|aws|deploy|docker/, Cloud, "text-sky-600 dark:text-sky-400", "#7dd3fc"],
  [/secur|auth/, Shield, "text-red-600 dark:text-red-400", "#f87171"],
  [/python|rust|script|code/, Code, "text-orange-600 dark:text-orange-400", "#fb923c"],
  [/writ|blog/, PenLine, "text-teal-600 dark:text-teal-400", "#2dd4bf"],
];

/** `color` suits a small icon on the page background. `fill` is bright enough for black text. */
export function topicStyle(slug) {
  const [, Icon, color, fill] = TOPIC_ICONS.find(([pattern]) => pattern.test(slug)) ?? [null, Hash, "text-indigo-600 dark:text-indigo-400", "#818cf8"];
  return { Icon, color, fill };
}

export function TopicIcon({ slug, size = 15 }) {
  const { Icon, color } = topicStyle(slug);
  return <Icon size={size} aria-hidden="true" className={`shrink-0 ${color}`} />;
}
