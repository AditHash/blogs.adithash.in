export const metadata = {
  title: { default: "Dashboard", template: "%s | Dashboard" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }) {
  return children;
}
