import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@varta/ui/components/card";

export const Route = createFileRoute("/")({
  component: HomeComponent,
});

function HomeComponent() {
  return (
    <div className="wrapper">
      <h1 className="heading-xl">Varta</h1>
      <p className="paragraph">
        A better-t-stack starter wired to the Varta design system. Everything below is styled with
        the tokens and components defined in <code>globals.css</code>.
      </p>
      <div className="mt-10 grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>API Status</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="paragraph-sm">The API is ready.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
