import { EmptyState } from "@cline/ui";
import Link from "next/link";

export default function IssueNotFound() {
  return <EmptyState title="Issue not found" description="That key does not match an issue." action={<Link href="/" className="text-xs underline">Back to the board</Link>} />;
}
