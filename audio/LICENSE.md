# Audio sources and licences

All sound effects were edited with Sound Forge (`tools/sound-forge/edits/pp_*.mjs`): cut, filtered, pitched, layered, mono, peak-normalised.

## sfx/ (one-shots)
- Kenney "Impact Sounds" and "RPG Audio" (CC0): dig, plant, coin, chop, mine, rockbreak, place, click, hover, open, close, select, buy, deny, toast, cook, hatch, eat (base layers).
- OpenGameArt "Metal and Wood 100" hammer sounds (CC0): hammer_1..3.
- ZapSplat (standard licence: free for games under the owner's Premium account; do not redistribute the originals; never use for AI training): #139865 sprinkler (water), #163170 coin in tin (coin_2), #71376 dirt debris (rockbreak), #161537 branch whoosh (net), #148573 cork pop (net).
- Synthesised in Sound Forge (no recording): treefall, catch, honey, levelup, goal, built, plus layers in hatch, eat, cook, pick, net, deny. Instruments come from Sound Forge's measured CC0 profiles.

## ambience/
- day.ogg: BigSoundBank "wind" (CC0) + ZapSplat #163632 blackbird garden birdsong (licence as above).
- night.ogg: BigSoundBank "field cricket" and "wind" (CC0).

- pp_arc_*.ogg (tick, land, whir, clunk, ding, goal, stamp, boss, flip, slide, clink, crack, boom; 13 sounds, some with 2-3 variants): the arcade cabinet sounds, fully synthesised in Sound Forge (tools/sound-forge/sfx/pp_arc_*.mjs, with its measured instruments). No recordings, no downloads. Made 2026-11-27.

- pp_bt_*.ogg (whoosh, hit, hit_super, hit_weak, miss, ko, heal, status, break, revive, win, lose; 12 sounds, 17 files): the pet battle sounds, fully synthesised in Sound Forge (tools/sound-forge/sfx/pp_bt_*.mjs, with its measured CC0-based instruments). No recordings, no downloads. Mono, loudness -14 to -23 LUFS. Made 2026-11-28.

## music/
- morning-patch, lazy-afternoon, night-lullaby: instrumentals made locally with YuE2 (--instrumental, no vocals; individuals may use and sell the music, companies need a licence) for this game, 2026-11-27. They replaced the Stable Audio 3 Medium tracks after Audiobox ranking. Converted to Ogg Opus (48 kbps, about -16 LUFS) with 2.5 s fade-in and 3 s fade-out; lazy-afternoon was cut to 150 s.
- battle.ogg: made locally with YuE2 (instrumental, loop), 2026-11-28, the game's own; YuE2 output licence CC BY-NC 4.0 with individual permission. A 30.4 s seamless loop (the end is cross-faded into the start), about -14 LUFS, played as a looping buffer during battles (audio.js, level 0.8).
- honey-hour, orchard-breeze (day), firefly-field (night): full-length instrumentals made locally with YuE2 (--instrumental, no vocals; individuals may use and sell the music, companies need a licence) for this game, 2026-11-28; best of 3 takes by Audiobox ranking. Ogg Opus 48 kbps, about -16 LUFS, 2.5 s fade-in and 3 s fade-out; orchard-breeze (from 180 s) and firefly-field (from 310 s) were cut at a quiet point near 146 s.
- clover-waltz, tea-for-two (day), moonlit-pond, starry-nest (night): seamless looping instrumentals made locally with YuE2 (--instrumental --loop, 2 takes, no vocals; same licence note), 2026-11-28. Each file is only the loop body (56-155 s, no fades, the end joins the start; the game repeats it 2-4 times and then fades out), Ogg Opus 48 kbps, about -16 LUFS.
  - Redone 2026-11-28 (same method): tea-for-two (s2913002), starry-nest (s2915101) with new takes, clover-waltz from its other take (s2817000).
  - Added 2026-12-01 (same method, YuE2 v0.9.7 `--preset study --loop --takes 3`): sunbeam-garden (day, take s149711110, 61.0 s loop, Audiobox 7.84, match 0.77, seam 0.81, no vocals, Ogg Opus 48 kbps constrained VBR, -16.0 LUFS).
- quiet-furrows, slow-clouds, low-sun, dusty-lane, warm-hollow (day, 2026-12-03; they replaced sunny-rows, sky-daydream, meadow-stroll, pebble-path, seed-song, which the owner found too busy): calm loop-body instrumentals made locally with YuE2 (`--instrumental --loop --takes 3-4`, no vocals; same licence note). Only the loop body, no fades (the game fades and repeats). Ogg Opus 48 kbps constrained VBR, level-matched to -16.0 LUFS, true peak under -2.4 dBTP. Seeds 3130000 (quiet-furrows), 3131000 (slow-clouds), 3135000 (low-sun), 3136000 (dusty-lane), 3134000 (warm-hollow).
- first-thaw, green-shoots, long-light, cicada-hush, amber-fields, falling-leaves, frost-glass, snow-hearth, glass-vines, fern-mist, warm-panes, cloud-ferry, wind-lantern, seed-hearth, spice-lantern, old-stones, pixel-porch, iron-whisker, last-acorn, tidal-drum (2026-12-03; seasons, greenhouse, Sky Route, title, merchant, ruins, arcade and 3 energetic battle tracks): loop-body instrumentals made locally with YuE2 (`--instrumental --loop --takes 5`, no vocals; same licence note). Only the loop body, no fades (the music manager fades and repeats). Ogg Opus 48 kbps constrained VBR, -16.0 LUFS, true peak -1.7 to -3.3 dBTP.
