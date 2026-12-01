/** E3 is a paired itinerary-choice study, independent of the app's direct-driving allowance. */
export const E3_STORAGE_KEY = 'paratransit-pool:e3:v1'
export const E3_PROTOCOL = 'E3-v1' as const
export type E3Mode = 'rehearsal' | 'formal'
export type E3EventType = 'accept_selected' | 'confirmation_back' | 'accept_confirmed' | 'keep_selected' | 'stopped'
export interface E3Scenario {
  from: string; to: string; date: string
  currentPickup: string; currentArrival: string; requiredArrival: string
  extraMinutes: number
  mobility: 'none' | 'walker' | 'wheelchair'
  companions: number; serviceAnimal: boolean
  entrance: string; instructions: string; notes: string
}
export interface E3Setup {
  participantId: string; mode: E3Mode
  eligible: boolean; independentRecruit: boolean; itineraryVerified: boolean; researchAcknowledged: boolean
  scenario: E3Scenario
}
export interface E3Event { type: E3EventType; at: number }
export interface E3Session extends E3Setup {
  version: 1; id: string; startedAt: number; endedAt?: number; selectedAt?: number; confirmedAt?: number
  stage: 'compare' | 'confirm' | 'finished'
  outcome: 'in_progress' | 'accepted' | 'kept' | 'stopped'
  events: E3Event[]
}
export type E3Errors = Record<string, string>
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const isTime = (value: unknown): value is string => typeof value === 'string' && TIME.test(value)
const minute = (value: string) => isTime(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN
const hhmm = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
function realDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(value + 'T12:00:00Z')
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value
}
const boundedText = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
const participantKey = (id: string) => id.trim().toUpperCase()
const validTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 8.64e15

export function defaultSetup(date?: string): E3Setup {
  const tomorrow = new Date(); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  return {
    participantId: 'TEST-01', mode: 'rehearsal', eligible: false, independentRecruit: false,
    itineraryVerified: false, researchAcknowledged: false,
    scenario: {
      from: 'Roosevelt Island Senior Center', to: 'Weill Cornell Medical Center',
      date: realDate(date) ? date : tomorrow.toISOString().slice(0, 10),
      currentPickup: '08:20', currentArrival: '09:00', requiredArrival: '09:00', extraMinutes: 8,
      mobility: 'walker', companions: 0, serviceAnimal: false, entrance: 'Main entrance', instructions: '', notes: '',
    },
  }
}

/** Validate before freezing. No implicit repair of arrival, accessibility or delay. */
export function validateSetup(setup: E3Setup): E3Errors {
  const errors: E3Errors = {}
  if (!setup || typeof setup !== 'object') return { setup: 'Set up a participant and itinerary first.' }
  if (typeof setup.participantId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(setup.participantId.trim())) errors.participantId = 'Use an anonymous ID with letters, numbers, hyphens or underscores (up to 40 characters).'
  if (setup.mode !== 'rehearsal' && setup.mode !== 'formal') errors.mode = 'Choose rehearsal or formal testing.'
  for (const field of ['eligible', 'independentRecruit', 'itineraryVerified', 'researchAcknowledged'] as const) {
    if (typeof setup[field] !== 'boolean') errors[field] = 'Confirm this setting.'
  }
  if (!setup.researchAcknowledged) errors.researchAcknowledged = 'The participant must acknowledge the research information before starting.'
  if (setup.mode === 'formal') {
    if (!setup.eligible) errors.eligible = 'Formal testing requires a target AAR rider.'
    if (!setup.independentRecruit) errors.independentRecruit = 'Recruit outside the project team; friends and classmates are rehearsal only.'
    if (!setup.itineraryVerified) errors.itineraryVerified = 'Verify this participant’s current itinerary, required arrival and travel needs.'
  }
  const s = setup.scenario
  if (!s || typeof s !== 'object') return { ...errors, scenario: 'Enter the current itinerary.' }
  for (const key of ['from', 'to'] as const) if (!boundedText(s[key], 240) || !s[key].trim()) errors[`scenario.${key}`] = 'Enter a place name (up to 240 characters).'
  if (typeof s.from === 'string' && typeof s.to === 'string' && s.from.trim().toLowerCase() === s.to.trim().toLowerCase()) errors['scenario.to'] = 'Choose a different destination.'
  if (!realDate(s.date)) errors['scenario.date'] = 'Choose a real trip date.'
  for (const key of ['currentPickup', 'currentArrival', 'requiredArrival'] as const) if (!isTime(s[key])) errors[`scenario.${key}`] = 'Choose a valid time.'
  if (!Number.isInteger(s.extraMinutes) || s.extraMinutes < 0 || s.extraMinutes > 10) errors['scenario.extraMinutes'] = 'Additional travel time must be a whole number from 0 to 10 minutes.'
  if (isTime(s.currentPickup) && isTime(s.currentArrival) && minute(s.currentArrival) <= minute(s.currentPickup)) errors['scenario.currentArrival'] = 'Arrival must be after pickup on the same day.'
  if (isTime(s.currentArrival) && isTime(s.requiredArrival) && minute(s.currentArrival) > minute(s.requiredArrival)) errors['scenario.requiredArrival'] = 'Both options must arrive by the required arrival time.'
  if (isTime(s.currentPickup) && Number.isInteger(s.extraMinutes) && minute(s.currentPickup) < s.extraMinutes) errors['scenario.currentPickup'] = 'The earlier optimized pickup must remain on the same date. Choose a later pickup.'
  if (!['none', 'walker', 'wheelchair'].includes(s.mobility)) errors['scenario.mobility'] = 'Choose mobility support.'
  if (!Number.isInteger(s.companions) || s.companions < 0 || s.companions > 4) errors['scenario.companions'] = 'Companions must be a whole number from 0 to 4.'
  if (typeof s.serviceAnimal !== 'boolean') errors['scenario.serviceAnimal'] = 'Choose whether a service animal is traveling.'
  for (const [key, max] of [['entrance', 240], ['instructions', 600], ['notes', 600]] as const) if (!boundedText(s[key], max)) errors[`scenario.${key}`] = `Use no more than ${max} characters.`
  return errors
}

export function itineraryFor(scenario: E3Scenario) {
  const currentMinutes = minute(scenario.currentArrival) - minute(scenario.currentPickup)
  return {
    currentPickup: scenario.currentPickup,
    optimizedPickup: hhmm(minute(scenario.currentPickup) - scenario.extraMinutes),
    arrival: scenario.currentArrival, requiredArrival: scenario.requiredArrival,
    currentMinutes, optimizedMinutes: currentMinutes + scenario.extraMinutes, extraMinutes: scenario.extraMinutes,
  }
}

function freezeSession(session: E3Session): E3Session {
  Object.freeze(session.scenario)
  session.events.forEach(Object.freeze)
  Object.freeze(session.events)
  return Object.freeze(session)
}
function validFormal(session: E3Session) {
  return session.mode === 'formal' && Object.keys(validateSetup(session)).length === 0
}
function selectedFormal(sessions: E3Session[]) {
  const seen = new Set<string>()
  return sessions.filter(validFormal).sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id)).filter((s) => {
    const key = participantKey(s.participantId)
    if (seen.has(key)) return false
    seen.add(key); return true
  }).slice(0, 5)
}

export function createSession(setup: E3Setup, existingSessions: E3Session[] = [], now = Date.now()): E3Session {
  const errors = validateSetup(setup)
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0])
  if (!validTimestamp(now)) throw new Error('Invalid session start time.')
  if (setup.mode === 'formal') {
    if (existingSessions.some((s) => validFormal(s) && participantKey(s.participantId) === participantKey(setup.participantId))) throw new Error('This participant already has a formal session. Resume that session instead.')
    if (selectedFormal(existingSessions).length >= 5) throw new Error('The five formal participant slots are already filled. Export and review this study before starting another.')
  }
  const id = `e3-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return freezeSession({
    version: 1, id, participantId: setup.participantId.trim(), mode: setup.mode,
    eligible: setup.eligible, independentRecruit: setup.independentRecruit,
    itineraryVerified: setup.itineraryVerified, researchAcknowledged: setup.researchAcknowledged,
    scenario: { ...setup.scenario, from: setup.scenario.from.trim(), to: setup.scenario.to.trim() },
    startedAt: now, stage: 'compare', outcome: 'in_progress', events: [],
  })
}

/** Final choices cannot be edited. Selecting Accept alone never counts as acceptance. */
export function applyEvent(session: E3Session, type: E3EventType, now = Date.now()): E3Session {
  if (session.stage === 'finished') return session
  if (!validTimestamp(now) || now < (session.events.at(-1)?.at ?? session.startedAt)) throw new Error('Event time must not precede the session or its previous event.')
  let patch: Partial<E3Session>
  switch (type) {
    case 'accept_selected': if (session.stage !== 'compare') return session; patch = { stage: 'confirm', selectedAt: now }; break
    case 'confirmation_back': if (session.stage !== 'confirm') return session; patch = { stage: 'compare' }; break
    case 'accept_confirmed': if (session.stage !== 'confirm') return session; patch = { stage: 'finished', outcome: 'accepted', confirmedAt: now, endedAt: now }; break
    case 'keep_selected': if (session.stage !== 'compare') return session; patch = { stage: 'finished', outcome: 'kept', endedAt: now }; break
    case 'stopped': patch = { stage: 'finished', outcome: 'stopped', endedAt: now }; break
    default: return session
  }
  return freezeSession({ ...session, ...patch, scenario: { ...session.scenario }, events: [...session.events, { type, at: now }] })
}

export function summarize(sessions: E3Session[]) {
  const formal = selectedFormal(sessions)
  const acceptedCount = formal.filter((s) => s.outcome === 'accepted' && !!s.events.find((e) => e.type === 'accept_confirmed')).length
  const completedCount = formal.filter((s) => s.stage === 'finished').length
  const formalCount = formal.length
  const status: 'not_started' | 'in_progress' | 'supported' | 'below_threshold' = !formalCount ? 'not_started' : formalCount < 5 || completedCount < 5 ? 'in_progress' : acceptedCount >= 3 ? 'supported' : 'below_threshold'
  return { formalCount, completedCount, acceptedCount, pendingCount: formalCount - completedCount, rehearsalCount: sessions.filter((s) => s.mode === 'rehearsal').length, target: 5 as const, threshold: 3 as const, rate: acceptedCount / 5, status }
}

/** Rebuild state from validated event history, not user-editable stored outcome fields. */
export function parseSessions(raw: string | null): E3Session[] {
  if (!raw) return []
  try {
    const envelope = JSON.parse(raw)
    if (envelope?.version !== 1 || !Array.isArray(envelope.sessions)) return []
    const out: E3Session[] = [], ids = new Set<string>()
    for (const value of envelope.sessions) {
      if (!value || typeof value !== 'object' || value.version !== 1 || typeof value.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value.id) || ids.has(value.id)) continue
      if (!validTimestamp(value.startedAt) || Object.keys(validateSetup(value)).length || !Array.isArray(value.events) || value.events.length > 1000) continue
      let rebuilt = createSession(value, [], value.startedAt)
      rebuilt = freezeSession({ ...rebuilt, id: value.id, scenario: { ...rebuilt.scenario }, events: [] })
      let okay = true
      for (const event of value.events) {
        if (!event || typeof event !== 'object' || !validTimestamp(event.at) || event.at < (rebuilt.events.at(-1)?.at ?? rebuilt.startedAt)) { okay = false; break }
        const next = applyEvent(rebuilt, event.type, event.at)
        if (next === rebuilt) { okay = false; break }
        rebuilt = next
      }
      if (okay) { out.push(rebuilt); ids.add(rebuilt.id) }
    }
    return out
  } catch { return [] }
}
export const serializeSessions = (sessions: E3Session[]) => JSON.stringify({ version: 1, sessions })

function csvCell(value: unknown) {
  let s = String(value ?? '')
  if (/^[\s]*[=+@-]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}
/** Export evidence without pickup addresses, accessibility descriptions or other free-text needs. */
export function exportCsv(sessions: E3Session[]): string {
  const included = new Set(selectedFormal(sessions).map((s) => s.id))
  const headers = ['protocol','session_id','participant_id','mode','included_in_primary','target_aar_rider','independent_recruit','current_itinerary_verified','research_acknowledged','trip_date','current_pickup','optimized_pickup','arrival_both_options','required_arrival','current_minutes','optimized_minutes','extra_minutes','stage','outcome','accept_and_confirm','started_at_utc','accept_selected_at_utc','confirmed_at_utc','ended_at_utc','event_history']
  const iso = (n: number | undefined) => n === undefined ? '' : new Date(n).toISOString()
  const rows = sessions.map((s) => {
    const i = itineraryFor(s.scenario)
    return [E3_PROTOCOL,s.id,s.participantId,s.mode,included.has(s.id),s.eligible,s.independentRecruit,s.itineraryVerified,s.researchAcknowledged,s.scenario.date,i.currentPickup,i.optimizedPickup,i.arrival,i.requiredArrival,i.currentMinutes,i.optimizedMinutes,i.extraMinutes,s.stage,s.outcome,s.outcome === 'accepted' && !!s.events.find((e) => e.type === 'accept_confirmed'),iso(s.startedAt),iso(s.selectedAt),iso(s.confirmedAt),iso(s.endedAt),s.events.map((e) => `${e.type}@${iso(e.at)}`).join('; ')]
  })
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}
