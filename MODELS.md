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

| Field             | Type               | Required | Notes                                                                                                 |
| ----------------- | ------------------ | -------- | ----------------------------------------------------------------------------------------------------- |
| `contactName`     | string             | Yes      | The person's name, as shown in the agenda                                                             |
| `contactId`       | string \| null     | No       | The contact's id, when it was picked from the contacts list or created from the form                  |
| `date`            | string             | Yes      | Day, as `YYYY-MM-DD`                                                                                  |
| `time`            | string             | Yes      | Local time, as 24-hour `HH:mm`                                                                        |
| `startsAt`        | string (date-time) | No       | When it starts, as a UTC instant. Written by the app from `date` and `time`                           |
| `durationMinutes` | integer            | Yes      | Length in minutes                                                                                     |
| `status`          | string             | No       | `pending`, `confirmed` or `cancelled`. A record without it (one the agent created) reads as `pending` |
| `reason`          | string \| null     | No       | What the appointment is for                                                                           |
| `notes`           | string \| null     | No       | Internal notes                                                                                        |
| `createdById`     | string             | No       | The user who booked it                                                                                |
| `createdByName`   | string             | No       | That user's name at the time of booking                                                               |
| `chatId`          | string             | No       | The conversation it was booked from, if any                                                           |
| `requestChatId`   | string             | No       | The conversation where the agent detected the booking. Written only by the agent                      |

Queried and sorted by `startsAt` (the agenda's periods and order) and `status` (the filter and
the counts). `startsAt` is ISO 8601 in UTC, written with `toISOString()`, because the platform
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

## When you change the model

The `Appointment` type in `src/features/appointments/types.ts` mirrors this schema. When you
add, remove or rename a field, update all three places: the declaration in ConsulPoint, this
file and the type. Keep `enum` and `oneOf` in step when a value changes.
