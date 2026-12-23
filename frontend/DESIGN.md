# Eile interface

Open on Today. Keep the same four destinations on every device, across the header on desktop and within thumb reach on phones. Calendar owns date selection. Insights explains recorded patterns. Settings owns local storage and preferences.

## Visual language

Use system sans, high-contrast warm ink (`#22201E`) on layered warm-neutral surfaces, 14–16 px body text and tight 700-weight display headings and KPIs (`-0.03em` tracking). Align numbers with tabular digits. Space components in 4 px steps.

Use a clear three-tier surface hierarchy: `--canvas` (`#F5F4EF`) as the warm-neutral page backdrop behind cards on Calendar, Insights, Settings, and below-the-fold Today cards; `--surface` (`#FFFFFF`) for elevated 20 px cards with soft perceptual shadows (`0 1px 2px` + `0 6px 20px`) and hairline borders (`rgba(55, 53, 51, 0.07)`); and `--paper` (`#FFFEFA`) reserved for Today's top CycleRing canvas.

Unify primary actions as Clue-style full-pill teal CTAs (`#00849E`, `border-radius: 999px`) with subtle elevation and active press feedback, paired with soft borderless secondary pills (`#F2F1EC`), chunky tactile teal switches, and soft-track segmented pills. Keep focus rings visible (`#00849E`).

Reserve rose for period dates and the cycle illustration. The blank track has no measurements. Scale completed cycles by their recorded boundaries. Use a labeled estimate for the current cycle only when enabled and within the estimated length. Rose spans recorded period days. Pink extends an unfinished period as an estimate. Teal shows the estimated fertile window, with a blue ovulation marker. The outlined badge identifies the selected day. Use Clue-style square icon tiles with clear labels for daily tracking categories. Pair every state with text or shape so color is never the only signal.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Rose | #E43237 | Recorded period and primary period shortcut |
| Petal | #FF8881 | Projected continuation |
| Paper | #FFFEFA | Today's top CycleRing canvas |
| Canvas | #F5F4EF | Warm-neutral page backdrop behind elevated cards |
| Surface | #FFFFFF | Elevated cards, sheets, and active segmented pills |
| Teal | #00849E | Primary pill CTAs, active switches, estimated window, and daily log dots |
| Deep teal | #066A78 | Hover states, navigation accents, day marker, and links |
| Ink | #22201E | Primary text and line icons |
| Subtle | #666460 | Secondary labels and captions |

## Interaction

- One date drives the cycle card, daily log and calendar. Keep today reachable in one action. Dates in the future are unavailable for logging.
- Use the phone day stepper or desktop week strip for nearby dates and the month for older entries. Period edits are drafts until saved. Removing a period asks for confirmation. A start alone is valid.
- Four quick actions sit beneath the ring in equal columns. The period action changes to Edit period on recorded dates. Check-in saves its draft as a single update.
- Daily categories open directly. Show what was recorded, allow undo by tapping again and keep saved entries accessible even when categories are hidden.
- Present empty states as an invitation to record something. Never populate a blank journal with sample measurements. Distinguish estimates from recorded dates and respect the estimate switch.
- Keep data on this device. No sign-in prompts, partner entry points, tracking or remote assets. Explain export and loss of local data before someone needs recovery.

## References

[Cal AI](https://www.vibecodeapp.com/design-library/apps/cal-ai) for daily hierarchy, [Clue](https://www.vibecodeapp.com/design-library/apps/clue) for calendar flows, [Flo](https://www.vibecodeapp.com/design-library/apps/flo) for symptom grouping. Keep Linear’s consistent navigation and restrained controls.
