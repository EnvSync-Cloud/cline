export function SettingsForbidden() {
  return (
    <section className="mx-auto w-full max-w-lg px-8 py-16">
      <h1 className="text-sm font-medium">Admins only</h1>
      <p className="mt-2 text-xs text-muted-foreground">This page is limited to workspace admins.</p>
    </section>
  );
}
