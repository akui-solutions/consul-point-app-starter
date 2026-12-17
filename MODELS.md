# Data models

This app stores its appointments in a model of its own. The model must be declared before the
app runs: in the Panel Admin (Mini Apps → this app → Models) for a Store app, or by the
organization in the app's **Models** tab for an app of its own. Models are not part of the zip.

> A model's `name` cannot change once it is created: it identifies the collection. Use it
> exactly as written here.

---

### `appointment` — Citas

An appointment booked for a contact: when it is, how long it lasts and what state it is in.

| Setting          | Value                                                              |
| ---------------- | ------------------------------------------------------------------ |
| `strict`         | `true` — a record that does not match the schema is rejected (422) |
| `accessField`    | none — every user of the app reaches every appointment             |
| `assistantQuery` | none                                                               |
| `assistantWrite` | none                                                               |
| History          | no                                                                 |

| Field             | Type               | Required | Notes                                                                       |
| ----------------- | ------------------ | -------- | --------------------------------------------------------------------------- |
| `contactName`     | string             | Yes      | The person's name, as shown in the agenda                                   |
| `contactId`       | string \| null     | No       | The contact's id, when it was picked from the contacts list                 |
| `date`            | string             | Yes      | Day, as `YYYY-MM-DD`                                                        |
| `time`            | string             | Yes      | Local time, as 24-hour `HH:mm`                                              |
| `startsAt`        | string (date-time) | No       | When it starts, as a UTC instant. Written by the app from `date` and `time` |
| `durationMinutes` | integer            | Yes      | Length in minutes                                                           |
| `status`          | string             | Yes      | `pending`, `confirmed` or `cancelled`                                       |
| `reason`          | string \| null     | No       | What the appointment is for                                                 |
| `notes`           | string \| null     | No       | Internal notes                                                              |
| `createdById`     | string             | No       | The user who booked it                                                      |
| `createdByName`   | string             | No       | That user's name at the time of booking                                     |
| `chatId`          | string             | No       | The conversation it was booked from, if any                                 |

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
  "required": ["contactName", "date", "time", "durationMinutes", "status"],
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
      "description": "Id of the contact in Contacts, when the person was picked from the list",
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
    "chatId": {
      "title": "Conversación",
      "description": "Id of the conversation the appointment was booked from",
      "type": "string"
    }
  }
}
```

## When you change the model

The `Appointment` type in `src/features/appointments/types.ts` mirrors this schema. When you
add, remove or rename a field, update all three places: the declaration in ConsulPoint, this
file and the type. Keep `enum` and `oneOf` in step when a value changes.
