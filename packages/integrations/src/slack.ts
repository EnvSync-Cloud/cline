export async function sendSlackMessage(webhookUrl: string, text: string): Promise<void> {
  if (!webhookUrl) throw new Error("Slack webhook is not configured");
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 3000) }),
  });
  if (!response.ok) throw new Error(`Slack webhook returned ${response.status}`);
}
