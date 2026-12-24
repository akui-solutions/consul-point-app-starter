# Data models

This app stores its appointments in a model of its own. The model must be declared before the
app runs: in the Panel Admin (Mini Apps → this app → Models) for a Store app, or by the
organization in the app's **Models** tab for an app of its own. Models are not part of the zip.

> A model's `name` cannot change once it is created: it identifies the collection. Use it
> exactly as written here.

---

### `appointment` — Citas

An appointment booked for a contact: when it is, how long it lasts and what state it is in.

| Setting          | Value                                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strict`         | `true` — a record that does not match the schema is rejected (422)                                                                                                   |
| `accessField`    | none — every user of the app reaches every appointment                                                                                                               |
| `assistantQuery` | fields `date`, `time`, `startsAt`, `durationMinutes`, `status`; fixed filter `status ne cancelled` — agents can tell which slots are taken, never who booked them    |
| `assistantWrite` | link `requestChatId` by `chat`; fields `contactName`, `date`, `time`, `durationMinutes`, `reason` — an agent turns a booking request in a conversation into a record |
| History          | yes — each save is written to the platform activity log (see "History" below)                                                                                        |

| Field             | Type               | Required | Notes                                                                                                                      |
| ----------------- | ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `contactName`     | string             | Yes      | The person's name, as shown in the agenda                                                                                  |
| `contactId`       | string \| null     | No       | The contact's id, when it was picked from the contacts list or created from the form                                       |
| `date`            | string             | Yes      | Day, as `YYYY-MM-DD`                                                                                                       |
| `time`            | string             | Yes      | Local time, as 24-hour `HH:mm`                                                                                             |
| `startsAt`        | string (date-time) | No       | When it starts, as a UTC instant. Written by the app from `date` and `time`                                                |
| `durationMinutes` | integer            | Yes      | Length in minutes                                                                                                          |
| `status`          | string             | No       | `pending`, `confirmed` or `cancelled`. A record without it (created by the agent or from a public link) reads as `pending` |
| `reason`          | string \| null     | No       | What the appointment is for                                                                                                |
| `notes`           | string \| null     | No       | Internal notes                                                                                                             |
| `createdById`     | string             | No       | The user who booked it                                                                                                     |
| `createdByName`   | string             | No       | That user's name at the time of booking                                                                                    |
| `chatId`          | string             | No       | The conversation it was booked from, if any                                                                                |
| `requestChatId`   | string             | No       | The conversation where the agent detected the booking. Written only by the agent                                           |
| `publicRequest`   | boolean \| null    | No       | `true` on a request from the public link nobody has handled yet. The app clears it on the first save                       |

Queried and sorted by `startsAt` (the agenda's periods and order) and `status` (the filter and
the counts); the requests from the public link, by `publicRequest` and sorted by `date`. `startsAt` is ISO 8601 in UTC, written with `toISOString()`, because the platform
compares dates as text. A sorted query leaves out the records without the sort field, so the app
writes `startsAt` on every save. Records saved before it existed do not show in the agenda until
they are saved again.

The fields that can be cleared accept `null`: an edit that leaves a field out keeps its stored
value, so clearing one means sending `null`.

The server adds `_id`, `_rev`, `tenantId`, `createdAt` and `updatedAt` (and `assistantMeta` or
`publicOrigin` when an agent or a public view wrote the record). They are not part of the
schema and the app never sends them back: `toData` in `src/services/modelApi.ts` removes them.

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["contactName", "date", "time", "durationMinutes"],
  "additionalProperties": false,
  "properties": {
    "contactName": {
      "title": "Contacto",
      "description": "Name of the person the appointment is for",
      "type": "string",
      "minLength": 1,
      "maxLength": 200
    },
    "contactId": {
      "title": "Contacto vinculado",
      "description": "Id of the contact in Contacts, when the person was picked from the list or created from the form",
      "type": ["string", "null"]
    },
    "date": {
      "title": "Fecha",
      "description": "Day of the appointment, as YYYY-MM-DD",
      "type": "string",
      "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
    },
    "time": {
      "title": "Hora",
      "description": "Local start time, as 24-hour HH:mm",
      "type": "string",
      "pattern": "^\\d{2}:\\d{2}$"
    },
    "startsAt": {
      "title": "Inicio",
      "description": "When the appointment starts, as a UTC instant (ISO 8601)",
      "type": "string",
      "format": "date-time"
    },
    "durationMinutes": {
      "title": "Duración (min)",
      "description": "Length of the appointment in minutes",
      "type": "integer",
      "minimum": 5,
      "maximum": 480
    },
    "status": {
      "title": "Estado",
      "description": "Whether the appointment is pending, confirmed or cancelled",
      "type": "string",
      "enum": ["pending", "confirmed", "cancelled"],
      "oneOf": [
        { "const": "pending", "title": "Pendiente" },
        { "const": "confirmed", "title": "Confirmada" },
        { "const": "cancelled", "title": "Cancelada" }
      ]
    },
    "reason": {
      "title": "Motivo",
      "description": "What the appointment is for",
      "type": ["string", "null"],
      "maxLength": 120
    },
    "notes": {
      "title": "Notas",
      "description": "Internal notes about the appointment",
      "type": ["string", "null"],
      "maxLength": 500
    },
    "createdById": {
      "title": "Reservada por (id)",
      "description": "Platform user id of whoever booked it",
      "type": "string"
    },
    "createdByName": {
      "title": "Reservada por",
      "description": "Name of whoever booked it, at the time of booking",
      "type": "string"
    },
    "requestChatId": {
      "title": "Conversación de la solicitud",
      "description": "Conversation where the agent detected the booking request; written only by the agent",
      "type": "string"
    },
    "publicRequest": {
      "title": "Solicitud del enlace por atender",
      "description": "True on a request sent from the public link that nobody has handled yet; the app clears it (null) on the first save",
      "type": ["boolean", "null"]
    },
    "chatId": {
      "title": "Conversación",
      "description": "Id of the conversation the appointment was booked from",
      "type": "string"
    }
  }
}
```

### What agents may read and write

```json
{
  "assistantQuery": {
    "fields": ["date", "time", "startsAt", "durationMinutes", "status"],
    "filter": [{ "field": "status", "op": "ne", "value": "cancelled" }]
  },
  "assistantWrite": {
    "link": { "field": "requestChatId", "kind": "chat" },
    "fields": ["contactName", "date", "time", "durationMinutes", "reason"]
  }
}
```

- **Reading.** An agent asked "is Thursday at 10:00 free?" sees when each appointment is, how
  long it lasts and its state, never the person's name, the reason or the notes: agents ignore
  who may see what, so they only get what anyone may know. Cancelled appointments are left out,
  and so are the requests the agent itself created (they have no `status` yet).
- **Writing.** The agent keeps **one record per conversation**: it finds it by `requestChatId`
  and creates it when there is none. That is why the link is a field of its own and not
  `chatId`: the app writes `chatId` on every appointment booked from a conversation, and with
  two of them the agent would not know which to fill (and would write nothing).
- **Why `status` is not required.** Every required property must be the link or a field the
  agent writes, or the declaration is rejected. The agent does not decide whether an appointment
  is confirmed: a person does, when reviewing it, and until then it reads as `pending`.
- **What the app does with it.** Next to the conversation, the request shows above the agenda
  with what is missing and the values the agent detected, marked with the time it wrote them.
  It enters the agenda when someone reviews and books it: only then does it get `startsAt`.
  A value the agent wrote stays marked until a person changes it; from then on the agent leaves
  that field alone. The app never sends `assistantMeta`.
- **Discarding a request** deletes it, so the agent can start a new one in that conversation.
  Once a request is booked, it stays linked: if the person reschedules in the conversation, the
  agent may update the fields it still holds, and the request shows again for review.

### History

Every change the app saves is written afterwards to the platform's activity log
(`src/services/activityLog.ts`), which nobody can edit or delete entry by entry. The platform
stamps who and when; the app says only what happened:

| `action`               | When                                              | `changes`                                   |
| ---------------------- | ------------------------------------------------- | ------------------------------------------- |
| `CREATED`              | An appointment is booked                          | `date`, `time`, `durationMinutes`, `status` |
| `UPDATED`              | It is edited                                      | Those of the four fields that changed       |
| `STATUS_CHANGED`       | It is confirmed, cancelled or reopened            | `status`                                    |
| `AGENT_REQUEST_BOOKED` | Someone reviews and books what the agent detected | Those of the four fields that changed       |
| `DELETED`              | It is deleted                                     | —                                           |

The person's name, the contact, the reason and the notes are never in `changes`: they are
personal data, and only a full purge by an administrator removes them from the log. If writing
the entry fails, the change stays saved and the app says it could not be added to the history.
`createdByName` stays in the record for the agenda, but the log is what proves who did what.

A request from the public link has no `CREATED` entry: a visitor has no session that can write
to the log. Its history starts with whoever confirms, cancels or edits it.

## Public view: request an appointment

The app also has a screen for people without an account, opened from a link the organization
shares: **Request an appointment** (`/public/booking`). For it to exist, the view is declared in
the Panel Admin, in the app's **Public views** section, with this declaration:

```json
{
  "key": "booking",
  "name": "Request an appointment",
  "description": "Lets anyone with the link ask for an appointment. It arrives as pending.",
  "route": "/public/booking",
  "permissions": {
    "create": [
      {
        "model": "appointment",
        "fields": ["contactName", "date", "time", "durationMinutes", "reason", "publicRequest"],
        "returnFields": ["date", "time"]
      }
    ]
  }
}
```

- `create.fields` are the only keys a visitor can write. `status`, `notes` and the rest are
  dropped by the platform even if they are sent: a visitor cannot confirm their own
  appointment. That is the other reason `status` is not required.
- `startsAt` is not in `create.fields` either: without a start, a request stays out of the
  agenda's queries and counts until someone handles it. The visitor sends `publicRequest: true`
  instead, and the agenda finds the requests with `publicRequest eq true` (a query cannot ask for
  a missing `status`). They show above the agenda, in **Requests from the link**, with three
  actions: confirm it, review it in the form, or reject it (cancelled). Each one is a save, which
  writes `status` and `startsAt` and clears `publicRequest` (`handled` in `useAppointments.ts`),
  so the appointment enters the agenda. A visitor can only set `publicRequest` on their own
  request: clearing it would only hide that request.
- `returnFields` is what the platform answers after creating the record: here, the day and time
  shown in the confirmation. Never the id or the rest of the record.
- To let visitors follow their request, add `"trackingFields": ["date", "time", "status"]` to the
  `create` entry: they are the fields they can look up later, with their current value. Then show
  the address from `trackingUrl` in the confirmation (see the README).
- The view has no `read` or `count`: a visitor cannot see the agenda.
- Each organization turns the view on and creates its links in **Settings → Applications → the
  app → Public views**. A view starts turned off. Changing its `permissions`
  (`returnFields` and `trackingFields` included) or `linkFields` in a new version turns it off
  again everywhere, so change them only when needed.
- To give every request from a link a fixed value (a branch, a campaign), add a property to the
  schema and declare it in `linkFields`, for example
  `"linkFields": [{ "key": "campaign", "label": "Campaign" }]`. Each link then fills it in and
  the visitor never sees or changes it. A `linkFields` key can never be in `create.fields`.

## When you change the model

The `Appointment` type in `src/features/appointments/types.ts` mirrors this schema. When you
add, remove or rename a field, update all three places: the declaration in ConsulPoint, this
file and the type. Keep `enum` and `oneOf` in step when a value changes. If the public view
writes that field, update its declaration and `BookingRequest` too.
