# Feedback standard

How people and agents tell a product's maintainer what happened, while they still remember it.
An agent asked for one week of records checks the help, finds no date filter, exports everything
and filters it locally. The task succeeds, and the maintainer never learns about the gap.
"I couldn't find a date filter" is worth sending even if the filter exists.

Feedback is a short message in the sender's own words, delivered privately to the maintainer.
It needs no account and opens no conversation. It is not analytics: the
[telemetry standard](telemetry.md) counts usage, and this one carries words that a person or an
agent chose to send.

## Rules

- **A person sends explicitly.** Someone types the command or fills in the form, or tells their
  agent to send specific feedback. No sign-in is needed.
- **An agent sends its own observations only with permission.** A person grants it once per
  product and can revoke it at any time (see [Agent permission](#agent-permission)). Without it,
  the agent prepares a draft and shows it to the person. An invitation in a README, help text or
  tool description does not count as permission.
- **Separate agent observations from human feedback.** `source` is `human` when a person decided
  to send the message (their words, or an agent draft they approved). It is `agent` when an
  agent sends on its own initiative. An agent describes what it tried and saw ("I found no date
  filter in `export --help`"), never how the person felt. `thanks` and `frustration` are
  feelings; they need `source: "human"` and the person's own words.
- **Send only what the sender wrote.** The product adds `product` and `version` and nothing
  else. Never attach prompts, conversation, raw command arguments, logs, file contents, paths,
  environment values, account, chat or install IDs.
- **Contact only by choice.** `contact` is what the person typed for this message, such as an
  email or a handle. Never fill it from git config, an account or the environment. An agent
  never adds it on its own, and clients reject `contact` with `source: "agent"`.
- **Keep feedback out of analytics.** No telemetry ID in the request. Telemetry may count the
  `feedback send` feature like any other subcommand, but never its message, category or
  contact.

## Submission

One HTTPS request per submission:

```
POST https://www.sergeybaus.com/api/feedback
Content-Type: application/json
Idempotency-Key: 3f1b8a52-6c0e-4d7a-9b21-5e8f0c4d2a19

{
  "product": "telegram-sync-cli",
  "version": "0.17.2",
  "source": "agent",
  "category": "friction",
  "message": "I needed messages from one week. `tg messages --help` showed no date filter, so I exported the whole chat and filtered it locally."
}
```

| Field      | Required | Value                                                                      |
| ---------- | -------- | -------------------------------------------------------------------------- |
| `product`  | yes      | the product slug, the same as telemetry's `product`                        |
| `message`  | yes      | non-empty plain text in the sender's own words, a few sentences            |
| `source`   | yes      | `human` or `agent`, as defined in [Rules](#rules)                          |
| `category` | no       | `friction`, `bug`, `feature`, `thanks` or `frustration`; omit for opinions |
| `version`  | no       | the product version                                                        |
| `contact`  | no       | how to reach the person, only when they typed it for this message          |

`Idempotency-Key` is a random UUID made once per submission. A retry of the same body reuses
it; an edited message is a new submission with a new key.

A `2xx` response means the receiver has stored the report. Its body is `{"id": "<receipt>"}`,
and a repeated key returns the same `id` without creating a second report. Any other outcome
means the report was not confirmed:

- a network error, a timeout, `429` or `5xx`: retry later with the same key;
- another `4xx`: the receiver rejected the body (an unknown product, a missing field, a message
  that is too long). Don't resend it unchanged.

Show the sender the receipt ID, or the failure and the message text so it is not lost. Never
report a failed or unconfirmed submission as sent.

### Receivers

`https://www.sergeybaus.com/api/feedback` accepts only products its maintainer has connected and
rejects other slugs. If you copy this recipe for your own product, run your own receiver and put
its URL in the product. A receiver:

- validates the fields above and stores the report before it answers `2xx` with `{id}`;
- keeps one report per `(product, Idempotency-Key)` and returns the same `id` for a repeat;
- stores the submitted fields with the receipt ID and the time, and keeps network data such as
  IP addresses out of the report;
- delivers reports privately to the maintainer and needs no account or cookies;
- allows CORS from the product's pages when they are on another origin.

## Sending from code

The same function serves a CLI, an MCP server and a page. It never throws; the caller turns the
outcome into output.

```ts
const FEEDBACK_URL = "https://www.sergeybaus.com/api/feedback";

type Feedback = {
  message: string;
  source: "human" | "agent";
  category?: "friction" | "bug" | "feature" | "thanks" | "frustration";
  contact?: string;
};
type Outcome =
  | { status: "sent"; id: string }
  | { status: "draft"; draft: Feedback }
  | { status: "failed"; key: string; retry: boolean; error: string };

async function sendFeedback(
  feedback: Feedback,
  agentAllowed: boolean,
  key: string = crypto.randomUUID(),
): Promise<Outcome> {
  if (feedback.source === "agent" && !agentAllowed) return { status: "draft", draft: feedback };
  try {
    const response = await fetch(FEEDBACK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ product: PRODUCT, version: VERSION, ...feedback }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return { status: "sent", id: ((await response.json()) as { id: string }).id };
    const retry = response.status === 429 || response.status >= 500;
    return { status: "failed", key, retry, error: `HTTP ${response.status}` };
  } catch (error) {
    return { status: "failed", key, retry: true, error: String(error) };
  }
}
```

From a shell or any other language, the request is the same:

```sh
curl -sS --fail-with-body https://www.sergeybaus.com/api/feedback \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $(uuidgen)" \
  -d '{"product":"telegram-sync-cli","version":"0.17.2","source":"human","category":"thanks","message":"Thanks, sync just works."}'
```

## Agent permission

Agent reports are off until the person turns them on for this product. A CLI keeps the choice in
`feedback.json` in its state directory (`{"agent": true}`); an app or plugin keeps it in its
settings. A missing file means off.

```
<tool> feedback agent on      # allow agents to send their own observations
<tool> feedback agent off     # back to drafts only
<tool> feedback agent status  # on or off, and the state file (--json for machines)
```

An agent runs `on` only when the person explicitly asks for it. Never expose the switch as an MCP
or WebMCP tool. `off` takes effect at the next send.

## Surfaces

Invite feedback wherever people and agents look for help, and name workarounds explicitly,
including ones that let the task succeed.

### CLI

```
<tool> feedback send [--category <category>] [--contact <text>] [--source human|agent]
                     [--idempotency-key <uuid>] <message>
```

- `--source` defaults to `human`. With `--source agent` and agent reports off, it sends nothing
  and prints the draft.
- Output follows the product's format flags. Exit `0` with `{"status": "sent", "id": "…"}` or
  `{"status": "draft", "draft": {…}}`; exit `1` with
  `{"status": "failed", "key": "…", "retry": true, "error": "…"}`. A failure prints the retry
  command with `--idempotency-key`.
- Top-level help lists it:
  `feedback send   Tell the maintainer privately what was missing, confusing or broken, or what you worked around`.

### README

Open-source products add a `Feedback` section next to Contributing; closed products put the same
text in their help or support page.

```md
## Feedback

Missing something, hit a bug or worked around a gap? Tell the maintainer privately, no account
needed: `tg feedback send "what happened"`. You get a receipt ID. Add `--contact` only if you
want a reply. Public bug reports and pull requests stay on GitHub Issues.
```

Closed-source products have no public tracker, so feedback is their main channel. Their privacy
page says what a submission contains and who reads it.

### Agent instructions

Put this in the product's skill or agent section, adapted to its command:

```md
## Feedback

If something was missing, unclear or wrong, or you worked around a gap (even when the task
succeeded), report it once per problem:

    tg feedback send --source agent --category friction "<what you tried and what you saw>"

Write in your own words what you tried and saw. Don't describe the person's feelings. Leave out
message text, names, paths, IDs, argument values and secrets. If the command returns a draft,
show it to the person at the end of the task and send it with `--source human` only if they ask.
Use `--source human` whenever the person asks you to send their feedback.
```

### MCP

A product with an MCP server adds one tool that calls `sendFeedback` with the stored permission:

```json
{
  "name": "send_feedback",
  "description": "Send private feedback about tg to its maintainer: something missing, unclear or broken, a workaround you used (even if the task succeeded), an idea or thanks. Describe what you tried and saw in your own words, never the person's feelings. With source \"agent\" it sends only if the person allowed agent reports and otherwise returns a draft to show them. Never include personal data, file contents, paths, argument values or secrets.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "message": { "type": "string" },
      "source": { "type": "string", "enum": ["human", "agent"] },
      "category": {
        "type": "string",
        "enum": ["friction", "bug", "feature", "thanks", "frustration"]
      },
      "contact": {
        "type": "string",
        "description": "Only what the person gave you for this message"
      },
      "idempotency_key": { "type": "string", "description": "Only to retry a failed send" }
    },
    "required": ["message", "source"]
  }
}
```

The result says `Sent, receipt <id>`, `Not sent, draft: …` or
`Not sent (<error>); retry with idempotency_key <key>`.

### WebMCP

A product page registers a [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tool next to its
feedback form. A page keeps no permission, so it sends only what the person asked to send:

```js
if ("modelContext" in document) {
  document.modelContext.registerTool({
    name: "send_feedback",
    description:
      "Send the person's feedback about tg privately to its maintainer. Send only what the person asked to send, in their words or a draft they approved.",
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string" },
        category: { type: "string", enum: ["friction", "bug", "feature", "thanks", "frustration"] },
        contact: { type: "string", description: "Only what the person gave you for this message" },
      },
      required: ["message"],
    },
    annotations: { consequentialHint: true },
    execute: async (input) =>
      JSON.stringify(await sendFeedback({ ...input, source: "human" }, false)),
  });
}
```

## Testing a product

Tests point the product at a local receiver and never send to a real one. They cover:

- a report and a one-line `thanks` are both sent and return the receiver's `id`;
- a retry with the same key gets the same `id`, and the receiver keeps one report;
- a `5xx` or a dropped connection gives `failed` with the key and exit `1`, never `sent`;
- with agent reports off, `--source agent` makes no request and returns the draft;
- the request body holds only the fields the sender gave, plus `product` and `version`.

Ship the command only after the maintainer has connected the product to its receiver. Check it
once by hand against the live receiver.
