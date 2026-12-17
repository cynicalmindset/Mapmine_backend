# Exploration

Use h3-js resolution 11 on Expo and server. Each observed cell contributes its actual H3 area in square metres once per user. GPS input uses latitude then longitude. GeoJSON arrays reverse this order. No interpolation occurs.

Submit 1–500 fixes with coordinates, accuracy from 0 to 30 metres and UTC recordedAt. Out-of-range accuracy rejects the request. Filter unreliable fixes before syncing. Standalone sync accepts legacy undated fixes but counts one legacy visit per cell. Dated visits use the user, H3 cell and millisecond timestamp. Keep timestamps stable on retries. A replay reports zero new cells. A visit counts a sample, not a separate outing.

Read /api/exploration/cells with limit up to 1000, after set to the last h3Index, optional since in UTC and bbox west,south,east,north. Merge by h3Index. Save the start time of each completed sweep with overlap for the next sweep. Repeat with two boxes at the antimeridian. Heatmaps use visitCount. Backfill old cell centres before viewport queries.

Activity sync uses unique activity and timestamp pairs. Points must follow the server start and fall within 24 hours. Maximum 10,000 points. The backend orders them and ignores movement under two metres. A gap above 60 seconds or speed exceeding category limits flags the track and prevents competitive credit. Limits are 3, 10 and 22 m/s for WALK, RUN and CYCLE. The summary reports duration between fixes. Offline capture requires an activity started online.
