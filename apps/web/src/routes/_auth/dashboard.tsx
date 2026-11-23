import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_auth/dashboard")({
  component: RouteComponent,
});

function RouteComponent() {
  const { session } = Route.useRouteContext();

  return (
    <div className="wrapper">
      <h1 className="heading-xl">Dashboard</h1>
      <p className="paragraph">Welcome back, {session.data?.user.name}.</p>
    </div>
  );
}
