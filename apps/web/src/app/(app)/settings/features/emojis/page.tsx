import { EmojiManager } from "@/components/settings/emoji-manager";
import { SettingsForbidden } from "@/components/settings/forbidden";
import { getSession } from "@/lib/auth";
import { listCustomEmojis } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function EmojisPage() {
  const session = await getSession();
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  const emojis = await listCustomEmojis();
  return <EmojiManager initial={emojis} />;
}