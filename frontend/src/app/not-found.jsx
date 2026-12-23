import NotFound, { metadata } from "@/components/not-found";
import SiteShell from "@/components/site-shell";

export { metadata };

// Addresses that match no route at all have no layout, so the page brings its own.
export default function UnknownAddress() {
  return (
    <SiteShell>
      <NotFound />
    </SiteShell>
  );
}
