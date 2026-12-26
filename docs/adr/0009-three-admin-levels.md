# ADR 0009: Three admin levels, one incident screen

## Status

Accepted. Supersedes [ADR 0007](0007-role-scope-mvp.md).

## Context

The admin app had five pages that each showed part of an incident, and only the
municipal admin could finish a job in it. Agency and provincial admins could sign
in, but most buttons were refused by the server or did nothing.

## Decision

Three levels, each with everything its job needs and nothing it cannot use:

| Level                                      | Sees                                              | Can do                                                                                            |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Agency admin (`agency_admin`)              | Requests from towns, and incidents its team is on | Say yes and send its own people, say no with a reason, replace or stop its teams , run its roster |
| Town admin (`municipal_admin`)             | Everything in one town                            | Check, send, ask agencies, join duplicates, close, reopen, warn the public, run the town's roster |
| Provincial admin (`provincial_superadmin`) | All 12 towns                                      | Everything a town can, in any town                                                                |

- Everything about one incident is on one screen. The next thing to do is always
  the blue button.
- Whoever runs the incident controls every team on it, including teams lent by
  another town or agency.
- Agencies never see the report itself. The request carries a copy of what they
  need, without the citizen's phone number.
- The town is told first. The province rings only when the town is late, except
  for a responder's SOS, which rings for both at once.
- A person always decides who is sent first. The app only suggests.
- A problem (a team or agency said no or did not answer, a call for backup)
  stays on every page until someone acts on it: sends another team, asks an
  agency, or says nobody else is needed (`markHandled`).
- An SOS stays open on the dispatch (`sosOpen`) until an admin says the responder
  is safe or has help (`answerSos`), even if the team was stopped meanwhile.
- Mistakes can be taken back: a report marked not real can be opened again
  (`reopenReport`) and a joined one separated (`separateReport`).
- `incidentHistory` names the staff behind each step. It never names citizens,
  and an agency gets only the lines about itself.
- When a reply is lost, the app says it does not know and looks the dispatch up by
  its idempotency key. It never guesses.

## Consequences

- One rule on the server (`functions/src/domains/dispatches/dispatch-scope.ts`)
  answers "may this admin touch this responder or team".
- `apps/admin-desktop/src/lib/incidents.ts` holds every rule the screens share
  (order, duplicates, who fits best) without Firebase, and
  `apps/admin-desktop/src/lib/troubles.ts` what counts as a problem and what rings.
- Functions must be deployed before the admin app: the app calls
  `requestAgencyHelp`, `declineAgencyHelp`, `reinstateResponder`, `answerSos`,
  `markHandled`, `separateReport`, `incidentHistory` and `officeSeen`.
- Dispatches made before this change carry no `sosOpen`. An SOS pressed before the
  deploy does not show in the new app, so deploy while none is open.
