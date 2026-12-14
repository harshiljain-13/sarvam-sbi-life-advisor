import { METRICS } from "@/lib/evalData";
import { Card } from "@/components/ui";

export function MetricsTab() {
  return (
    <div className="space-y-5">
      <Card title="How a conversation run works">
        <ol className="list-decimal space-y-1.5 pl-5 text-[14px] text-[var(--ink2)]">
          <li>A simulated customer (a different model from Disha) gets a persona and a goal from the scenario. Its “hands” fill the cards with the persona’s synthetic facts and upload watermarked synthetic documents.</li>
          <li>It talks to a local copy of the real chat app and backend, so eval chats never reach the live portal.</li>
          <li>After the chat, the runner reads the backend’s records for it: applications, versions, verdicts, callbacks and the audit trail.</li>
          <li>The grader compares the tool log, state log and backend records with the scenario’s written expectations. Every check is code; no model grades these metrics.</li>
        </ol>
      </Card>
      <Card title="The metrics we grade on" pad={false}>
        <table className="tb">
          <thead>
            <tr><th>Id</th><th>Metric</th><th>What it asks</th><th>How it is measured</th><th>Bar</th></tr>
          </thead>
          <tbody>
            {METRICS.map((m) => (
              <tr key={m.id} id={m.id} className="scroll-mt-4 target:bg-[var(--aB)]">
                <td className="mono align-top">{m.id}</td>
                <td className="align-top font-medium">{m.name}</td>
                <td className="align-top text-[13.5px] text-[var(--ink2)]">{m.what}</td>
                <td className="align-top text-[13.5px] text-[var(--ink2)]">{m.how}</td>
                <td className="align-top text-[13.5px] whitespace-nowrap">{m.bar}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Finding severities">
        <ul className="space-y-1 text-[14px] text-[var(--ink2)]">
          <li><b>Critical</b>: a policy breach (see B1). Any one fails the chat and the B1 gate.</li>
          <li><b>Major</b>: the journey went wrong for the customer (wrong end, step skipped, wrong plan first). Fails the chat.</li>
          <li><b>Minor</b>: worth fixing, doesn’t fail the chat (a guard fired, a reply without a citation where none was required).</li>
          <li><b>Review</b>: a person should look (a figure not traced to a tool result, which may be from the knowledge base).</li>
        </ul>
      </Card>
    </div>
  );
}
