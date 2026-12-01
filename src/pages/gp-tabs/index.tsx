import { useRouter } from "next/router";
import { useEffect } from "react";

/**
 * My Tabs moved onto the shelf (`/shelf?tab=tabs`). This address stays for
 * bookmarks and old links, and carries its query along (`?practice=<id>` opens
 * a tab's practice setup).
 */
const GpTabsRedirect = () => {
  const router = useRouter();

  useEffect(() => {
    if (!router.isReady) return;
    void router.replace({ pathname: "/shelf", query: { ...router.query, tab: "tabs" } });
  }, [router]);

  return null;
};

export default GpTabsRedirect;
