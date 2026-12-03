// CI only: make sure the fresh database has an active admin for the Playwright session
// (the seed scripts attach demo data to the oldest admin). Safe to re-run.
import { connect } from "./session.mjs";

const email = process.env.E2E_USER_EMAIL ?? "e2e-admin@cline.local";
const sql = connect();
try {
  const [admin] = await sql`select id, email from users where role = 'admin' and status = 'active' order by created_at asc limit 1`;
  if (admin) {
    console.log(`[ci-prepare] admin exists: ${admin.email}`);
  } else {
    const [created] = await sql`insert into users (email, name, role) values (${email}, 'E2E Admin', 'admin') on conflict (email) do update set role = 'admin', status = 'active' returning id, email`;
    console.log(`[ci-prepare] created admin ${created.email}`);
  }
} finally {
  await sql.end({ timeout: 5 });
}
