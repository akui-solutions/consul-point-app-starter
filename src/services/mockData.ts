// Everything here is invented for the offline demo. Never paste real people,
// companies or records into this file: the repository is public.

interface MockContact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  // Some demo people have a photo, drawn by the mock as an invented figure.
  hasImage?: boolean;
}

export const mockContacts: MockContact[] = [
  {
    id: 'contact-01',
    firstName: 'Lucía',
    lastName: 'Paredes Soto',
    email: 'lucia.paredes@example.com',
    hasImage: true,
  },
  { id: 'contact-02', firstName: 'Mateo', lastName: 'Rivas León', email: 'mateo.rivas@example.com' },
  {
    id: 'contact-03',
    firstName: 'Valentina',
    lastName: 'Ortega Ruiz',
    email: 'valentina.ortega@example.com',
    hasImage: true,
  },
  { id: 'contact-04', firstName: 'Julián', lastName: 'Cárdenas Mora', email: 'julian.cardenas@example.com' },
  { id: 'contact-05', firstName: 'Renata', lastName: 'Salinas Vega', email: 'renata.salinas@example.com' },
  {
    id: 'contact-06',
    firstName: 'Tomás',
    lastName: 'Herrera Díaz',
    email: 'tomas.herrera@example.com',
    hasImage: true,
  },
  { id: 'contact-07', firstName: 'Camila', lastName: 'Núñez Prado', email: 'camila.nunez@example.com' },
  { id: 'contact-08', firstName: 'Emilio', lastName: 'Fuentes Lara', email: 'emilio.fuentes@example.com' },
];

type Text = { es: string; en: string };

interface MockAppointmentSeed {
  dayOffset: number;
  time: string;
  durationMinutes: number;
  contact: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  reason: Text;
  notes?: Text;
  // The agent filled in the reason from the conversation.
  reasonByAgent?: boolean;
}

const seeds: MockAppointmentSeed[] = [
  {
    dayOffset: -6,
    time: '10:00',
    durationMinutes: 30,
    contact: 3,
    status: 'confirmed',
    reason: { es: 'Primera consulta', en: 'First consultation' },
  },
  {
    dayOffset: -2,
    time: '16:30',
    durationMinutes: 45,
    contact: 5,
    status: 'cancelled',
    reason: { es: 'Revisión de documentos', en: 'Document review' },
    notes: { es: 'Pidió reprogramar para el próximo mes.', en: 'Asked to reschedule for next month.' },
  },
  {
    dayOffset: 0,
    time: '09:00',
    durationMinutes: 30,
    contact: 0,
    status: 'confirmed',
    reason: { es: 'Seguimiento', en: 'Follow-up' },
  },
  {
    dayOffset: 0,
    time: '23:30',
    durationMinutes: 15,
    contact: 1,
    status: 'pending',
    reason: { es: 'Llamada de cierre', en: 'Closing call' },
  },
  {
    dayOffset: 1,
    time: '11:15',
    durationMinutes: 60,
    contact: 2,
    status: 'pending',
    reason: { es: 'Asesoría inicial', en: 'Initial advice session' },
    reasonByAgent: true,
    notes: { es: 'Prefiere videollamada.', en: 'Prefers a video call.' },
  },
  {
    dayOffset: 3,
    time: '15:00',
    durationMinutes: 30,
    contact: 6,
    status: 'confirmed',
    reason: { es: 'Entrega de resultados', en: 'Results handover' },
  },
  {
    dayOffset: 3,
    time: '17:00',
    durationMinutes: 45,
    contact: 4,
    status: 'pending',
    reason: { es: 'Renovación de servicio', en: 'Service renewal' },
  },
  {
    dayOffset: 8,
    time: '08:30',
    durationMinutes: 90,
    contact: 7,
    status: 'pending',
    reason: { es: 'Taller de bienvenida', en: 'Welcome workshop' },
  },
];

export const mockUserName = (language: string): string => (language === 'en' ? 'Demo User' : 'Usuario Demo');

function isoDay(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The instant the appointment starts, in UTC: what the agenda queries and sorts by.
function startsAt(offset: number, time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

function isoInstant(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString();
}

// The conversation `yarn dev:mock` opens the app next to (VITE_DEV_CHAT_ID).
export const MOCK_CHAT_ID = 'demo-chat';

// What the platform writes in `assistantMeta` when the agent fills a field.
function agentMark(minutesAgo: number) {
  return {
    chatId: MOCK_CHAT_ID,
    promptTemplateId: 'demo-agent',
    at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  };
}

// A booking the agent detected in the demo conversation and nobody has
// reviewed yet: no time, status or start, and a person who is not in Contacts.
function buildAgentRequest(lang: 'es' | 'en'): Record<string, unknown> {
  const mark = agentMark(25);
  return {
    _id: `assistant-demo-model-${MOCK_CHAT_ID}`,
    _rev: '1-demo',
    requestChatId: MOCK_CHAT_ID,
    contactName: 'Daniela Soler Ibáñez',
    date: isoDay(2),
    durationMinutes: 45,
    reason: lang === 'en' ? 'Quote for a renovation' : 'Presupuesto de una reforma',
    tenantId: 'demo-org',
    createdAt: mark.at,
    assistantMeta: {
      createdByAssistant: true,
      fields: { contactName: mark, date: mark, durationMinutes: mark, reason: mark },
    },
  };
}

// Requests visitors sent from the public link that nobody has handled yet: no
// status and no start, as the public view stores them.
function buildLinkRequests(lang: 'es' | 'en'): Record<string, unknown>[] {
  const requests = [
    {
      name: 'Irene Castaño Vidal',
      day: 1,
      time: '12:30',
      reason: { es: 'Primera consulta', en: 'First consultation' },
    },
    { name: 'Hugo Benítez Roca', day: 4, time: '09:00', reason: null },
  ];
  return requests.map((request, index) => ({
    _id: `link-request-${index + 1}`,
    _rev: '1-demo',
    contactName: request.name,
    date: isoDay(request.day),
    time: request.time,
    durationMinutes: 30,
    ...(request.reason ? { reason: request.reason[lang] } : {}),
    publicRequest: true,
    tenantId: 'demo-org',
    createdAt: isoInstant(-index),
    publicOrigin: { viewKey: 'booking', linkId: 'demo-link' },
  }));
}

// Dates are relative to today so the demo always has past, present and future.
export function buildMockAppointments(language: string): Record<string, unknown>[] {
  const lang = language === 'en' ? 'en' : 'es';
  const booked = seeds.map((seed, index) => {
    const contact = mockContacts[seed.contact];
    return {
      _id: `appointment-${index + 1}`,
      _rev: '1-demo',
      contactId: contact.id,
      contactName: `${contact.firstName} ${contact.lastName}`,
      date: isoDay(seed.dayOffset),
      time: seed.time,
      startsAt: startsAt(seed.dayOffset, seed.time),
      durationMinutes: seed.durationMinutes,
      status: seed.status,
      reason: seed.reason[lang],
      ...(seed.notes ? { notes: seed.notes[lang] } : {}),
      createdById: 'demo-user',
      createdByName: mockUserName(language),
      // Keys the platform adds to every record. The app reads them and never
      // sends them back (toData in modelApi.ts).
      tenantId: 'demo-org',
      createdAt: isoInstant(Math.min(seed.dayOffset, 0) - 7),
      ...(seed.status !== 'pending' ? { updatedAt: isoInstant(Math.min(seed.dayOffset, 0) - 1) } : {}),
      ...(seed.reasonByAgent ? { assistantMeta: { fields: { reason: agentMark(90) } } } : {}),
    };
  });
  return [...booked, buildAgentRequest(lang), ...buildLinkRequests(lang)];
}

// An invented colleague, so the demo history shows more than one person.
const mockColleague = 'Marta Gil Serrano';

interface MockActivitySeed {
  recordId: string;
  action: string;
  daysAgo: number;
  byColleague?: boolean;
  changes?: { field: string; before?: string | number | null; after?: string | number | null }[];
}

// Some history for the demo appointments, oldest first. Ids match
// buildMockAppointments. No personal data in `changes`, as in a real log.
const activitySeeds: MockActivitySeed[] = [
  {
    recordId: 'appointment-1',
    action: 'CREATED',
    daysAgo: 13,
    changes: [{ field: 'status', after: 'pending' }],
  },
  {
    recordId: 'appointment-1',
    action: 'STATUS_CHANGED',
    daysAgo: 7,
    byColleague: true,
    changes: [{ field: 'status', before: 'pending', after: 'confirmed' }],
  },
  {
    recordId: 'appointment-5',
    action: 'CREATED',
    daysAgo: 7,
    byColleague: true,
    changes: [{ field: 'status', after: 'pending' }],
  },
  {
    recordId: 'appointment-5',
    action: 'UPDATED',
    daysAgo: 2,
    changes: [{ field: 'time', before: '10:30', after: '11:15' }],
  },
];

export function buildMockActivity(language: string): Record<string, unknown>[] {
  return activitySeeds.map((seed, index) => ({
    id: `activity-${index + 1}`,
    modelName: 'appointment',
    recordId: seed.recordId,
    action: seed.action,
    changes: seed.changes ?? null,
    actorUserId: seed.byColleague ? 'demo-colleague' : 'demo-user',
    actorName: seed.byColleague ? mockColleague : mockUserName(language),
    createdAt: isoInstant(-seed.daysAgo),
  }));
}
