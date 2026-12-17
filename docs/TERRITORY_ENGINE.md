# Territory competition

An in-game record confers no physical property rights. Registration publishes the course. The caller must own the completed verified activity. A returned-to-start route can be closed but ineligible. Turf checks polygon area and crossings. The six LOOP variables default to 10 samples, 20 m closure, 100 m route, 30 s duration and 500–500000 square metres. At most 2000 fixes and accuracy up to 15 m qualify for polygon processing. These are preliminary settings.

Registration takes a transaction advisory lock before testing intersecting interiors. Touching boundaries alone are allowed. A 409 includes the conflicting public territory when visible. New courses are unapproved. An administrator must independently review safety and suitability before approving. The movement category is fixed by the original activity.

Start a challenge before recording. Finish that activity and submit its ID to the completion route. A valid route requires at least 90% intersection over union, two-way boundary coverage within 12 metres and distance within 8% of the course perimeter. PostGIS uses geography for metre calculations. Lowest elapsed seconds wins. Equality retains the incumbent. A row lock serializes attempts and updates counters, history, record, notices and jobs. The returned won flag describes the attempt at commit time. A later attempt may supersede it. Rankings sort equal scores by user ID.

Flags quarantine affected winning courses for review. Automatic reconstruction of historical winners after moderation remains outstanding.
