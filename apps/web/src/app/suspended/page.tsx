export const dynamic = "force-dynamic";

export default function SuspendedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <h1 className="text-lg font-medium">Access paused</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your workspace access is suspended. An admin can restore it. Historical work you created stays attributed to you.</p>
      <a href="/api/auth/logout" className="mt-6 text-sm text-foreground underline">
        Sign out
      </a>
    </main>
  );
}
