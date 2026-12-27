# Divilment

A big, friendly, open-world driving caper for children, set in the west of Ireland. Land at Knock airport, borrow a
tractor, and go anywhere you like: Charlestown, Curry, Tubbercurry, Ballinacarrow, Collooney, Ballysadare, Sligo,
Strandhill and Rosses Point. Somebody has stolen the Golden Spud, and you are going to get it back.

**Play it: https://buildrlab.github.io/buildr-divilment/** (phone, tablet or computer, nothing to install)

![Sligo](docs/sligo.jpg)
![Strandhill, with Knocknarea behind](docs/strandhill.jpg)
![Charlestown at night](docs/night.jpg)

- 15 jobs, from a chip delivery to a tractor race, a speedboat and a stunt plane
- 17 vehicles to borrow and keep, 83 golden sliotars and 19 ramps to find
- Nobody is ever hurt. There are no weapons, only a hurley and a sliotar. The gardaí make you sweep the street.
- Real streets and building outlines. The roads between the towns are shortened so a trip takes minutes.

## Controls

| | Phone | Keyboard | Gamepad |
|---|---|---|---|
| Walk or drive | left thumb | WASD or arrows | left stick |
| Get in, get out, talk | green button | E | Y |
| Jump, boost, climb in the plane | orange button | Space | A |
| Puck the sliotar, blow the horn | white button | F | X |
| Skid, dive in the plane | | Shift | B |
| Map, menu | ☰ | M, Esc | Back, Start |

## Run it yourself

```
npm install
npm run dev        # http://localhost:5173
npm run build      # makes dist/
```

`npm test` plays every job from start to finish with a pretend player (the dev server must be running, and it needs
Playwright). `ROUNDS.md` is the log of improvements.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through
[Overture Maps](https://overturemaps.org), under the [ODbL](https://opendatacommons.org/licenses/odbl/). The map files
in `src/map` are made from it by `tools/bake.py`. Shop names and people are invented. The tunes are traditional, and
all pictures and sounds are made by the code. Built with Claude for BuildrLab.
