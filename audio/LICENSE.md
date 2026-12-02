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
- sunny-rows, morning-patch, sky-daydream, lazy-afternoon, night-lullaby: instrumentals made locally with YuE2 (--instrumental, no vocals; individuals may use and sell the music, companies need a licence) for this game, 2026-11-27. They replaced the Stable Audio 3 Medium tracks after Audiobox ranking (see claude_music_ranking.md). Converted to Ogg Opus (48 kbps, about -16 LUFS) with 2.5 s fade-in and 3 s fade-out; sky-daydream and lazy-afternoon were cut to 150 s.
- battle.ogg: made locally with YuE2 (instrumental, loop), 2026-11-28, Binaya's own; YuE2 output licence CC BY-NC 4.0 with individual permission. A 30.4 s seamless loop (the end is cross-faded into the start), about -14 LUFS, played as a looping buffer during battles (audio.js, level 0.8).
- meadow-stroll, honey-hour, pebble-path, orchard-breeze (day), firefly-field (night): full-length instrumentals made locally with YuE2 (--instrumental, no vocals; individuals may use and sell the music, companies need a licence) for this game, 2026-11-28; best of 3 takes by Audiobox ranking. Ogg Opus 48 kbps, about -16 LUFS, 2.5 s fade-in and 3 s fade-out; orchard-breeze (from 180 s) and firefly-field (from 310 s) were cut at a quiet point near 146 s. Listed in claude_tracks.json.
- seed-song, clover-waltz, tea-for-two (day), moonlit-pond, starry-nest (night): seamless looping instrumentals made locally with YuE2 (--instrumental --loop, 2 takes, no vocals; same licence note), 2026-11-28. Each file is only the loop body (56-155 s, no fades, the end joins the start; the game repeats it 2-4 times and then fades out), Ogg Opus 48 kbps, about -16 LUFS. Listed in claude_tracks.json.
  - Redone 2026-11-28 (same method): seed-song (take s2911003), tea-for-two (s2913002), starry-nest (s2915101) with new takes, clover-waltz from its other take (s2817000).
  - Added 2026-12-01 (same method, YuE2 v0.9.7 `--preset study --loop --takes 3`): sunbeam-garden (day, take s149711110, 61.0 s loop, Audiobox 7.84, match 0.77, seam 0.81, no vocals, Ogg Opus 48 kbps constrained VBR, -16.0 LUFS).
