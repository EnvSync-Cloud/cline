import { callConnectorToolAction } from "@/lib/actions";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const body = z
    .object({
      name: z.string().min(1),
      args: z.record(z.string(), z.unknown()).optional(),
      issueId: z.string().uuid().nullable().optional(),
      asComment: z.boolean().optional(),
      asResource: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !body.success) return NextResponse.json({ error: "Choose a tool." }, { status: 400 });
  try {
    const result = await callConnectorToolAction({ id, ...body.data });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connector call failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
