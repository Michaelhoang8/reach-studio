# Architecture

The local Python server exposes an explicit static allowlist. It rejects non-loopback Host headers, sends no-store and nosniff headers, and restricts scripts/styles to same-origin with no browser network connections. Repository metadata, dependencies and evidence files are not served as a directory.

The browser owns study inputs, a current inspected pose, a completed solver result and a completed trajectory. Editing related inputs invalidates derived state and disables affected exports. Each computation starts a new module worker and generation identifier; termination plus identity checks prevent older results replacing newer inputs. Study changes, manual joint edits and hiding the page pause playback. Editing a Cartesian target invalidates its solver result; an existing waypoint trajectory remains a separate artifact.

JSON imports are bounded at 2 MB and validated structurally, including finite vectors, joint intervals, waypoint counts and permitted fields. Imported evidence is treated as input: trajectories are recomputed, not trusted. Draft storage permits a single waypoint; a plan requires two. Invalid draft edits retain the last valid saved study.

Evidence exports clone the current completed result before asynchronous SHA-256 hashing. The hash identifies the serialized study input. CSV exports contain all calculated samples, not the decimated drawing. The rendered joint curves may decimate large results for interaction; evidence does not. Image export captures the renderer canvas.

The numerical engine has no dependency on DOM or Three.js. A worker performs bounded calculations; the main thread renders. WebGL failure leaves numerical controls usable and disables image export. The original planar implementation remains under /legacy/ and keeps its own pure engine tests.

Runtime assets are bundled locally. Three.js, Titan One and Quicksand retain upstream license files. No telemetry, uploads, paid services, hardware access or user account is needed.
