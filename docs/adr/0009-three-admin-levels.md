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
| Agency admin (`agency_admin`)              | Requests from towns, and incidents its team is on | Say yes and send its own people, say no with a reason, replace or stop its teams, run its roster  |
| Town admin (`municipal_admin`)             | Everything in one town                            | Check, send, ask agencies, join duplicates, close, reopen, warn the public, run the town's roster |
| Provincial admin (`provincial_superadmin`) | All 12 towns                                      | Everything a town can, in any town                                                                |

- Everything about one incident is on one screen. The next thing to do is always
  the blue button.
- Whoever runs the incident controls every team on it, including teams lent by
  another town or agency.
- Agencies never see the report itself. The request carries a copy of what they
  need, without the citizen's phone number.
- The town is told first, and has five minutes before the province hears of it.
  The province hears at once when a responder presses SOS, when people are trapped
  or hurt, when nobody in the town has the app open, or when the province itself
  sent the person (`sentByProvince`).
- A person always decides who is sent first. The app only suggests.
- A problem (a team or agency said no or did not answer, a call for backup)
  stays on every page until someone acts on it: sends another team, asks an
  agency, or says nobody else is needed (`markHandled`).
- An agency is asked for someone else whenever its own person could not go, whoever
  sent them, and may then send another without a new request. It cannot see the
  other teams, so the server marks its dispatch (`movedOnAt`) once the town sent
  someone, asked again or closed the incident.
- Everyone who is sent has a dispatch of their own, also when they replace someone.
  The first dispatch stays, with `replacedBy`, so the record never credits one
  person with another's work.
- A dispatch carries the name and work number of the person sent (`person`), so the
  office in charge can call someone from another town or agency.
- Someone who did not answer is never said to have refused. The app names each
  person and what happened, and the line "did not answer in time" in the history is
  worked out from the deadline, not stored.
- A pin is not always where the people are: the citizen may be calling for someone
  else. Every copy of an incident says how far its pin can be trusted
  (`pin`: `exact`, `caller`, `town` or `disputed`) and gives the `landmark` in words. While in
  doubt the app shows no distances and never calls two reports the same.
  `setIncidentPlace` lets the town or province correct both. It never blocks sending.
  The landmark is never written on `reports`, which citizens can read.
- Only a person says that a pin is right: moving the map never ticks the box. The
  app asks before it saves a place far from the town. Every change keeps the place
  as it was (`before` on the `report_events` entry), and the last one can be put
  back, doubt included.
- An SOS stays open on the dispatch (`sosOpen`) until an admin says the responder
  is safe or has help (`answerSos`), even if the team was stopped meanwhile.
- Mistakes can be taken back: a report marked not real can be opened again
  (`reopenReport`) and a joined one separated (`separateReport`).
- Joining never hides danger. The report that stays keeps the worst that any
  caller said (`report_ops.joined`, by report, and `report_ops.ownPlace`), so
  separating gives back exactly what each one said. The highest count of people
  is kept; counts are never added up. `lifeSafetyFromOps` is the one reading of it.
- Joining never moves the pin by itself. "The same flood" can be a kilometre wide,
  and a neighbour's good pin is not where the trapped family is. When the pins
  disagree the app asks "Where are the people who need help?" (`placeFrom`).
  Without an answer the place is in doubt (`report_ops.placeDisputed`, pin
  `disputed`). The server has the same rule for an app that does not ask.
- When the facts or the place change while a team is going, the copy on their
  dispatch is written again, their phone is alerted, and the office is asked to
  call them (`dispatches.tell`) until someone presses "They know".
- Any place an incident ever had can be put back from its history.
- `incidentHistory` names the staff behind each step. It never names citizens,
  and an agency gets only the lines about itself.
- When a reply is lost, the app says it does not know and looks the dispatch up by
  its idempotency key. It never guesses.

### What the screen may say without a connection

- Nothing is called empty, calm or silent because data is missing. Only an answer
  from the server itself counts. Firestore's own empty answer after ten seconds
  without a line does not.
- The browser's "online" flag is not trusted: a router with power and no internet
  keeps it on. While the page is open, `useLine` asks the Firestore address for its
  front page every 30 seconds. Any answer will do, no document is read, so it costs
  no reads. After two misses the screen says that it may be old, and rings once.
- Someone whose time ran out while the line was down is "We do not know if X
  answered", never "did not answer".
- A report whose `report_ops` record has not arrived has no danger level, no pin and
  cannot be joined. It can be sent to.

### Accounts

- Everyone an office adds signs in with an email. Firebase sends them a link to
  choose their own password, so no admin ever knows one, and it costs nothing. The
  phone number is only for calling: the same person may use it for the citizen app,
  and Firebase allows a number on one sign-in only.
- A town and an agency manage their own responders. The province manages everybody,
  adds office accounts and agencies, and is the only one who moves people to another
  town (`updateAccount`, `saveAgency`, the Offices page).
- Nobody can pause, remove or reset their own account.
- `active_accounts` decides who has access now. A token that was given out before a
  pause stays good for up to an hour, so `adminCallable` reads this record too.
- Warning the public needs a sign-in with a code (TOTP). The app keeps asking an
  admin to set it up and never blocks: in an emergency they must still send help.
  It is set up by scanning, and "They lost their phone" takes it off.

### What the office can do for others

- Whoever calls, walks in or speaks on the radio gets the same incident as the
  citizen app makes (`logCall`), and a team without signal is moved along by the
  office (`updateTeam`). The history says who wrote it down.
- A town or the province corrects what an incident is (`correctIncident`). Every
  copy changes, and whoever is going gets a message.
- A warning can be ended (`endAlert`). Phones ring once more with what to do now. A
  warning for several towns is ended by the province.
- Every warning still rings every phone that has alerts on, and names its towns in
  the title. Ringing only the towns it is for means that the phone tells us its
  town, and the citizen app says that it never does.

- The record of a town (`municipalities/{id}`), which everybody can read, also keeps
  where people can go (`shelters`) and whom else they can call (`numbers`). Its
  office changes them with `changeTownHelp`, and both phone apps keep the last list
  for when there is no internet.
- What a warning is called, and whether phones treat it as an emergency, stands in
  one list for all apps and the server (`packages/shared-validators/src/warnings.ts`).

## Consequences

- One rule on the server (`functions/src/domains/dispatches/dispatch-scope.ts`)
  answers "may this admin touch this responder or team".
- `apps/admin-desktop/src/lib/incidents.ts` holds every rule the screens share
  (order, duplicates, who fits best) without Firebase, and
  `apps/admin-desktop/src/lib/troubles.ts` what counts as a problem and what rings.
- Functions must be deployed before the admin app: the app calls
  `requestAgencyHelp`, `declineAgencyHelp`, `withdrawAgencyHelp`, `reinstateResponder`, `answerSos`,
  `markHandled`, `separateReport`, `createUser`, `updateAccount`, `saveAgency`, `reinstateUser`, `logCall`,
  `correctIncident`, `updateTeam`, `endAlert`, `changeTownHelp`, `incidentHistory`, `setIncidentPlace` and
  `officeSeen`.
- A paused admin is refused by the Firestore rules at once: `isMuniAdmin`,
  `isAgencyAdmin` and `isSuperadmin` look at `active_accounts`. An admin without
  that record sees nothing, so check that every admin has one before these rules go
  out. Live locations (Realtime Database) and photos (Storage) still trust the
  sign-in, which lasts up to an hour.
- The responder app must go out first: it says "Someone else is going" to a person
  who was replaced. The old one does not know `superseded` and would not tell
  them to stop.
- Erasing a reporter's details also removes the landmark and the details about the
  people at risk from the copies on dispatches and agency requests.
  Every incident the report was ever joined into is found by `report_events.alsoAbout`
  and cleaned as well.
- Requests and dispatches made before this change carry no `pin` and show as exact,
  except that the responder app still warns when the reporter was not at the scene.
- Reports joined before this change add nothing to the one that stayed.
- Joining reports keeps the time of the first call (`firstReportedAt`). Reports
  joined before this change keep the time they had.
- Dispatches made before this change carry no `sosOpen`. An SOS pressed before the
  deploy does not show in the new app, so deploy while none is open.
