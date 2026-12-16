import { createFileRoute } from "@tanstack/react-router";

import { Redirect, RequireAuth } from "@/components/app/require-auth";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Frontier Jobs — Fellow Opportunities & Admin Review" },
      {
        name: "description",
        content:
          "Discover approved UK tech roles or review and prepare weekly updates for Women into Frontier Tech Fellows.",
      },
    ],
  }),
  component: Home,
});

/** Signed-in users land on their own area: admins on the review page, Fellows on the board. */
function Home() {
  return (
    <RequireAuth>
      <RoleRedirect />
    </RequireAuth>
  );
}

function RoleRedirect() {
  const { isAdmin } = useAuth();
  return <Redirect to={isAdmin ? "/admin" : "/jobs"} />;
}
