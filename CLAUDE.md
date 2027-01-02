# Master auto-production guide

This repo turns a story script plus the user's own voiceover recordings into a finished 3D cartoon episode, `episodes/output/final_episode.mp4`, without a screen. Read this before any episode work.

## Hard rules

1. **No TTS.** Never generate, clone or download a voice, with any tool or connector. The user always uploads their own recordings. If one is missing, ask for it.
2. **No new web UI** buttons or panels. The engine runs from `scripts/renderEpisode.mjs`. `episode.html` is the page it films, without controls.
3. **Keep everything that exists.** Never rename, remove or restyle a character, vehicle, location, expression or action unless asked.
4. **Save tokens.** For engine changes, only check that `npm run build` passes. Take no browser screenshots and make no test videos unless asked. When the picture itself changes, one `--sheet` of `episodes/look_check.json` shows all 40 locations at once. Render when the user asks for an episode.
5. **Music and effects come from `src/audio/soundEngine.js`.** They are synthesized, so there is nothing to license. Add no audio files except the voiceover.
6. **Everything drawn is a pure function of time.** No `Math.random()`, clocks or accumulated deltas. Use `createRandom(seed)`.
7. **Keep the locked look**, described under "Look". Only the places differ from story to story, by the story's `seed` and its script, and never within a story. Never change a character's colors: only give somebody a `look`, `hair` or `hairColor` when the user asks: the preset's own clothes, hair and skin are final.
8. **Film the place the script names.** If the catalog has no such place, ask the user. Never put another one in its stead. What the script says about a place, such as "a small, old blue kitchen", goes into `places` or `homes`. Never leave such words out, and never invent a detail as if the script had said it.
9. When the user corrects something that counts for every video, add it to this file as a rule.
10. **No captions.** Subtitles are off, and there are no title cards, unless the user asks. The voice tells the story.
11. **Never render the final before every part is approved.** `--final` refuses. Only pass `--approve` after the user said yes to that part's preview, and `--skip-approval` only when they say so.
12. Start every session that continues an episode with `npm run episode -- --status`, and go on from there. Never redo an approved part.
13. Never claim an exact match with another channel. Style only: no character, frame or line of theirs.
14. Use names exactly as written below. The checker lists every mistake in a storyboard at once.
15. **Merge every tested update straight into `main`.** The user has approved this for all future updates, so do not ask and open no pull request. First `npm run build` passes, and whatever the update touches is checked as rule 4 says. Then commit, push the working branch, `git fetch origin main`, merge `origin/main` if it has anything new and test again, and `git push origin HEAD:main`. Never force-push `main`. If a test fails, leave `main` alone and tell the user. This does not replace the approvals of an episode's parts (rule 11).
16. **Leave nothing old behind.** When an update replaces something, delete the code, files and text it replaces in the same commit. Keep the user's own uploads, such as `IMG_20270101_115139.png`, the hero's reference sheet, and the older names that storyboards may still use. Contact sheets stay in `episodes/output/`, never in git.

## Workflow: from script to video

Do not render before step 5 is done.

1. **Collect.** You need the story script and the voiceover files. Put recordings in `episodes/` as `.mp3`, `.m4a` or `.wav`:
   - one per part: `part1.mp3`, `part2.mp3`... (several for one part: `part1_a.mp3`, `part1_b.mp3`, played in order)
   - or one file for all parts
   - or any names, listed in each part's `"voiceover"`: `"intro.mp3"` or `["a.mp3", "b.mp3"]`

   Remove the last episode's recordings from `episodes/` first: every audio file there is matched to a part.
2. **Set up.** Choose a new `seed` for a new video, such as `EP-2042`, and keep it for all parts of that video. It decides the music and what every place looks like. Define the cast once, so clothes never change.

   Then read the whole script for its places. Write each home under `homes` and each place the script describes, or that comes back, under `places`, with every detail the script gives: size, age, mess, colors, style, windows. The seed fills in the rest. `--plan` prints each design and which of it came from the script.

   `episodes/designs.json` keeps the designs of all stories, so that a new one never gets one that was used before. The first `--sheet` or `--preview` adds the story. Commit it, and never delete it.
3. **Plan every beat** in `episodes/episode.json`. A beat is one camera shot. For each one decide:

   | Question | Setting |
   | --- | --- |
   | Who speaks, to whom, which exact words? | `speaker`, `to`, `text` |
   | Which angle and motion? | `camera.shot`, `camera.move` |
   | What does everybody do and feel? | `actors` |
   | Which sounds? | `sfx` |
   | Does the music's mood change? | `mood` |
   | Transition, filter, cartoon effect, title? | `transition`, `filters`, `vfx`, `title` |
   | When does the line start in the recording? | `at` |

4. **Check the timing:** `npm run episode -- --plan`. It lists the speech it heard in each recording and when every beat starts. Lips follow the recording's loudness, but only for the beat's `speaker`. So every spoken beat must cover its own words:
   - Set `at` (seconds from the start of that recording) on each spoken beat, using the `Speech` ranges. Without `at`, time is shared out by text length and lines move to the nearest pause, which is only a guess.
   - With one file for all parts, `at` counts from the start of the file, in every part.
   - `at` always means the **uploaded** recording, before trimming and speeding up. The script converts it, so `at` stays right when `voiceSpeed` or `autoTrimSilence` changes.
   - Long pauses are trimmed, so silent beats have no room of their own. Put titles `over` a spoken line and entrances under one. To keep the recording's pauses for silent beats, set `"autoTrimSilence": false`.
   - The ranges do not say which words are in them. If the match is unclear, ask the user for the time of each line.
   A line with `NOISY RECORDING` means background noise. Tell the user which file it is and what the line says, and ask for a clean one if no pauses were trimmed.

   Then read "Not planned, so the engine chose by itself" at the end. Plan those shots: what people do, what they feel, the camera. Cuts inside a long beat are normal. Tell the user which shots you left to the engine, and why.
5. **Show the user the beat table** (time, line, shot and move, actions, sounds, mood) and get a yes, unless they said to go ahead.
6. **Check the pictures:** `npm run episode -- --sheet`, then look at `episodes/output/sheet.png` and send it to the user. Nobody may be cut off by the edge, no heads may touch, and every place has to be the one in the script. Shots are numbered, so the user can correct them by number.
7. **Preview, part by part** (a part is a chapter of about 2.5 minutes): `npm run episode -- --preview 1` makes its contact sheet, with the start, middle and end of every numbered shot, and a 720p video with the finished sound. Send the user both and **wait**. They correct by shot number: change only those beats and preview again, with `--note "what they said"`. Add what counts for every video to this file. After a yes: `npm run episode -- --approve 1`. Then the next part.
8. **Render:** `npm run episode -- --final`, once all parts are approved: 1920x1080, 30 fps, -14 LUFS, music fading 5 s in and out. It looks for black and frozen pictures itself.
9. **Report** the file, its length, and anything that was guessed.

### Commands

```bash
npm run episode -- --plan      # Check the storyboard and print its timing. Renders nothing.
npm run episode -- --sheet     # Every shot small in one picture: episodes/output/sheet.png
npm run episode -- --preview 1 # One part in 720p, with its contact sheet: episodes/output/preview/
npm run episode -- --approve 1 # Lock a part after the user's yes
npm run episode -- --status    # What is done and what comes next
npm run episode -- --part 1    # Film one part: episodes/output/part_1.mp4
npm run episode -- --final     # Film what is missing, then make final_episode.mp4
```

- `--draft`: half size at 15 fps, in `episodes/output/draft`. `--force`: film again. `--episode <file>`: another storyboard.
- Needs `npm install`, `ffmpeg`, and Playwright with Chromium. Claude Code on the web has the last two. Do not install Playwright there.
- `--sheet --part 1` draws the contact sheet of one part alone.
- Progress is in `episodes/state.json`, by seed. Commit it with the storyboard, the recordings and `episodes/designs.json`: a cloud container is temporary. A part whose storyboard, cast or recording changes needs its approval again.
- Filming in software is slow: about 0.2 to 0.3 s for each 720p frame on 4 cores, so 15 to 25 minutes for a 2.5 minute part, and about twice that in 1080p. The script prints the time left after the first frames. Run it in the background and do not poll quickly.
- A changed beat only refilms its part, unless it moves later parts. Changed engine code refilms everything.
- `episodes/output/` is not in git and a cloud container is temporary, so send the user the finished video. Storyboards and voiceovers in `episodes/` are not ignored.

## Storyboard

`episodes/episode.example.json` is a complete example. Only `seed`, `cast` and `parts` are required.

```json
{
  "title": "হারানো ফোন", "seed": "EP-2041", "format": "16:9",
  "cast": {
    "Rafi": { "character": "friend_blue" },
    "Mina": { "character": "mom", "hair": "bob", "look": { "topColor": "#E58A7B" } }
  },
  "parts": [{
    "mood": "comedy_playful",
    "scenes": [{
      "location": "living_room", "timeOfDay": "day",
      "actors": { "Rafi": { "at": "left" }, "Mina": { "at": "right" } },
      "beats": [
        { "speaker": "Rafi", "to": "Mina", "text": "মা, আমার ফোনটা কোথায়?", "at": 0.8,
          "camera": { "shot": "medium", "move": "slow_push_in" },
          "actors": { "Rafi": { "expression": "panicked" } } }
      ]
    }]
  }]
}
```

**Episode:** `title`, `seed`, `format` (`16:9`, `9:16`, `1:1`), `fps` (30), `hero` (who the story is about; otherwise whoever is `hero`, or the first of the cast), `pace` (`fast` or `as_written`), `subtitles` (false), `voiceSpeed` (1.10), `autoTrimSilence` (true), `music.volume` (0.35), `cast`, `homes`, `places`, `designs` (`per_story`, or `fixed` for the same hand-made sets in every story), `parts`.

**Voiceover processing:** happens to every uploaded recording before timing and lip-sync. The uploaded files are never changed.

| Setting | Default | Meaning |
| --- | --- | --- |
| `autoTrimSilence` | `true` | Cuts every silent pause longer than 0.35 s down to 0.18 s, also at the start and end. `false` keeps all pauses. |
| `voiceSpeed` | `1.10` | Speaking speed at the same pitch, from 0.5 to 2. `1` leaves it as recorded. The 0.18 s pauses get faster too. |

A beat's `duration` is in seconds of the finished video.

**Cast member:** `character`, `lids` (`flat` for tough characters; the villain has them already, `normal` takes them off), `hair`, `hairColor`, `look` with `skinColor`, `outfitStyle`, `bottoms`, `topColor`, `pantsColor`, `shoeColor`. `narrator` is always available as a speaker and is never seen.

**Part:** `mood`, `voiceover`, `scenes`. **Scene:** `location` (one of the catalog or a name from `places`), `home` (whose it is), `timeOfDay` (`day`, `sunset`, `night`), `wallColor`, `props`, `actors`, `beats`. `location` is required, and so it is in each half of a `split`. Plain words such as "The Playground" or "gym" are understood, and an unknown place or a misspelled setting is an error.

**Places of the story:** every location gets a design of its own in each story, and keeps it in all parts.

```json
"homes": { "Rafi": { "furniture": "rustic", "condition": "old" }, "Mina": { "furniture": "modern" } },
"places": {
  "Rafi's kitchen": { "location": "kitchen", "home": "Rafi", "size": "small", "wallColor": "blue" },
  "Dhaka office": { "location": "office", "windows": "large", "props": { "add": [{ "type": "plant", "at": [3, -4] }] } }
}
```

A scene then says `"location": "Rafi's kitchen"`, or `"location": "bedroom", "home": "Rafi"` for the other rooms of that home. Two homes never share a design, and all rooms of a home share its furniture style and wood. Two places with different names differ too. Everything may be left out. Details of a place win over those of its home:

| Detail | Values |
| --- | --- |
| `wallColor`, `lowerColor`, `floorColor`, `accentColor`, `doorColor`, `curtains`, `roofColor` | `"#4F7FC0"` or a word: red, orange, yellow, green, teal, blue, sky, navy, purple, pink, brown, beige, gray, black, white, mint, olive, gold. `curtains` may be `none`. |
| `wallStyle`, `lowerStyle` | `plain`, `brick`, `blocks`, `metro`, `tiles`, `boards`, `planks`, `stripes`, `panels`, `dots`, `diamonds`, `stars`, `leaves`. `lowerStyle` is the wall below the rail and may be `none`. |
| `floorStyle` | `planks`, `herringbone`, `tiles`, `checker`, `terrazzo`, `slabs`, `carpet` |
| `furniture` | `classic`, `modern`, `rustic`, `retro`, `luxury` (only when the script says so) |
| `wood` | `birch`, `oak`, `walnut`, `cherry`, `cream`, `gray` |
| `windows` | `none`, `small`, `normal`, `large` |
| `size` | `small` (low ceiling, closer walls), `normal` |
| `condition` | `new`, `old` (faded, cracks), `messy`, `old_messy` |

Outdoors only the walls, roof and door of `front_yard`, the walls and roof of `school_gate`, the walls of `alley` and a few other roofs can be told. The checker names a detail that would change nothing. The way in from the door stays free in every room. Furniture stands in another order in another story, so look at the sheet when a shot depends on the seat or the bed.

**Beat:**

| Setting | Meaning |
| --- | --- |
| `speaker`, `to`, `text` | Who says what to whom. Write the words exactly as recorded. |
| `at` | When it starts, in seconds from the start of its recording |
| `duration` | Its length. Otherwise the recording or the text decides. |
| `camera` | `shot`, `move`, `on` (a cast name or `vehicle`), `to` (the second person), `with` (only these people), `side` (1 or -1, mirrors it), `hold` (`true` keeps a long beat in one shot) |
| `actors` | `{ "Rafi": { ... } }`, see below. Also brings in somebody new. |
| `vehicles` | `[{ "type": "taxi", "driver": "Rafi", "direction": "forward" or "backward", "brake": true, "color", "from", "to", "speed", "id" }]` |
| `door` | `open`, `close`, `slam` |
| `sfx` | `["pop_ding", { "name": "phone_ring", "word": "phone", "gain": 0.8, "length": 2 }]`. `word` ties it to a word or phrase of the `text`, `nth` picks a later one of the same, and `at` shifts it by seconds (-0.1 is just before). Without `word`, `at` counts from the start of the beat. Or mark the spot in the `text`: `"Where is my {phone_ring} phone?"` |
| `vfx` | `["sweat_drop", { "type": "impact_burst", "on": "Rafi", "at": 0.6, "duration": 1 }]`, or a fixed place with `x`, `y`, `z` |
| `transition` | How this beat begins |
| `filters`, `mood` | Filters for this beat; music from here on |
| `title` | `"Text"` or `{ "text", "sub", "style": "card" or "over", "color", "accent" }` |
| `bubble`, `subtitle` | `"bubble": true` shows a speech bubble instead of a subtitle; `"subtitle": false` hides it |
| `split` | For `split_screen`: two of `{ "who", "location", "home", "timeOfDay", "action", "expression", "prop", "countdown" }` |
| `reveal` | `true` before a big reveal or punchline: 0.3 s of silence, cut into the recording too. The music breaks off and nothing else sounds |
| `react` | `false` stops the automatic look at an opening door |

**Actor:** `at`, `action`, `expression`, `prop` (`none` puts it away), `lookAt` (a cast name, `camera`, `door`, `vehicle` or a point), `turn` (radians), `enter` and `exit` (`door`, `left`, `right`), `run`, `speed`, `pop` (a bounce), `target` (whom a `punch` or `kick` is meant for), `countdown` (the number above the head).

**Countdown:** `"42 YEARS"`, `"18 HOURS"` or `"4:32"`, which runs down by itself in real time, and `"none"` takes it away. Or settings: `{ "text", "to": 2, "over": 1.6, "color": "gold" or "red", "warning": true or "bright" }`. `to` lets the number run to another one within `over` seconds, and `warning` puts a red warning sign beside it. Without `text` the number goes on, so `{ "warning": true }` only adds the sign. It stays until changed, but a new scene needs it again. Shots make room for it above the head.

**Spots for `at`:** `center`, `left`, `right`, `far_left`, `far_right`, `back`, `back_left`, `back_right`, `front`, `door`, `seat`, `bed`, or `[x, z]`. A new `at` makes somebody walk there.

- People are kept within x ±2.6 and at least 1.65 apart, so spots move a little when it gets crowded, and those who stand there step aside. Five or more stand in two rows.
- Places, poses, expressions and props stay until changed. Single moves such as `punch`, `kick`, `jump`, `wave`, `point` and `clap` end with their beat. `lookAt` counts for one beat.
- To sit, use `"at": "seat", "action": "sit"`. To lie down, use `"at": "bed", "action": "sleep"`.

### Done automatically

- **Cutting:** a beat longer than 2.3 s is cut into shots of 1.0 to 2.3 s: your shot first, then the speaker, the listener's face, over the shoulder. Cuts fall just before a word. So write one beat per sentence, and give `camera` only where it matters. `"hold": true` or `"pace": "as_written"` turns it off.
- **Opening:** without a `camera`, the first shot is the hero with `floor_rise`. A `villain` is first seen from a `low_angle`.
- **Fights:** whoever strikes steps up to the `target` (otherwise the one spoken to, or the closest), both face each other, and only the target takes the blow. Nobody walks through anybody.
- **Body:** moves wind up, strike and settle. Eyes turn first, then the head, then the body. Feet stay locked to the floor. Fear trembles and crouches.
- **Lens:** the room blurs behind close shots, and over a shoulder the closer person does.
- **Sound:** at most 5 automatic effects in 20 s and 4 in the first 20 s, steps going first, plus 3 reactions in any 20 s, phones before faces. Yours always stay. Under speech the music goes down, and no effect gets louder than 9 dB below the voice. Everything still sounding when the silence before a `reveal` begins ends there.
- **Reactions:** in beats **without** `sfx`, a face that turns `shocked` gasps, `panicked` has a heartbeat, `mindblown` a record scratch, or a sting in dark moods. In funny and happy moods `embarrassed` has a sad trombone, `starstruck` a ding and `victorious` a fanfare, also in `epic_action`. `call_phone` and the first split picture of a call ring, `use_phone` dings. The same one rests for 8 s. `"sfx": []` keeps a beat silent.
- **Sounds on words:** the time of a word is worked out from the lengths of the words and the pauses heard, not by recognizing speech. `--plan` prints it, such as `phone_ring on "phone" at 2.31`. If the user hears it off, shift it with `at`.

`--plan` ends with a review of pacing, opening, sounds and the turn at 55%. Act on it, or tell the user why not.

Breathing, blinking, nodding, hand-held camera sway, gestures while talking, and eyes that follow the speaker. Listeners turn to the door with a `shocked` face when somebody enters. Action and vehicle sounds are added only in beats **without** `sfx`. Heavy impacts shake the camera for 0.4 s. A missing shot or move is chosen to fit.

### Two talk while a third walks in

```json
{ "duration": 3.5, "camera": { "shot": "side_angle_doorway" },
  "actors": { "Tuni": { "action": "walk_through_door", "at": "back_left", "expression": "guilty" } } }
```

Add `speaker` and `text` to keep the pair talking meanwhile. The door, its creak, the steps, the turned heads and the shocked faces follow by themselves.

### Written scripts

A screenplay in `episodes/script.txt` works too, when there is no `episode.json`. It has fewer settings, so prefer JSON for finished episodes. `HOME` and `PLACE` lines take the details above.

```text
TITLE: The Lost Phone
SEED: EP-2041
VOICE_SPEED: 1.10
AUTO_TRIM_SILENCE: true
CAST: Rafi = friend_blue, Mina = mom
HOME Rafi = furniture: rustic, condition: old
PLACE Rafi's kitchen = kitchen, home: Rafi, size: small, wallColor: blue

PART 1 (suspense_mystery)
SCENE Rafi's kitchen, night
RAFI (angry, closeup, slow_push_in, at: 2.1): Where is my {phone_ring} phone?
[Mina: walk_through_door, shocked | side_angle_doorway]
NARRATOR (reveal): Nobody knew.
```

## Catalog

The code is the source of truth: `CATALOG` in `src/story/catalog.js`.

### Characters (24)

| Name | Age | Hair | Outfit |
| --- | --- | --- | --- |
| `hero` | teen | hood up | green `hoodie` |
| `friend_blue` | teen | `spiky` | blue `hoodie` |
| `friend_red` | teen | `side_part` | red `varsity_jacket` |
| `friend_yellow` | teen | `curly` | yellow `hoodie` |
| `friend_orange` | teen | `messy_fringe` | orange T-shirt (`tshirt_shorts`), long trousers |
| `friend_purple` | teen | `ponytail` | purple `hoodie` |
| `friend_cyan` | teen | `braids` | cyan `tshirt_shorts` |
| `friend_pink` | teen | `ribbon_ponytail` | pink `hoodie` |
| `friend_monochrome` | teen | `bob` | black `varsity_jacket` |
| `dad` | adult | `short_crop`, mustache | blue `formal_suit` |
| `mom` | adult | `bun` | coral `cardigan_top` |
| `elder_brother` | adult | `messy_fringe` | dark red `varsity_jacket` |
| `elder_sister` | adult | `long_straight` | blue `cardigan_top` |
| `younger_brother` | kid | `spiky` | red `tshirt_shorts` |
| `younger_sister` | kid | `pigtails` | pink `tshirt_shorts`, skirt |
| `grandpa` | elderly | `elder_sides`, glasses | brown `cardigan_top` |
| `grandma` | elderly | `bun`, glasses | purple `cardigan_top`, skirt |
| `female_teacher` | adult | `bun`, glasses | navy `cardigan_top`, skirt |
| `male_teacher` | adult | `side_part`, glasses | brown `formal_suit`, green tie |
| `principal` | adult | `elder_sides`, glasses | gray `formal_suit` |
| `businessman` | adult | `short_crop` | navy `formal_suit` |
| `police` | adult | `short_crop`, police cap | `police_uniform` |
| `villain` | adult | `spiky` | black `leather_jacket` |
| `delivery_boy` | adult | `short_crop`, delivery cap | orange jacket (`tshirt_shorts`) |

`teacher` is an older name for `female_teacher`.

**Hairstyles (14):** `spiky`, `messy_fringe`, `side_part`, `curly`, `short_crop`, `elder_sides`, `ponytail`, `ribbon_ponytail`, `pigtails`, `half_up_bun`, `braids`, `long_straight`, `bob`, `bun`. Also `none`.

**Outfits (7):** `hoodie`, `varsity_jacket`, `tshirt_shorts`, `cardigan_top`, `formal_suit`, `police_uniform`, `leather_jacket`.

### Expressions (25)

`happy`, `smug`, `excited`, `shocked`, `determined`, `angry`, `panicked`, `sneaky`, `proud`, `jealous`, `embarrassed`, `bored`, `greedy`, `hypnotized`, `frozen`, `mindblown`, `suspicious`, `pleading`, `yawning`, `annoyed`, `relieved`, `mischievous`, `starstruck`, `guilty`, `victorious`.

### Actions (44)

- **Everyday:** `idle`, `sit`, `stand`, `write`, `eat`, `drink`, `point`, `wave`, `clap`, `thumbs_up`, `think_pose`, `use_phone`, `call_phone`, `open_door`, `sleep`, `stretch`
- **On the spot:** `walk`, `run`, `carry_bag_left`, `carry_bag_right`, `carry_box_both`, `lift_heavy`. To really go somewhere, use `at`. Add a `carry_` action to carry something there.
- **Fights and stunts:** `jump`, `fall`, `fight_stance`, `punch`, `kick`, `block`, `dodge`, `hit_react`, `superman_fly`, `aerial_clash`, `slam_fall`
- **Riding without a vehicle:** `ride_bicycle`, `ride_motorcycle`, `drive_car`. For real traffic use `vehicles` with a `driver`.
- **Story:** `walk_toward_camera`, `walk_away`, `walk_turn_away`, `walk_through_door`, `leave_through_door`, `head_turn`, `pop_bounce`, `drive_forward` (needs `vehicles`)

**Hand-held props (4):** `phone`, `money_bag`, `book`, `paper`. They show while standing, walking or talking, not during actions that need the hands. The driver of a car with a `phone` looks down at it.

### Vehicles (16)

`sedan`, `suv`, `pickup_truck`, `sports_car`, `limousine`, `usa_police_car`, `ambulance`, `fire_truck`, `yellow_school_bus`, `city_bus`, `taxi`, `delivery_van`, `semi_truck`, `bicycle`, `motorcycle`, `delivery_scooter`.

They drive only in `city_street`, `school_gate`, `railway_crossing` and `open_field`. Wheels turn with the distance driven, and emergency lights flash.

### Locations (40, plus `open_field`)

- **Home (9):** `living_room`, `kitchen`, `dining_room`, `bedroom`, `kids_room`, `bathroom`, `garage`, `front_yard`, `backyard`
- **School (11):** `classroom`, `school_hallway`, `school_cafeteria`, `library`, `science_lab`, `principal_office`, `school_gym`, `restroom`, `school_gate`, `playground`, `sports_field`
- **Shops & work (11):** `supermarket`, `toy_shop`, `bakery`, `cafe`, `restaurant`, `office`, `meeting_room`, `police_station`, `hospital_room`, `cinema_hall`, `gym`
- **Town & outdoors (9):** `city_street`, `village_square`, `alley`, `park`, `train_station`, `railway_crossing`, `beach`, `forest`, `mountain_lake`

No door: every outdoor place except `front_yard`, so `backyard`, `school_gate`, `playground`, `sports_field`, `open_field` and all of Town & outdoors. There, door entrances come from the left. No `seat`: `garage`, `restroom`, `open_field`. A `bed` is only in `bedroom`, `kids_room` and `hospital_room`.

Older names still work in storyboards: `porch_yard` is `front_yard`, `gym_fitness` is `gym`, `restaurant_cafe` is `cafe`, `school_restroom` is `restroom`.

### Camera

| Shot | Use it for |
| --- | --- |
| `wide` | Opening a scene, groups |
| `medium` | Normal talking |
| `closeup` | Feelings, punchlines |
| `over_shoulder` | Conversation. Needs two people. |
| `side_angle_doorway` | Two talking and a third at the door |
| `split_screen` | Phone calls. Needs `split`. |
| `low_angle` | Power, villains, heroes |
| `top_down` | Loneliness, overviews |
| `pov` | Through somebody's eyes |
| `dutch_tilt` | Suspense, tilted 15 degrees |

| Move | Use it for |
| --- | --- |
| `handheld_breathe` | Calm talk. This sway is under every other move too. |
| `slow_push_in` | Growing tension |
| `crash_zoom` | Sudden comedy or shock |
| `dolly_zoom` | Dread: the room stretches |
| `pan_slide` | Gentle sideways motion |
| `group_reaction_pan` | From face to face |
| `arc_orbit` | Important words |
| `bullet_time_orbit` | The big hit, with action at 0.3x speed |
| `follow_track` | Walking, running, vehicles |
| `drone_orbit`, `drone_flyover` | Outdoors, openings and endings |
| `floor_rise` | The very first shot: from the shoes up to the faces, with a push |
| `focus_pull` | From one person to another, best with `over_shoulder` |
| `camera_shake` | Impacts |

Indoors the camera stays within x ±6.5 and z ±5.5, so it never goes through a wall. `medium` and `low_angle` take in whoever stands beside the subject if there is room. Anybody the edge of a shot would cut in half is left out of that shot.

One move a shot, and it still travels at the cut.

**Transitions (5):** `cut`, `fade_black`, `whip_pan`, `iris_wipe`, `eye_dive` (into somebody's eye and out in a memory: only for flashbacks, with `flashback_sepia`, after and before a `closeup`). **Filters (3):** `letterbox_bars`, `flashback_sepia`, `bw_memory`. **Cartoon effects (7):** `impact_burst`, `running_dust`, `sweat_drop`, `anger_vein`, `question_mark`, `heart_pop`, `lightning_flash` (a bolt and a flash over the whole picture). Titles, subtitles and bubbles show Bangla and English.

### Music moods (6)

`comedy_playful`, `suspense_mystery`, `epic_action`, `emotional_sad`, `happy_upbeat`, `horror_dark`. One track per seed runs through the whole episode and changes its mood.

### Sound effects (43)

- **Fights:** `punch_heavy`, `punch_light`, `kick`, `whoosh_fast`, `slam_thud`, `block_parry`, `explosion`, `power_charge`, `super_sonic`, `sword_slash`
- **Comedy and drama:** `shock_gasp`, `record_scratch`, `pop_ding`, `dizzy_birds`, `banana_slip`, `heartbeat_fast`, `suspense_sting`, `victory_fanfare`, `sad_trombone`, `crowd_laugh`, `applause`, `boing_jump`
- **Objects:** `door_creak`, `door_slam`, `lock_click`, `school_bell`, `phone_ring`, `text_ding`, `keyboard_type`, `glass_shatter`, `water_splash`, `clock_tick`
- **Traffic:** `car_engine`, `car_horn`, `tire_screech`, `car_crash`, `police_siren`, `ambulance_siren`, `train_horn`, `train_pass`, `bicycle_bell`
- **Steps:** `footsteps_walk`, `footsteps_run`

## Look

- **Characters:** bold ink outlines in deep violet `#240A5C`, also around the things they hold. Round eyes, almost all ink, with small highlights, and a small mouth. Hair has fine strand lines and a few glossy strokes, and sleeves have two light strokes. Ball heads, a third of the height and without a neck. Everybody has the same white skin, `#FFFFFF`, never green or any other color unless asked. Heads have a thin lavender crescent along the upper left edge, `#CFC3EC`, and a soft shade towards the chin, `#E2D8F0`, and hands are shaded as softly. Skin takes the color of the scene's light, set by `skin` in `LIGHTING` of `src/scenes/kit.js`: white in the sun, off-white indoors, cream at sunset, pale lavender blue at night. Clothes have a soft gradient, two darker bands, and creases where elbows and knees bend.
- **Sets:** real 3D pieces with clean surfaces: no brush strokes and nothing that looks like a flat painting. No ink outlines on sets, furniture, trees and vehicles, so that the people stand out. Full brick walls, wallpaper patterns, metro tiles, planks and checkered floors are built brick by brick. Round leafy trees, grass blades, houses with red roofs and shutters, and mountains with snow. Hard, slanted sunlight with clear shadows, polished floors that reflect, and a few blurred leaves close to the camera in some `wide` and `medium` shots.
- **Colors:** rich and saturated. Colors are fixed per story: the design of a place decides them, from the story's seed and script, and they stay the same in all its parts. Walls are never near white, so the white heads stand out.

## Directing well

- The hero is in the very first picture. The line of the first 2.5 seconds is a contradiction, and the rule or secret of the story is told by second 6.
- Shots last 1.0 to 2.3 seconds, joined by hard cuts. Use other transitions only for a change of time or place.
- At about 55% something physically turns: mark that beat with `"reveal": true` and change the `mood`. Right after it, one slower, cooler moment inside the hero.
- Tie a sound to its word with `word` whenever the line names what is heard.
- Sounds: 10 to 15 moments a minute, 2 to 4 in the first 20 seconds, a few more with reactions, and only what is seen.
- End on a silent face. A thing that stands for a feeling comes back changed.
- Do not repeat the same shot and move twice in a row. Open each location with `wide`.
- Save `crash_zoom`, `dolly_zoom`, `dutch_tilt` and `bullet_time_orbit` for the big moments.
- Change expressions often, on the listeners too.
- One or two effects a beat are enough. Leave out those that would cover important words.
- End each part on a question or `suspense_sting`. Keep the seed and the cast for the next part.
- For `9:16`, show one or two people at a time.

## Code map

- `scripts/renderEpisode.mjs`: reads, times, films with several browsers at once, mixes and assembles. `episodeState.mjs`: approvals and progress
- `src/story/scriptParser.js`: screenplay, checks and timing
- `src/story/storyDirector.js`: cues for everybody, and `stateAt(time)`
- `src/story/episodeStage.js`: draws that state in 3D. `overlays.js`: titles, subtitles, filters, effects, countdowns. `handProps.js`: things in hands
- `src/story/voiceover.js`: pause trimming, background noise, loudness, speech and lips, and which file belongs to which part
- `src/camera/cameraDirector.js`: every shot and move. `depthOfField.js`: the lens blur
- `src/audio/soundEngine.js`: music, effects and the mix
- `src/episode.js`: `window.loadEpisode()`, `window.seek(t)`, `window.captureFrame(t)`
- `src/scenes/design.js`: what a place looks like in one story: details from the script, choices by seed, and the record that prevents repeats
- `src/scenes/locations.js`: the 40 sets, their fixed palettes and what may stand where. Nothing may stand in front of the door (x from -5.8 to -3.5). To add one: an entry in `LOCATIONS` and its name in `LOCATION_SECTIONS`; the catalog follows
- `src/scenes/rooms.js`: walls, floors, doors, houses, streets, lawns, horizon and sky. `props.js`: furniture and things. `kit.js`: shapes, materials, ink and light. `environments.js`: puts a set on the stage. `paint.js`: wood grain, grass and the shade in corners
- `src/engine/characterSystem/`, `src/props/`, `src/scenes/`: characters, vehicles, locations. The README describes them.
