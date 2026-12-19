# Setu - idea writeup

Crash-to-care coordination for Indian roads: a crash alert that reaches the
nearest trauma-ready hospital with the victim's location, medical card and
injury level before the ambulance moves. This is a prototype; the numbers
below are targets, estimates or assumptions, each labelled.

## Theme

Theme 3 - Emergency Care that Saves Crash Victims (IIT Madras Road Safety
Hackathon 2027). The project addresses the emergency-care side of road safety:
the golden hour after a crash, not vehicle design or road engineering.

Mapping to the eight idea-submission points: Theme (here) · Problem definition
· Target road users and place · Solution · Novelty · Measurable outcome
(road safety impact) · Sourced evidence · Who deploys it + Rough cost
(feasibility).

## Problem definition

After a road crash, the delay that matters is not only ambulance travel - it
is the **handoff**: figuring out *who* is hurt, *where*, *how badly*, *which
hospital can take them*, and *what the crew needs to know before arrival*.
When the victim is unconscious there is no one who knows their blood group,
allergies or conditions; the caller is often a stranger who can only describe
a road; and the hospital learns about the patient when the ambulance reaches
its gate. The coordination gap is information and acceptance, and it is what
Setu targets - not diagnosis or treatment.

## Target road users and place

- **People in the crash:** two-wheeler riders and pillions (the largest death
  group in the MoRTH figures shown in the app), car occupants, pedestrians.
- **People who are not in the crash but are first on scene:** bystanders and
  other road users who must report without an account.
- **The care side:** the hospital receiving desk, the trauma team and the
  ambulance crew.
- **Place:** Indian national/state highways and urban intersections. The app's
  map spots (NH-48 etc.) are illustrative sample locations, not a real
  corridor.

## Solution

One loop with a human at every dangerous step: **detect** (phone motion:
impact + stop signature, or a bystander report) -> **hold** (20 s cancel) ->
**alert** (nearest trauma-ready hospital, with the medical card, coordinates
and people count) -> **handshake** (hospital accepts or passes; a silent
desk is passed automatically) -> **respond** (ambulance, bay prepared) ->
**learn** (drill log). The victim's card can travel before the patient, the
bystander flow treats unknown answers as critical, and the triage console
adds a two-stage severity prompt.

## Novelty

Not a new category: eCall-style automatic crash notification and 112 already
exist. What this prototype adds:

1. **The victim-authored card travels ahead of the patient**, consent-gated,
   with an opaque QR ID rather than a name.
2. **A hospital handshake with accept / pass / auto-pass** and bay
   preparation, instead of one-way notification.
3. **A no-account bystander flow** for the unknown patient (O- protocol,
   "Not sure" treated as critical).
4. **An evidence loop**: drill-only backend access, sample vs real runs kept
   apart, a 10-drill protocol and a cost model.

## Sourced evidence

The headline figures were checked against MoRTH's *Road Accidents in India
2024* (Transport Research Wing), the same release the app displays:
**4,87,707 road accidents, 4,71,441 people injured and 1,77,175 deaths** in
calendar year 2024. National Highways - 2.1% of road length - carried 31.0%
of accidents and 36.6% of deaths; two-wheelers accounted for 46.2% of road
deaths and pedestrians 20.6%. The 2022 edition of the same series, as
summarised in MoRTH's Annual Report 2024-25, reported 4,61,312 accidents,
4,43,366 injuries and 1,68,491 deaths.

| Source | Used for | Link |
| --- | --- | --- |
| MoRTH, *Road Accidents in India 2024* | accidents, injuries, deaths, National Highway, two-wheeler and pedestrian share | <https://morth.gov.in/backend/documents/uploaded/1781177676_V1gUW8tJWT.pdf> |
| MoRTH, *Annual Report FY 2025-26* | latest ministry yearbook | <https://www.scribd.com/document/1042008657/MoRTH-Annual-Report-FY-2025-26> |
| 112 / ERSS | the real emergency fallback | <https://112.gov.in/> |
| PM RAHAT (MoRTH) | cashless road-accident treatment context | <https://morth.nic.in/> |
| Shock-index literature | triage prompt (decision support only) | <https://pubmed.ncbi.nlm.nih.gov/?term=shock+index+trauma+review> |
| Lahn, Peter & Braun, *Car crash detection on smartphones* (iWOAR 2015) | impact + location detection | DOI 10.1145/2790044.2790049 |
| Sharma et al., *S-CarCrash* (ICCVE 2016) | real-time crash alert | IEEE ICCVE 2016 |
| Bagala et al., *Evaluation of Accelerometer-Based Fall Detection Algorithms on Real-World Falls* (PLoS ONE 2012) | pre-impact / impact / post-impact stages | DOI 10.1371/journal.pone.0037062 |
| Engelbrecht et al., *Survey of smartphone-based sensing in vehicles* (IET ITS 2015) | phone-in-vehicle context | DOI 10.1049/iet-its.2014.0248 |

EU eCall has been mandatory in new cars since 2018; Setu is positioned as the
handoff layer for contexts where that does not exist (two-wheelers, no
in-vehicle unit) - not as a replacement for 112.

## Prototype evidence (measured)

What the working prototype already shows, kept separate from the field numbers
above:

- Browser suites: Supabase backend **45/45**, local mode **9/9**, crash sensor **31/31**; static checks pass.
- Crash-sensor regression on **synthetic** waveforms (stubbed motion/GPS, not real crashes): **6/6** crash scenarios detected, **1** false alarm in 5 non-crash scenarios - the dropped-phone case, flagged as free fall; the stated cap is 1.
- **320 px**: all 8 views fit without horizontal overflow.
- Lighthouse 12 (headless Edge, mobile simulation, gzip server): performance **63-86** across runs (median **81**), accessibility **100**, SEO **100**, best practices **96**.

These are prototype checks, not evidence of real-world impact - the pilot
metrics below are what a deployment would still need to show.

## Measurable outcome

What a deployment should move, and how it is measured (see
[`DRILL-PROTOCOL.md`](DRILL-PROTOCOL.md) for the 10-drill method):

| Metric | Definition | Target |
| --- | --- | --- |
| Crash -> hospital received (T1-T0) | From the trigger to the desk having the patient facts | design target < 60 s |
| Hospital received -> accepted (T2-T1) | Desk decision time | design target < 120 s |
| Information completeness | Blood group, allergy, injured count and location all delivered | 100% of alerts |
| Escalation rate | Alerts auto-passed because no hospital answered | measured, no target yet |
| False-alarm rate | Runs cancelled inside the 20 s window | measured, no target yet |

These are **design targets from the app**, not measured results. The pilot
question is whether Setu beats a manual call on T1-T0 and completeness in
paired drills; the protocol above is how that would be answered, with real
results left blank until they exist.

## Who deploys it

- **A trauma-ready hospital** (the receiving desk) - owns the handshake and
  the bay preparation.
- **The ambulance operator serving that catchment** - carries the alert and
  the medical card to the crew.
- **A road-safety or transport authority** - owns the corridor, the data
  governance and the pilot permission; the 112 / PM RAHAT ecosystem is the
  coordination context, not something Setu replaces.

For a hackathon-style pilot, the realistic unit is one hospital, one crew and
one highway corridor. No partner is claimed here.

## Rough cost (pilot)

Assumptions are marked; the per-unit figures are the app's own model
(`assets/js/data.js`): *team estimates, not quotes; calls and data plans are
extra*.

| Item | Assumption | Range (INR) |
| --- | --- | --- |
| Software (one-off) | app estimate | 10,000 |
| Per-vehicle sticker (QR card only) | 100 vehicles, 10-30 each | 1,000 - 3,000 |
| Per-vehicle sensor (crash detection) | 100 vehicles, 2,010-3,530 each | 201,000 - 353,000 |
| Hosting / backend | **[assumption]** static host + Supabase free tier is enough for a pilot | 0 |
| Phone | **[assumption]** users already own a phone | 0 |
| Mount / holder | **[assumption]** 150-500 per vehicle | 15,000 - 50,000 |
| Staff time, training, legal, integration | **[assumption]** not modelled; needs real quotes | [TODO: me] |

Total for 100 vehicles, sticker-only: **~11,000 - 13,000** (software +
stickers). With the optional per-vehicle sensor: **~227,000 - 416,000**
(software + stickers + sensors + mounts - every row of the table above,
nothing on top). The sensor is the dominant cost; a first pilot could
run sticker-only and still test the hospital handshake, because the phone
itself is the crash sensor and the per-vehicle sensor is an optional add-on.

## Privacy limits

What this prototype does:

- Local state lives in `localStorage` (medical card, drill log, cost
  settings), but the shipped `config.js` is connected to a shared Supabase
  demo project, so drill rows sync there.
- Synced drill rows carry **placeholder patient details** - no name, blood
  group, allergies or conditions - and **GPS rounded to about 1 km**.
- The medical QR carries an **opaque card ID only** - no name, blood group or
  condition.
- Cloud medical-profile sync is **signed-in, consent-gated and owner-only**
  (RLS). Turning consent off stops it.
- Anonymous backend access is limited to **drill rows** (`is_drill = true`),
  read/create/update only.
- A **Delete all app data** button removes local data.

What it never does: store real patient data in drill rows, send anything to
112 or a hospital, or use a `service_role` key in the browser.

What a real deployment would still need (not present here): device
encryption and re-authentication, audit logs, retention limits, staff
authentication instead of the anon drill policies, and a lawful basis with
notice/consent and a data-protection impact assessment under India's DPDP
Act, 2023. This prototype does **not** claim legal compliance.

## Not claimed

No integration with 112, PM RAHAT, hospitals or ambulances. No clinical
validation. No measured impact on survival or response times. All people,
hospitals and drills are sample data.
