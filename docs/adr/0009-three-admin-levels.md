# ADR 0009: Three admin levels, one incident screen

## Status

Accepted. Supersedes [ADR 0007](0007-role-scope-mvp.md).

## Context

The admin app had five pages that each showed part of an incident, and only the
municipal admin could finish a job in it. Agency and provincial admins could sign
in, but most buttons were refused by the server or did nothing.

## Decision

Three levels, each with everything its job needs and nothing it cannot use:

| Level                                      | Sees                                              | Can do                                                                                                |
| ------------------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Agency admin (`agency_admin`)              | Requests from towns, and incidents its team is on | Say yes and send its own people, say no with a reason, replace or call back its teams, run its roster |
| Town admin (`municipal_admin`)             | Everything in one town                            | Check, send, ask agencies, join duplicates, close, reopen, warn the public, run the town's roster     |
| Provincial admin (`provincial_superadmin`) | All 12 towns                                      | Everything a town can, in any town                                                                    |

- Everything about one incident is on one screen. The next thing to do is always
  the blue button.
- Whoever runs the incident controls every team on it, including teams lent by
  another town or agency.
- Agencies never see the report itself. The request carries a copy of what they
  need, without the citizen's phone number.
- The town is told first. The province rings only when the town is late, except
  for a responder's SOS, which rings for both at once.
- A person always decides who is sent first. The app only suggests.

## Consequences

- One rule on the server (`functions/src/domains/dispatches/dispatch-scope.ts`)
  answers "may this admin touch this responder or team".
- `apps/admin-desktop/src/lib/incidents.ts` holds every rule the screens share
  (groups, order, what is stuck, what rings, who fits best) without Firebase.
- Functions must be deployed before the admin app: the app calls
  `requestAgencyHelp`, `declineAgencyHelp` and `reinstateResponder`.
