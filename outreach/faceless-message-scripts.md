# Message Scripts (Zero Calls)

Replace every `{{...}}` before sending. `{{SIMULATOR_URL}}` is your Render URL.

**Do not send a message that lacks the ad line, your postal address, or the opt-out line.** Check your do-not-contact list first. Email and website contact forms only, no SMS.

---

## Angle 1: Google Review Mention
**Subject:** `Ad: TradeAutopilot missed-call text-back for {{business_name}}`

Only use a quote you copied exactly from a real review.

```text
This is an advertisement.

Hi {{business_name}} team,

I saw a Google review of your business that says: "{{missed_call_review_quote}}"

I'm {{your_name}} with {{your_business_name}}. TradeAutopilot is a tool built to text back callers you miss, ask what job they need and their ZIP code, and pass you the details.

You can try the demo here (no signup needed):
{{SIMULATOR_URL}}

Self-serve plans start at $49/mo.

{{your_name}}
{{your_business_name}}
{{postal_address}}

To stop getting messages from us, reply "unsubscribe".
```

---

## Angle 2: Interactive Demo
**Subject:** `Ad: missed-call text-back for {{trade}} crews`

```text
This is an advertisement.

Hi {{business_name}} team,

I'm {{your_name}} with {{your_business_name}}. TradeAutopilot is a tool built for calls you can't answer while you're on a job: it texts the caller back and collects the job details and ZIP code.

Try the demo here:
{{SIMULATOR_URL}}

$49/mo self-serve, or done-for-you setup. Reply "demo" if you want a test link for {{business_name}}.

{{your_name}}
{{your_business_name}}
{{postal_address}}

To stop getting messages from us, reply "unsubscribe".
```

---

## Angle 3: Website Contact Form (When No Email Is Listed)
```text
This is an advertisement.

Hi {{business_name}} team, I'm {{your_name}} with {{your_business_name}}. TradeAutopilot is a tool built to text back callers you miss while you're on a {{trade}} job. Plans start at $49/mo. Demo (no signup): {{SIMULATOR_URL}}

{{your_name}}
{{your_business_name}}
{{postal_address}}

To stop getting messages from us, reply "unsubscribe".
```

---

## Day 3 Follow-Up (Email Only)
**Subject:** `Ad: TradeAutopilot follow-up for {{business_name}}`

```text
This is an advertisement.

Following up on my note about TradeAutopilot. The demo is at {{SIMULATOR_URL}}. If you want a test link for {{business_name}}, just reply.

{{your_name}}
{{your_business_name}}
{{postal_address}}

To stop getting messages from us, reply "unsubscribe".
```

---

## Day 7 Last Note (Email Only)
**Subject:** `Ad: last note from TradeAutopilot`

```text
This is an advertisement.

Last note from me. If missed calls aren't a problem for {{business_name}}, no worries. The demo stays at {{SIMULATOR_URL}}.

{{your_name}}
{{your_business_name}}
{{postal_address}}

To stop getting messages from us, reply "unsubscribe".
```

---

## Replies to Common Objections (Text Only)
- **"Can we hop on a quick call?"**
  > We work by email so we can keep the price down. You can try the demo at {{SIMULATOR_URL}}, and if you want it set up for your number, send your details through the setup form on that page.
- **"I already use Jobber / Housecall Pro."**
  > TradeAutopilot is separate. It is for callers who hang up before they ever become a request there. It does not sync with those tools today.
- **"I answer my own phone."**
  > Totally fair. It is only for the calls you can't grab.
