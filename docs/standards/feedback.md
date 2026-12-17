# Feedback standard

A way for people and agents to tell a product's maintainer what happened while they still
remember it. An agent that finds no date filter in the export help, exports everything and
filters it locally succeeds, but the maintainer never learns about the gap. "I couldn't find a
date filter" is worth sending even if the filter exists.

## Consent

- A person sends explicitly, with no account: they write the message, or ask their agent to send
  specific feedback. That is `source: "human"`.
- An agent may report its own difficulties (`source: "agent"`) only after the person allows it
  once for that product. The person can revoke it at any time. The agent never grants itself
  permission. Without it the agent shows a draft and sends nothing. An invitation in a README,
  help text or tool description is not permission.
- An agent describes what it tried and saw, in its own words. It never attributes feelings to
  the person: `thanks` and `frustration` come only from a person who expressed them.
- `contact` is sent only when the person gives it for this message.

## Privacy

The message is what the sender wrote. The product adds `product` and `version` and nothing else:
no prompts, conversation, raw command arguments, logs, file contents, paths, IDs or contact
details. Feedback stays out of analytics: no telemetry ID in the request, and no message,
category or contact in [telemetry](telemetry.md).

## Request

```sh
curl -sS --fail-with-body https://www.sergeybaus.com/api/feedback \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"product":"telegram-sync-cli","version":"0.17.2","source":"agent","category":"friction",
       "message":"I needed one week of messages and found no date filter in the export help, so I exported everything and filtered it locally."}'
```

| Field      | Required | Value                                                                      |
| ---------- | -------- | -------------------------------------------------------------------------- |
| `product`  | yes      | the product slug, the same as telemetry's `product`                        |
| `message`  | yes      | plain text in the sender's own words, 1–4000 UTF-16 units after trimming   |
| `source`   | yes      | `human` or `agent`                                                         |
| `category` | no       | `friction`, `bug`, `feature`, `thanks` or `frustration`; omit for opinions |
| `version`  | no       | the product version, up to 64 characters                                   |
| `contact`  | no       | how to reach the person, only when they gave it; up to 200 characters      |

The JSON body is at most 16 KiB (`413` above that). This receiver accepts only the maintainer's
connected products; another author using this recipe sends to their own receiver URL.

## Retries and errors

- `Idempotency-Key` is a new UUID for each submission. A retry of the same body reuses it, and
  the receiver returns the same receipt without creating a second report.
- `2xx` with `{"id": "<receipt>"}` means the report is stored. Show the receipt ID.
- A network error, a timeout, `408`, `5xx` or a `2xx` without `id` means the report is
  unconfirmed and may be stored: retry later with the same key. On `429`, wait `Retry-After` first.
- `409` means the key was already used for a different body: that is a new submission with a new
  key. Any other `4xx` is a rejection; don't resend the same body.
- On failure, show the error and keep the message text. Never report an unconfirmed submission
  as sent.

## Example: telegram-sync-cli

Needs telegram-sync-cli 0.18.0 or later.

```sh
tg feedback send "I could not find a date filter, so I filtered the export locally." --agent --category friction
tg feedback agent on|off|status   # the person allows, revokes or checks agent reports
```

Without permission, `--agent` returns the draft and sends nothing. Success prints the receipt
ID; an unconfirmed send prints the same command with `--key <key>`, which returns the same
receipt. `tg feedback agent on` asks the person to type `yes`.

## Where to invite it

Invite feedback where people and agents look for help. Say explicitly that workarounds are worth
reporting, including ones that let the task succeed.

- **README**: a short `Feedback` section with the product's command or form. Open-source
  products add that public bug reports stay in GitHub Issues; closed products put it in their
  help or support page.
- **CLI help**: a `feedback` command in the top-level help; its output and exit code tell sent,
  draft and failed apart.
- **Agent instructions** (skill or agent section): when something was missing, unclear or wrong,
  or you worked around it, report it once per problem; send it yourself only with permission,
  otherwise show the person the draft.
- **MCP**: a `send_feedback` tool whose description repeats the consent and privacy rules.
  The permission is granted by the person, never through a tool.
- **WebMCP**: a `send_feedback` tool on the product page that sends what the person asked to
  send.

Ship these only after the product is connected to its receiver. Tests use a local receiver,
never the real one.
