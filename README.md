# ConsulPoint embedded app starter

[![CI](https://github.com/akui-solutions/consul-point-app-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/akui-solutions/consul-point-app-starter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Use this template](https://img.shields.io/badge/use%20this-template-0f766e.svg)](https://github.com/akui-solutions/consul-point-app-starter/generate)

A small, complete sample of an embedded app for ConsulPoint, meant as a starting point.
It is an **appointment scheduler**: it books an appointment for a contact, confirms or cancels
it, and prepares the confirmation message for the conversation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/agenda-dark.png" />
  <img src="docs/images/agenda-light.png" alt="The appointment agenda: upcoming appointments grouped by day, each with its time, contact, reason and status" width="640" />
</picture>

It is useful for two things:

- **Seeing how an app integrates** with ConsulPoint, in real, commented code.
- **Starting your own**: press **Use this template**, replace the sample feature with the one
  you need and keep the base.

## A quick look

| Booking, with contact suggestions                                                                                               | Actions with a name                                                                                                                                               | In a conversation's side panel                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/images/form.png" alt="The new appointment form suggesting two contacts that match what was typed" width="260" /> | <img src="docs/images/menu.png" alt="The actions menu of an appointment: insert confirmation, view contact, add to calendar, edit, cancel, delete" width="260" /> | <img src="docs/images/panel.png" alt="The agenda in dark theme at the width of a conversation side panel" width="170" /> |

Every screenshot comes from demo mode: the people and appointments in them are invented.

## How it fits together

```mermaid
sequenceDiagram
    participant P as ConsulPoint
    participant A as App (this repo)
    participant S as ConsulPoint API
    P->>A: Context: language, theme, session
    A->>S: Requests carrying the session
    S-->>A: Its own records, contacts
    A->>P: Messages: insert text, open a page, open a link
    Note over P,A: When the session expires, the app asks for a new one and retries
```

The app is a static site shown inside ConsulPoint. It never sees the user's own session: it
gets a short-lived one of its own, and everything it stores or reads goes through the API.

## See it in a minute

No account is needed. Demo mode works offline, with invented data that lives in memory until
the page reloads.

```bash
yarn install
yarn dev:mock
```

Open the address the terminal prints. To try the variants, add parameters to the address:
`?theme=dark`, `?language=en`. To see the public screen a visitor opens from a link, add
`?publicRoute=/public/booking`.

It also works with `pnpm`. Requires Node.js 20 or later.

## What it shows

| What the app does                                | What it teaches                                                      | Where it lives                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Opens in the user's language and theme           | Reading the context the platform hands over                          | `src/config/index.ts`, `src/App.tsx`                                 |
| Records who booked each appointment              | Getting the user's verified identity                                 | `src/services/session.ts`                                            |
| Saves, edits and deletes appointments            | Keeping records of its own in a data model                           | `src/services/modelApi.ts`, `MODELS.md`                              |
| Lists upcoming and past days, page by page       | Asking the platform for filtered, sorted pages of records            | `hooks/useAppointments.ts`                                           |
| Counts the appointments of each status           | Counting records without reading them                                | `hooks/useAppointments.ts`, `components/AgendaToolbar.tsx`           |
| Shows a booking the agent detected in the chat   | Records an agent fills from a conversation, and marking its values   | `hooks/useAssistantRequest.ts`, `components/AssistantRequest.tsx`    |
| Shows who did what to each appointment, and when | Writing and reading the platform activity log, without personal data | `src/services/activityLog.ts`, `components/ActivityHistory.tsx`      |
| Suggests contacts while booking                  | Reading the organization's data with a permission                    | `src/services/contactsService.ts`                                    |
| Books even without that permission               | Treating "no permission" as an unavailable feature, not an error     | `hooks/useContacts.ts`, `components/ContactPicker.tsx`               |
| Creates a contact from a name that is not one    | Asking the platform to open its own form, and waiting for the answer | `requestContactCreation` in `parentSync.ts`, `ContactPicker.tsx`     |
| Shows each contact's photo, or the initials      | Downloading images with the session, once per contact                | `src/services/contactImagesService.ts`, `ContactAvatar.tsx`          |
| Lets people without an account request one       | A public view: one screen, opened from a link, with limited data     | `src/features/appointments/public/`, `src/services/publicRuntime.ts` |
| Keeps working past half an hour                  | Renewing the session without reloading                               | `src/services/api.ts`, `src/services/sessionRefresh.ts`              |
| Inserts the confirmation into the message        | Writing in the open conversation                                     | `src/services/parentSync.ts`, `features/appointments/index.tsx`      |
| Opens the contact's page                         | Navigating to a screen of the platform                               | `src/services/parentSync.ts`                                         |
| Adds the appointment to an external calendar     | Opening a link in a new tab                                          | `components/AppointmentCard.tsx`                                     |
| Keeps your change when someone else saved first  | Reapplying a change on the latest version of a record                | `hooks/useAppointments.ts`, `saveChange` in `modelApi.ts`            |
| Says why a change was not saved                  | One message per error code, and the rejected fields in the form      | `utils/saveErrors.ts`, `components/AppointmentForm.tsx`              |
| Never leaves the screen blank                    | Loading, empty, error, session-ended and no-context states           | `src/components/`                                                    |

Paths starting with `hooks/` and `components/` are inside `src/features/appointments/`.

## Public views

An app installed from the Store can offer screens to people without an account, such as a
form. The organization turns each one on and shares links to it; whoever opens a link sees only
that screen, full size, with no ConsulPoint around it.

- **How the app knows.** The context then carries `publicView`
  (`{ key, route, params, trackingUrlBase }`), read by `getConfig()` as
  `config.publicView`. `App.tsx` shows the screen of `publicView.route` instead of the agenda.
  `params` comes from the link's address: use it to preselect something, never to decide what is
  read or written.
- **What it can do.** Only what the view declares (see [`MODELS.md`](MODELS.md)): it calls
  `publicRuntime` (`/mini-app-public-runtime/...`), never `modelApi`, and there is no user, so
  `getSessionUser` returns no one without asking.
- **The session.** It lasts 30 minutes and is renewed as in the platform, by `sessionFetch`. A
  `404` means the link no longer works: say so and do not retry.
- **Limits.** Each visitor has a number of submissions and reads, and every attempt counts, even
  a refused one. A `429` says how long to wait (`isRateLimited`, `retryAfterSeconds`): block the
  action until then and keep what was typed. A `413` (`isTooLarge`) means it is too long.
- **Tracking (optional, not used here).** If the view declares `trackingFields`, `create` also
  answers `_trackingCode`: show `trackingUrl(code)` as text to copy, and the visitor can follow
  their request on a ConsulPoint page.
- **No platform around it.** There is no conversation, no ConsulPoint page to open and no way
  to open other windows: `parentSync` and `openExternalUrl` do nothing useful there.
- **What a visitor sends waits for a person.** A request arrives without a status (a visitor
  cannot confirm their own appointment) and without a start, so it stays out of the agenda. The
  agenda lists the pending ones above it, found by `publicRequest`, and they enter it once
  someone confirms, reviews or rejects them (`components/PublicRequests.tsx`). To try it,
  `yarn dev:mock` starts with two of them.

## Structure

```
src/
  config/        Platform context and demo mode
  services/      API calls, session, messages to the platform and invented data
  components/    Shared states: loading, empty, error
  i18n/          Common texts in Spanish and English
  styles/        Colors and fonts, light and dark
  features/
    appointments/   The sample feature: the part you replace with your own
```

## Commands

| Command         | What for                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------- |
| `yarn dev:mock` | Offline demo, with invented data                                                            |
| `yarn dev`      | Development against a real environment (values in `.env.local`, copied from `.env.example`) |
| `yarn test`     | Tests                                                                                       |
| `yarn lint`     | Lint                                                                                        |
| `yarn format`   | Format the code with Prettier (`yarn format:check` only checks)                             |
| `yarn build`    | Type check and build                                                                        |
| `yarn package`  | Builds the `.zip` file that is uploaded to ConsulPoint                                      |

## Publishing it in ConsulPoint

1. Run `yarn package`. It writes `consul-point-app-starter.zip`, with `index.html` at its root.
2. In ConsulPoint, create an app of type **Extension** and upload the file as its first version.
3. In the **Models** tab, create the `appointment` model with the settings and the schema in
   [`MODELS.md`](MODELS.md).
4. In the **Permissions** tab, grant read access to **Contacts**. This is optional: without it
   the app works the same, the person's name is typed by hand and no photos are shown. The app
   never writes contacts: "Crear contacto" opens the platform's own form, which saves with the
   permissions of the person using it.
5. Open the app from the applications menu or from the side panel of a conversation.

Each step is covered in detail in the
[Aplicaciones integradas](https://docs.consulpoint.com/aplicaciones-integradas) section of the
ConsulPoint documentation (in Spanish).

## Making it your own

1. **Name.** Change `consul-point-app-starter` in `package.json` (the `name` field and the
   `.zip` name in the `package` script), the default id in `src/config/index.ts` and the title
   in `index.html`.
2. **Feature.** Replace `src/features/appointments/` with yours. Keep the shape: types, texts in
   `i18n/`, logic in `hooks/` and screen in `components/`.
3. **Data.** Define your models in `MODELS.md` and replace the invented data in
   `src/services/mockData.ts` and `src/services/mockApi.ts`.
4. **Look.** Colors and fonts are in `src/styles/tokens.css`; the font is loaded in
   `index.html`. The base borrows the platform's typeface, neutrals and corner radius so the
   app reads as part of it; change the accent before anything else.
5. **Messages to the platform.** In `src/services/parentSync.ts`, keep only the ones you use.

## Rules worth keeping

The base already follows them. Keep them in mind as you change it:

- **The context is read in one place**, `getConfig()`. No component reads
  `window.MINI_APP_PARAMS` directly.
- **Every API call goes through `sessionFetch`**, which adds the credentials and renews the
  session when it expires.
- **The session is never stored** in the browser, in the address or in the HTML, and never
  written to the console.
- **Browser storage is for interface preferences only.** Data that must be kept or protected
  is stored in the platform.
- **External links open through `openExternalUrl`**; inside the platform the app cannot open
  windows by itself.
- **A public view sees only what it declares.** Its screens call `publicRuntime`, list in
  `create.fields` exactly what they send, and never rely on the link's `params` for access.
- **Do not set `base` in `vite.config.ts`**, and use `HashRouter` if you add more screens: the
  app is served from a single address.
- **`sessionRefresh.ts` is used as is.** Its tests, and those of `parentSync.ts`, pin how the
  app talks to the platform: if a change breaks them, the change is the problem.
- **No header or reload button of its own.** The platform already shows the app's name and the
  reload action.
- **Every visible text exists in Spanish and English**, in the `i18n/` files.
- **Records go back without the keys the server owns.** A record is read with `_id`, `_rev`,
  `tenantId`, `createdAt`, `updatedAt` and sometimes `assistantMeta` or `publicOrigin`.
  `modelApi` sends it through `toData`, which removes them: a strict model rejects a record
  sent back with `createdAt` or `updatedAt` (422).
- **An edit is a change, not a copy.** `saveChange` applies the user's change to the latest
  version of the record; if someone else saved first, it reads the record again and reapplies
  only what the user changed. Clearing a field sends `null`: a field left out keeps its value.
- **The platform filters, sorts and counts.** A list in a given order is a `query` with `where`
  and `sort`, read a page at a time: a page shorter than the limit is the last one, even though
  a bookmark comes back (`isLastPage`). `sort` takes one field, so the agenda stores when each
  appointment starts in a single UTC field, `startsAt`, written on every save. Counts use
  `count`, which stops at 10,000: with `capped` it shows "more than 10,000", never the number.
- **A record the agent filled may be incomplete.** With `assistantWrite`, an agent creates a
  record with only what it detected, so required fields may be missing. Show it, mark the values
  it wrote (from `assistantMeta`, which only the server writes and the app never sends) and let
  a person complete it before saving. See "What agents may read and write" in `MODELS.md`.
- **History goes to the activity log, after the save.** The platform stamps who and when, and
  nobody can edit an entry, so it is the proof a field of the record (`createdByName`) cannot be.
  Log only after the change is saved, keep personal data out of `changes`, and never undo a save
  because its entry failed: say so instead.
- **Failures are told apart by `code`, never by status or message.** `MODEL_ERROR` lists the
  codes. The two `409`s mean different things: `MINI_APP_RECORD_CONFLICT` is someone saving
  first; `MODEL_SCHEMA_UNUSABLE` is a broken model declaration, which is never retried and whose
  details are not shown to the user. A `404` means the record is gone or the user may no longer
  see it, a `403` with `MINI_APP_RECORD_ACCESS_DENIED` that the values are not the user's, and a
  `422` names the rejected fields in `errors[]`. The server's message is in English and never
  shown.
- **Contacts are created by the platform, not by the app.** A mini app cannot write to
  Contacts directly: `requestContactCreation` sends `CREATE_CONTACT` with the typed name and
  matches every answer by its `requestId`. `opened` comes right away and then the app waits as
  long as the user needs; with no answer in 2 seconds the platform cannot open the form, and the
  app says to create the contact in Contacts. A refusal (`forbidden`, `busy`, `invalid`) is told
  to the user, and a cancelled form says nothing.
- **Photos are downloaded, never linked.** An `<img src>` cannot send the session, so
  `contactImagesService` fetches `/contacts/:id/image` with `sessionFetch` and shows a blob URL.
  Only contacts whose listing has an `image` are asked for, each once per session, sharing a
  download in progress. Initials are shown first and stay when there is no image (`204`, `403`,
  `404`, or a type that is not an image); a network failure is not remembered, so a later screen
  can try again.
- **Pack resources are looked up, not stored.** If the app came with folders, micro-agents or
  data schemas from its catalog pack, `findPackResource(type, packResourceId?)` in
  `src/services/packResources.ts` returns their current id, asked once per session. When it
  returns `null`, let the user pick the resource instead.

A workflow in `.github/workflows/ci.yml` runs lint, format check, tests and build on every pull
request.

## License

[MIT](LICENSE).
